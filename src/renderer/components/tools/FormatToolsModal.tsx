import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Wand2,
  WrapText,
  ArrowDownAZ,
  ArrowUpAZ,
  CopyMinus,
  Eraser,
  FoldVertical,
  UnfoldVertical,
  CaseUpper,
  CaseLower,
  Scissors,
} from 'lucide-react';
import { toast } from 'sonner';
import { useEditorStore } from '../../stores/editorStore';
import { getFileKind, isByteBackedKind } from '../../lib/fileKind';

export interface FormatToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Fired (on window) to open the Format Tools modal from anywhere in the app. */
export const FORMAT_TOOLS_EVENT = 'supermd:open-format-tools';

/** Escape a literal string for use inside a RegExp. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

type SplitMode = 'before' | 'after' | 'replace';

/**
 * Text formatting toolbox for the active document (Alt+Shift+F):
 * break lines at a given string, collapse/strip blank lines, trim trailing
 * whitespace, join/sort/dedupe lines, change case. Acts on the editor
 * selection when there is one, otherwise on the whole document. Edits go
 * through the normal dirty/save pipeline and are undoable with Ctrl+Z.
 */
export function FormatToolsModal({ isOpen, onClose }: FormatToolsModalProps) {
  const activePath = useEditorStore((s) => s.activePath);
  const openTabs = useEditorStore((s) => s.openTabs);
  const selectionText = useEditorStore((s) => s.selectionText);
  const editorHandle = useEditorStore((s) => s.editorHandle);
  const [splitText, setSplitText] = useState('');
  const [splitMode, setSplitMode] = useState<SplitMode>('before');
  const splitRef = useRef<HTMLInputElement>(null);

  const tab = openTabs.find((t) => t.path === activePath) ?? null;
  const isText = !!tab && !isByteBackedKind(getFileKind(tab.name));
  // Selection scope only applies while the WYSIWYG editor is mounted.
  const hasSelection = !!editorHandle && selectionText.length > 0;

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    requestAnimationFrame(() => splitRef.current?.focus());
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  /** Run `fn` over the selection (when present) or the whole document. */
  const apply = useCallback(
    (label: string, fn: (content: string) => string) => {
      const state = useEditorStore.getState();
      const current = state.openTabs.find((t) => t.path === state.activePath);
      if (!current) return;
      // Selection-scoped: transform just the selected text inside the editor.
      const sel = state.editorHandle?.getSelectionRange() ?? null;
      if (sel) {
        const next = fn(sel.text);
        if (next === sel.text) {
          toast.info('内容无变化', { description: `${label}（选中范围）` });
          return;
        }
        state.editorHandle!.replaceRangeMultiline(sel.from, sel.to, next);
        toast.success(`${label}（选中范围）`, {
          description: '已应用 — Ctrl+Z 可撤销，Ctrl+S 保存',
        });
        return;
      }
      const next = fn(current.content);
      if (next === current.content) {
        toast.info('内容无变化', { description: label });
        return;
      }
      state.updateContent(current.path, next);
      state.markDirty(current.path, true);
      toast.success(label, { description: '已应用 — Ctrl+Z 可撤销，Ctrl+S 保存' });
    },
    []
  );

  const handleSplit = useCallback(() => {
    const needle = splitText;
    if (!needle) return;
    const esc = escapeRegExp(needle);
    apply(`按“${needle}”拆行`, (content) => {
      switch (splitMode) {
        case 'before':
          // Insert a newline before every occurrence not already at line start.
          return content.replace(new RegExp(`(?<!^)[ \\t]*(${esc})`, 'gm'), '\n$1');
        case 'after':
          // Insert a newline after every occurrence not already at line end.
          return content.replace(new RegExp(`(${esc})[ \\t]*(?=.)`, 'g'), '$1\n');
        case 'replace':
          return content.split(needle).join('\n');
      }
    });
  }, [splitText, splitMode, apply]);

  if (!isOpen) return null;

  const modeBtn = (mode: SplitMode, label: string) => (
    <button
      onClick={() => setSplitMode(mode)}
      className={`px-2 py-1 rounded text-2xs border transition-colors ${
        splitMode === mode
          ? 'border-jb-accent text-jb-accent bg-jb-accent/10'
          : 'border-jb-border text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
      }`}
    >
      {label}
    </button>
  );

  const quickActions: { icon: React.ReactNode; label: string; run: (c: string) => string }[] = [
    {
      icon: <FoldVertical size={13} />,
      label: '压缩多余空行',
      run: (c) => c.replace(/\n{3,}/g, '\n\n'),
    },
    {
      icon: <Scissors size={13} />,
      label: '删除所有空行',
      run: (c) =>
        c
          .split('\n')
          .filter((l) => l.trim() !== '')
          .join('\n'),
    },
    {
      icon: <Eraser size={13} />,
      label: '去除行尾空白',
      run: (c) => c.replace(/[ \t]+$/gm, ''),
    },
    {
      icon: <UnfoldVertical size={13} className="rotate-90" />,
      label: '合并所有行为一行',
      run: (c) => c.replace(/\s*\n+\s*/g, ' ').trim(),
    },
    {
      icon: <ArrowDownAZ size={13} />,
      label: '行排序 A → Z',
      run: (c) => c.split('\n').sort((a, b) => a.localeCompare(b)).join('\n'),
    },
    {
      icon: <ArrowUpAZ size={13} />,
      label: '行排序 Z → A',
      run: (c) => c.split('\n').sort((a, b) => b.localeCompare(a)).join('\n'),
    },
    {
      icon: <CopyMinus size={13} />,
      label: '删除重复行',
      run: (c) => {
        const seen = new Set<string>();
        return c
          .split('\n')
          .filter((l) => {
            if (l.trim() === '') return true; // keep blank separators
            if (seen.has(l)) return false;
            seen.add(l);
            return true;
          })
          .join('\n');
      },
    },
    {
      icon: <CaseUpper size={13} />,
      label: '转为大写',
      run: (c) => c.toUpperCase(),
    },
    {
      icon: <CaseLower size={13} />,
      label: '转为小写',
      run: (c) => c.toLowerCase(),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="jb-pop flex flex-col w-[420px] max-h-[80vh] bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 h-9 border-b border-jb-border flex-shrink-0">
          <Wand2 size={14} className="text-jb-accent" />
          <span className="text-xs font-semibold text-jb-text">格式化工具</span>
          {tab && (
            <span className="text-2xs text-jb-text-dim truncate">— {tab.name}</span>
          )}
          {isText && (
            <span
              className={`px-1.5 py-0.5 rounded text-2xs flex-shrink-0 ${
                hasSelection
                  ? 'bg-jb-accent/15 text-jb-accent'
                  : 'bg-jb-bg-light text-jb-text-dim'
              }`}
            >
              {hasSelection
                ? `选中范围 · ${selectionText.split('\n').length} 行`
                : '整个文档'}
            </span>
          )}
          <span className="flex-1" />
          <button
            onClick={onClose}
            className="p-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        {!isText ? (
          <div className="p-6 text-xs text-jb-text-dim text-center">
            请先打开一个文本文档 —— 格式化工具作用于当前标签页。
          </div>
        ) : (
          <div className="overflow-y-auto p-4 space-y-4">
            {/* Break lines at a given string */}
            <div>
              <div className="flex items-center gap-1.5 mb-2 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                <WrapText size={11} />
                按指定字符串拆行
              </div>
              <div className="flex items-center gap-1.5 mb-2">
                <input
                  ref={splitRef}
                  value={splitText}
                  onChange={(e) => setSplitText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSplit();
                  }}
                  placeholder='例如：git clone'
                  className="flex-1 min-w-0 bg-jb-bg border border-jb-border rounded px-2 py-1 text-xs text-jb-text outline-none focus:border-jb-accent placeholder:text-jb-text-dim"
                  spellCheck={false}
                />
                <button
                  onClick={handleSplit}
                  disabled={!splitText}
                  className="px-3 py-1 rounded bg-jb-accent text-white text-xs hover:bg-jb-accent-hover disabled:opacity-50 flex-shrink-0"
                >
                  应用
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {modeBtn('before', '在它前面换行')}
                {modeBtn('after', '在它后面换行')}
                {modeBtn('replace', '把它替换成换行')}
              </div>
            </div>

            {/* Quick one-click operations */}
            <div>
              <div className="mb-2 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                快捷操作
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {quickActions.map((a) => (
                  <button
                    key={a.label}
                    onClick={() => apply(a.label, a.run)}
                    className="flex items-center gap-2 px-2 py-1.5 rounded border border-jb-border text-xs text-jb-text hover:bg-jb-bg-light transition-colors text-left"
                  >
                    <span className="text-jb-text-dim flex-shrink-0">{a.icon}</span>
                    <span className="truncate">{a.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <p className="text-2xs text-jb-text-dim">
              {hasSelection
                ? '操作仅作用于选中内容；未选中时作用于整个文档。Ctrl+Z 可撤销，Ctrl+S 保存。'
                : '当前无选中内容，操作作用于整个文档；先在编辑器里选中一段再打开可只处理那一段。Ctrl+Z 可撤销，Ctrl+S 保存。'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default FormatToolsModal;

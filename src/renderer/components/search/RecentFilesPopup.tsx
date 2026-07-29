import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Clock, FileText, CornerDownLeft } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';

export interface RecentFilesPopupProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFile: (path: string) => void;
}

/** Simple fuzzy match: all chars of `query` appear in `target` in order. */
function fuzzyMatch(query: string, target: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  return qi === q.length;
}

/**
 * JetBrains-style "Recent Files" switcher (Ctrl+E).
 * Lists recently activated files (persisted in settings) — open tabs first.
 */
export function RecentFilesPopup({ isOpen, onClose, onOpenFile }: RecentFilesPopupProps) {
  const [recent, setRecent] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const openTabs = useEditorStore((s) => s.openTabs);
  const activePath = useEditorStore((s) => s.activePath);

  // Load the persisted MRU list every time the popup opens
  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    (async () => {
      try {
        const saved = await window.api?.settings?.get('recentFiles');
        setRecent(Array.isArray(saved) ? saved.filter((p) => typeof p === 'string') : []);
      } catch {
        setRecent([]);
      }
    })();
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [isOpen]);

  const entries = useMemo(() => {
    // MRU list first, then any open tabs not yet in it; skip the active file
    // (pressing Ctrl+E twice should jump to the previous file, not the current).
    const seen = new Set<string>();
    const all: string[] = [];
    for (const p of recent) {
      if (!seen.has(p)) {
        seen.add(p);
        all.push(p);
      }
    }
    for (const t of openTabs) {
      if (!seen.has(t.path)) {
        seen.add(t.path);
        all.push(t.path);
      }
    }
    const withoutActive = all.filter((p) => p !== activePath);
    if (!query.trim()) return withoutActive;
    return withoutActive.filter((p) => {
      const name = p.split(/[/\\]/).pop() || p;
      return fuzzyMatch(query, name) || fuzzyMatch(query, p);
    });
  }, [recent, openTabs, activePath, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keep the selected row visible
  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.children[selectedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const pick = useCallback(
    (path: string) => {
      onOpenFile(path);
      onClose();
    },
    [onOpenFile, onClose]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'e')) {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, entries.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const p = entries[selectedIndex];
        if (p) pick(p);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    },
    [entries, selectedIndex, pick, onClose]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/30"
      onClick={onClose}
    >
      <div
        className="flex flex-col bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl overflow-hidden"
        style={{ width: 520, maxHeight: '55vh' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Filter input */}
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-jb-border">
          <Clock size={14} className="text-jb-text-dim flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Recent files — type to filter..."
            spellCheck={false}
            className="flex-1 bg-transparent border-0 outline-none text-sm text-jb-text"
            style={{ caretColor: 'var(--jb-accent)' }}
          />
          <kbd className="text-2xs text-jb-text-dim bg-jb-bg px-1.5 py-0.5 rounded border border-jb-border">
            Esc
          </kbd>
        </div>

        {/* File list */}
        <div ref={listRef} className="flex-1 overflow-y-auto py-1">
          {entries.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-jb-text-dim">
              No recent files
            </div>
          ) : (
            entries.map((p, index) => {
              const name = p.split(/[/\\]/).pop() || p;
              const isTabOpen = openTabs.some((t) => t.path === p);
              return (
                <button
                  key={p}
                  onClick={() => pick(p)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`flex items-center justify-between w-full text-left px-3 py-1.5 text-xs transition-colors ${
                    index === selectedIndex
                      ? 'bg-jb-accent/15 text-jb-text'
                      : 'text-jb-text-dim hover:text-jb-text'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText
                      size={13}
                      className={isTabOpen ? 'text-jb-accent flex-shrink-0' : 'text-jb-text-dim flex-shrink-0'}
                    />
                    <span className="flex-shrink-0">{name}</span>
                    <span className="truncate text-2xs text-jb-text-dim opacity-70">{p}</span>
                  </div>
                  {index === selectedIndex && (
                    <CornerDownLeft size={12} className="text-jb-accent flex-shrink-0 ml-2" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default RecentFilesPopup;

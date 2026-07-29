import React, { useEffect } from 'react';
import { X, Keyboard } from 'lucide-react';

export interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const GROUPS: ShortcutGroup[] = [
  {
    title: 'General',
    items: [
      { keys: ['Ctrl+Shift+P', 'Ctrl+P'], label: 'Command palette' },
      { keys: ['Ctrl+E'], label: 'Recent files switcher' },
      { keys: ['Ctrl+,'], label: 'Settings' },
      { keys: ['F1'], label: 'Keyboard shortcuts (this panel)' },
      { keys: ['Ctrl+B'], label: 'Toggle sidebar (Bold inside the editor)' },
      { keys: ['Ctrl+Shift+E'], label: 'Show Files view' },
      { keys: ['Ctrl+Shift+F'], label: 'Search in files' },
      { keys: ['Ctrl+Shift+G'], label: 'Show Git view' },
    ],
  },
  {
    title: 'Files & Tabs',
    items: [
      { keys: ['Ctrl+N'], label: 'New file in workspace' },
      { keys: ['Ctrl+O'], label: 'Open file' },
      { keys: ['Ctrl+S'], label: 'Save active file' },
      { keys: ['Ctrl+W'], label: 'Close active tab' },
      { keys: ['Ctrl+Tab'], label: 'Next tab' },
      { keys: ['Ctrl+Shift+Tab'], label: 'Previous tab' },
    ],
  },
  {
    title: 'Editor',
    items: [
      { keys: ['Ctrl+F'], label: 'Find / replace in file' },
      { keys: ['Alt+Shift+F'], label: 'Format tools (break lines, sort, dedupe…)' },
      { keys: ['Ctrl+/'], label: 'Cycle view mode (WYSIWYG → Preview → Source → Split)' },
      { keys: ['Ctrl+=', 'Ctrl+-'], label: 'Increase / decrease font size' },
      { keys: ['Ctrl+0'], label: 'Reset font size' },
      { keys: ['Ctrl+B'], label: 'Bold (when typing in the editor)' },
      { keys: ['Ctrl+I'], label: 'Italic (when typing in the editor)' },
    ],
  },
];

/** F1 — read-only cheat sheet of every keyboard shortcut in the app. */
export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="flex flex-col bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl overflow-hidden"
        style={{ width: 640, maxHeight: '80vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-jb-border">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-jb-text font-ui">
            <Keyboard size={15} className="text-jb-accent" />
            <span>Keyboard Shortcuts</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-jb-bg text-jb-text-dim hover:text-jb-text transition-colors"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Groups */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-2 gap-x-8 gap-y-5">
          {GROUPS.map((group) => (
            <div key={group.title} className={group.title === 'General' ? 'row-span-2' : ''}>
              <h3 className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim mb-2">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-3">
                    <span className="text-xs text-jb-text min-w-0">{item.label}</span>
                    <span className="flex items-center gap-1 flex-shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="text-2xs text-jb-text-dim bg-jb-bg px-1.5 py-0.5 rounded border border-jb-border whitespace-nowrap"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default ShortcutsModal;

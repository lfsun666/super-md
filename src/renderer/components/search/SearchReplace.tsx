import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  CaseSensitive,
  Regex,
  Replace as ReplaceIcon,
} from 'lucide-react';

export interface SearchReplaceProps {
  onFind: (term: string, options: { caseSensitive: boolean; regex: boolean }) => void;
  onReplace: (term: string, replacement: string, all: boolean) => void;
  onNavigate?: (direction: 1 | -1) => void;
  onClose: () => void;
  matchCount: number;
  currentMatch: number;
}

export function SearchReplace({
  onFind,
  onReplace,
  onNavigate,
  onClose,
  matchCount,
  currentMatch,
}: SearchReplaceProps) {
  const [term, setTerm] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Focus the search input on mount.
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  // Re-run find whenever term or options change.
  useEffect(() => {
    onFind(term, { caseSensitive, regex });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, caseSensitive, regex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      onNavigate?.(e.shiftKey ? -1 : 1);
      return;
    }
  };

  const matchText =
    matchCount > 0 ? `${currentMatch + 1} / ${matchCount}` : '0 / 0';

  const btnBase =
    'flex items-center justify-center rounded transition-colors text-jb-text-dim hover:text-jb-text hover:bg-jb-bg';

  return (
    <div className="flex flex-col gap-1.5 px-3 py-2 border-b border-jb-border bg-jb-bg-dark shadow-md">
      {/* Search row */}
      <div className="flex items-center gap-2">
        <div className="flex items-center flex-1 min-w-0 bg-jb-bg border border-jb-border rounded">
          <input
            ref={searchInputRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Find"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent border-0 outline-none px-2 py-1 text-xs text-jb-text"
            style={{ caretColor: 'var(--jb-accent)' }}
          />
          <button
            onClick={() => setCaseSensitive((v) => !v)}
            title="Match case"
            className={`px-1.5 h-6 rounded-sm ${caseSensitive ? 'bg-jb-accent/30 text-jb-accent' : btnBase}`}
          >
            <CaseSensitive size={13} />
          </button>
          <button
            onClick={() => setRegex((v) => !v)}
            title="Regular expression"
            className={`px-1.5 h-6 rounded-sm ${regex ? 'bg-jb-accent/30 text-jb-accent' : btnBase}`}
          >
            <Regex size={13} />
          </button>
        </div>

        <span className="text-2xs text-jb-text-dim whitespace-nowrap w-14 text-center tabular-nums">
          {matchText}
        </span>

        <button
          onClick={() => onNavigate?.(-1)}
          disabled={matchCount === 0}
          title="Previous (Shift+Enter)"
          className={`${btnBase} w-6 h-6 disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <ChevronLeft size={14} />
        </button>
        <button
          onClick={() => onNavigate?.(1)}
          disabled={matchCount === 0}
          title="Next (Enter)"
          className={`${btnBase} w-6 h-6 disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <ChevronRight size={14} />
        </button>

        <button
          onClick={onClose}
          title="Close (Esc)"
          className={`${btnBase} w-6 h-6 ml-0.5`}
        >
          <X size={14} />
        </button>
      </div>

      {/* Replace row */}
      <div className="flex items-center gap-2">
        <div className="flex items-center flex-1 min-w-0 bg-jb-bg border border-jb-border rounded">
          <ReplaceIcon size={13} className="ml-2 text-jb-text-dim flex-shrink-0" />
          <input
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Replace"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent border-0 outline-none px-2 py-1 text-xs text-jb-text"
            style={{ caretColor: 'var(--jb-accent)' }}
          />
        </div>

        <button
          onClick={() => onReplace(term, replacement, false)}
          disabled={!term || matchCount === 0}
          className="px-2 h-6 text-2xs rounded border border-jb-border bg-jb-bg text-jb-text-dim hover:text-jb-text hover:border-jb-accent/50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Replace
        </button>
        <button
          onClick={() => onReplace(term, replacement, true)}
          disabled={!term || matchCount === 0}
          className="px-2 h-6 text-2xs rounded border border-jb-border bg-jb-bg text-jb-text-dim hover:text-jb-text hover:border-jb-accent/50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
        >
          Replace All
        </button>
      </div>
    </div>
  );
}

export default SearchReplace;

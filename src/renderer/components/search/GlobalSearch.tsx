import React, { useCallback, useMemo, useState } from 'react';
import { Search, CaseSensitive, Loader2, FileText, X } from 'lucide-react';
import type { SearchMatch } from '../../../shared/types';

interface GlobalSearchProps {
  rootPath: string | null;
  onOpenFile: (filePath: string) => void;
}

/** Highlight the first match of `term` inside `text`. */
function HighlightedPreview({ text, term, caseSensitive }: { text: string; term: string; caseSensitive: boolean }) {
  const hay = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? term : term.toLowerCase();
  const idx = hay.indexOf(needle);
  if (idx === -1) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, idx)}
      <span className="bg-jb-accent/30 text-jb-text rounded-[2px]">
        {text.slice(idx, idx + term.length)}
      </span>
      {text.slice(idx + term.length)}
    </span>
  );
}

/** Workspace-wide text search panel (left dock view). */
export function GlobalSearch({ rootPath, onOpenFile }: GlobalSearchProps) {
  const [term, setTerm] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [searched, setSearched] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const runSearch = useCallback(async () => {
    const query = term.trim();
    if (!query || !rootPath) return;
    setLoading(true);
    setSearched(true);
    setCollapsed(new Set());
    try {
      const matches = await window.api?.search?.inFiles(rootPath, query, { caseSensitive });
      setResults(matches ?? []);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [term, rootPath, caseSensitive]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchMatch[]>();
    for (const m of results) {
      const list = map.get(m.relativePath);
      if (list) list.push(m);
      else map.set(m.relativePath, [m]);
    }
    return Array.from(map.entries());
  }, [results]);

  const toggleGroup = useCallback((rel: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(rel)) next.delete(rel);
      else next.add(rel);
      return next;
    });
  }, []);

  if (!rootPath) {
    return (
      <div className="p-3 text-xs text-jb-text-dim">
        Open a folder to search its files.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Search input row */}
      <div className="p-2 border-b border-jb-border flex-shrink-0">
        <div className="flex items-center gap-1 bg-jb-bg-dark border border-jb-border rounded px-1.5">
          <Search size={12} className="text-jb-text-dim flex-shrink-0" />
          <input
            autoFocus
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch();
            }}
            placeholder="Search in files… (Enter)"
            className="flex-1 bg-transparent text-xs text-jb-text py-1 outline-none min-w-0"
            spellCheck={false}
          />
          {term && (
            <button
              onClick={() => {
                setTerm('');
                setResults([]);
                setSearched(false);
              }}
              className="text-jb-text-dim hover:text-jb-text flex-shrink-0"
              title="Clear"
            >
              <X size={12} />
            </button>
          )}
          <button
            onClick={() => setCaseSensitive((v) => !v)}
            title="Match Case"
            className={`flex-shrink-0 rounded px-0.5 transition-colors ${
              caseSensitive ? 'text-jb-accent bg-jb-accent/20' : 'text-jb-text-dim hover:text-jb-text'
            }`}
          >
            <CaseSensitive size={14} />
          </button>
        </div>
        {searched && !loading && (
          <div className="mt-1.5 px-0.5 text-2xs text-jb-text-dim">
            {results.length === 0
              ? 'No results'
              : `${results.length}${results.length >= 1000 ? '+' : ''} matches in ${grouped.length} files`}
          </div>
        )}
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {loading && (
          <div className="flex items-center gap-2 p-3 text-xs text-jb-text-dim">
            <Loader2 size={13} className="animate-spin" />
            Searching…
          </div>
        )}
        {!loading &&
          grouped.map(([rel, matches]) => {
            const isCollapsed = collapsed.has(rel);
            return (
              <div key={rel}>
                <button
                  onClick={() => toggleGroup(rel)}
                  className="flex items-center gap-1.5 w-full text-left px-2 py-1 hover:bg-jb-bg text-xs text-jb-text sticky top-0 bg-jb-bg-darker/95 backdrop-blur-sm"
                  title={rel}
                >
                  <FileText size={12} className="text-jb-blue flex-shrink-0" />
                  <span className="truncate flex-1">{rel}</span>
                  <span className="text-2xs text-jb-text-dim flex-shrink-0">{matches.length}</span>
                </button>
                {!isCollapsed &&
                  matches.map((m, i) => (
                    <button
                      key={`${m.line}-${m.column}-${i}`}
                      onClick={() => onOpenFile(m.filePath)}
                      className="flex items-start gap-1.5 w-full text-left pl-6 pr-2 py-0.5 hover:bg-jb-bg text-2xs text-jb-text-dim transition-colors"
                      title={`Line ${m.line}`}
                    >
                      <span className="text-jb-text-dim/60 flex-shrink-0 tabular-nums w-7 text-right">
                        {m.line}
                      </span>
                      <span className="truncate">
                        <HighlightedPreview text={m.preview} term={term.trim()} caseSensitive={caseSensitive} />
                      </span>
                    </button>
                  ))}
              </div>
            );
          })}
      </div>
    </div>
  );
}

export default GlobalSearch;

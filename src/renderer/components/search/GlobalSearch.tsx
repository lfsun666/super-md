import React, { useCallback, useMemo, useState } from 'react';
import { Search, CaseSensitive, Loader2, FileText, File as FileIcon, X } from 'lucide-react';
import type { FileNode, SearchMatch } from '../../../shared/types';
import { useEditorStore } from '../../stores/editorStore';

interface GlobalSearchProps {
  rootPath: string | null;
  /** Workspace file tree — powers the instant file-name matching. */
  tree?: FileNode | null;
  onOpenFile: (filePath: string) => void;
}

interface FlatFile {
  path: string;
  name: string;
  rel: string;
}

/** Flatten the workspace tree into files with workspace-relative paths. */
function flattenTree(root: FileNode | null | undefined): FlatFile[] {
  if (!root) return [];
  const out: FlatFile[] = [];
  const walk = (node: FileNode, rel: string) => {
    for (const child of node.children ?? []) {
      const childRel = rel ? `${rel}/${child.name}` : child.name;
      if (child.isDirectory) walk(child, childRel);
      else out.push({ path: child.path, name: child.name, rel: childRel });
    }
  };
  walk(root, '');
  return out;
}

/** Highlight the first match of `term` inside `text`. */
function HighlightedPreview({ text, term, caseSensitive }: { text: string; term: string; caseSensitive: boolean }) {
  if (!term) return <span>{text}</span>;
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

/** Workspace-wide search panel (left dock view): file names match live as
 *  you type (every whitespace-separated token must appear in the name or
 *  relative path), file contents search on Enter. */
export function GlobalSearch({ rootPath, tree, onOpenFile }: GlobalSearchProps) {
  const [term, setTerm] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [searched, setSearched] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const allFiles = useMemo(() => flattenTree(tree), [tree]);
  const rawTokens = useMemo(
    () => term.trim().split(/\s+/).filter(Boolean),
    [term]
  );

  // Instant file-name matches — "张", "三" or ".docx" all hit "张三.docx".
  const fileMatches = useMemo(() => {
    if (rawTokens.length === 0) return [];
    const tokens = rawTokens.map((t) => (caseSensitive ? t : t.toLowerCase()));
    const hits: { f: FlatFile; nameHit: boolean }[] = [];
    for (const f of allFiles) {
      const name = caseSensitive ? f.name : f.name.toLowerCase();
      const rel = caseSensitive ? f.rel : f.rel.toLowerCase();
      if (tokens.every((t) => name.includes(t) || rel.includes(t))) {
        hits.push({ f, nameHit: tokens.some((t) => name.includes(t)) });
        if (hits.length >= 200) break;
      }
    }
    // Name hits first, shorter names first, then cap the list.
    hits.sort(
      (a, b) =>
        Number(b.nameHit) - Number(a.nameHit) ||
        a.f.name.length - b.f.name.length
    );
    return hits.slice(0, 50).map((h) => h.f);
  }, [allFiles, rawTokens, caseSensitive]);

  /** Token to highlight inside a matched file name (first one that hits it). */
  const nameToken = useCallback(
    (name: string) => {
      const hay = caseSensitive ? name : name.toLowerCase();
      return (
        rawTokens.find((t) => hay.includes(caseSensitive ? t : t.toLowerCase())) ?? ''
      );
    },
    [rawTokens, caseSensitive]
  );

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
            placeholder="Search file names & contents…"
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
              ? 'No content matches'
              : `${results.length}${results.length >= 1000 ? '+' : ''} matches in ${grouped.length} files`}
          </div>
        )}
        {!searched && rawTokens.length > 0 && (
          <div className="mt-1.5 px-0.5 text-2xs text-jb-text-dim">
            Press Enter to also search file contents
          </div>
        )}
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {/* File-name matches — live, no Enter needed */}
        {fileMatches.length > 0 && (
          <div className="border-b border-jb-border pb-1">
            <div className="px-2 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
              Files · {fileMatches.length}
              {fileMatches.length >= 50 ? '+' : ''}
            </div>
            {fileMatches.map((f) => (
              <button
                key={f.path}
                onClick={() => onOpenFile(f.path)}
                className="flex items-center gap-1.5 w-full text-left px-2 py-0.5 hover:bg-jb-bg transition-colors"
                title={f.path}
              >
                <FileIcon size={12} className="text-jb-text-dim flex-shrink-0" />
                <span className="text-xs text-jb-text truncate flex-shrink-0 max-w-[60%]">
                  <HighlightedPreview
                    text={f.name}
                    term={nameToken(f.name)}
                    caseSensitive={caseSensitive}
                  />
                </span>
                <span className="text-2xs text-jb-text-dim truncate">{f.rel}</span>
              </button>
            ))}
          </div>
        )}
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
                      onClick={() => {
                        onOpenFile(m.filePath);
                        // Ask the editor to select & scroll to this exact hit
                        // (i = occurrence index — results come in file order).
                        useEditorStore
                          .getState()
                          .requestSearchHighlight(m.filePath, term.trim(), caseSensitive, i);
                      }}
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

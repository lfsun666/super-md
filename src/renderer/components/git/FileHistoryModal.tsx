import React, { useCallback, useEffect, useState } from 'react';
import { X, History, Loader2, GitCommit } from 'lucide-react';
import type { FileHistoryEntry, GitDiff as GitDiffType } from '../../../shared/types';
import GitDiff from './GitDiff';

interface FileHistoryModalProps {
  repoPath: string;
  filePath: string;
  onClose: () => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Modal showing the commit history of a single file (git log --follow). */
export default function FileHistoryModal({ repoPath, filePath, onClose }: FileHistoryModalProps) {
  const [entries, setEntries] = useState<FileHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [diff, setDiff] = useState<GitDiffType | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);

  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const relPath = filePath
    .slice(repoPath.length)
    .replace(/^[\\/]/, '')
    .replace(/\\/g, '/');

  useEffect(() => {
    let cancelled = false;
    window.api?.git
      ?.fileHistory(repoPath, filePath, 200)
      .then((list) => {
        if (!cancelled) setEntries(list ?? []);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoPath, filePath]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSelect = useCallback(
    async (sha: string) => {
      setSelectedSha(sha);
      setDiffLoading(true);
      try {
        const d = await window.api?.git?.commitFileDiff(repoPath, sha, relPath);
        setDiff(d ?? null);
      } catch {
        setDiff(null);
      } finally {
        setDiffLoading(false);
      }
    },
    [repoPath, relPath]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl w-[860px] max-w-[92vw] h-[560px] max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 h-9 border-b border-jb-border flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <History size={14} className="text-jb-accent flex-shrink-0" />
            <span className="text-xs font-semibold text-jb-text truncate">
              History: {fileName}
            </span>
            <span className="text-2xs text-jb-text-dim truncate">{relPath}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
            title="Close (Esc)"
          >
            <X size={14} />
          </button>
        </div>

        {/* Body: commit list + diff */}
        <div className="flex-1 flex min-h-0">
          {/* Commit list */}
          <div className="w-72 flex-shrink-0 border-r border-jb-border overflow-y-auto">
            {loading && (
              <div className="flex items-center gap-2 p-3 text-xs text-jb-text-dim">
                <Loader2 size={13} className="animate-spin" />
                Loading history…
              </div>
            )}
            {!loading && entries.length === 0 && (
              <div className="p-3 text-xs text-jb-text-dim">
                No commits found for this file.
              </div>
            )}
            {!loading &&
              entries.map((entry) => (
                <button
                  key={entry.sha}
                  onClick={() => handleSelect(entry.sha)}
                  className={`block w-full text-left px-3 py-1.5 border-b border-jb-border/50 transition-colors ${
                    selectedSha === entry.sha
                      ? 'bg-jb-accent/15'
                      : 'hover:bg-jb-bg'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <GitCommit size={11} className="text-jb-accent flex-shrink-0" />
                    <span className="text-xs text-jb-text truncate flex-1">
                      {entry.message || '(no message)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 pl-4 text-2xs text-jb-text-dim">
                    <code className="text-jb-accent/80">{entry.shortSha}</code>
                    <span className="truncate">{entry.author}</span>
                    <span className="flex-shrink-0">{formatDate(entry.date)}</span>
                  </div>
                </button>
              ))}
          </div>

          {/* Diff viewer */}
          <div className="flex-1 min-w-0 overflow-hidden">
            {selectedSha ? (
              <GitDiff
                diff={diff}
                loading={diffLoading}
                selectedFile={relPath}
                onClose={() => {
                  setSelectedSha(null);
                  setDiff(null);
                }}
              />
            ) : (
              <div className="flex items-center justify-center h-full text-xs text-jb-text-dim">
                Select a commit to see the changes of this file
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

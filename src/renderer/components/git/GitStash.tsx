import React, { useCallback, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Trash2,
  Check,
  X,
  GitBranch as GitBranchIcon,
  Download,
  ChevronDown,
  ChevronRight,
  Loader2,
  Pencil,
} from 'lucide-react';
import type { ShelfEntry, CommitFileChange, GitDiff as GitDiffType } from '../../../shared/types';
import { getGitStatusColor } from '../../lib/gitStatusIcons';
import GitDiff from './GitDiff';

interface GitStashProps {
  repoPath: string;
  stashes: ShelfEntry[];
  hasChanges: boolean;
  onStashPush: (message: string) => void;
  onApply: (id: string) => void;
  onPop: (id: string) => void;
  onDrop: (id: string) => void;
  onRename: (id: string, newMessage: string) => void;
}

const STATUS_LETTER: Record<string, string> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  renamed: 'R',
};

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function GitStash({
  repoPath,
  stashes,
  hasChanges,
  onStashPush,
  onApply,
  onPop,
  onDrop,
  onRename,
}: GitStashProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [message, setMessage] = useState('');
  // Inline rename state for one shelf entry
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  // Expanded shelf entry and its file list
  const [expanded, setExpanded] = useState<string | null>(null);
  const [files, setFiles] = useState<CommitFileChange[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  // File content diff popup
  const [diffFile, setDiffFile] = useState<string | null>(null);
  const [diff, setDiff] = useState<GitDiffType | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);

  const handleCreate = () => {
    onStashPush(message.trim());
    setMessage('');
    setIsCreating(false);
  };

  const handleCancel = () => {
    setMessage('');
    setIsCreating(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleCreate();
    else if (e.key === 'Escape') handleCancel();
  };

  // Expand a shelf entry and load which files it contains.
  const toggleExpand = useCallback(
    async (id: string) => {
      if (expanded === id) {
        setExpanded(null);
        setFiles([]);
        return;
      }
      setExpanded(id);
      setFiles([]);
      setFilesLoading(true);
      try {
        const list = await window.api.git.stashFiles(repoPath, id);
        setFiles(list ?? []);
      } catch {
        setFiles([]);
      } finally {
        setFilesLoading(false);
      }
    },
    [expanded, repoPath]
  );

  // Show the shelved content of one file (before/after diff).
  const openFileDiff = useCallback(
    async (id: string, relativePath: string) => {
      setDiffFile(relativePath);
      setDiff(null);
      setDiffLoading(true);
      try {
        const d = await window.api.git.stashFileDiff(repoPath, id, relativePath);
        setDiff(d ?? null);
      } catch {
        setDiff(null);
      } finally {
        setDiffLoading(false);
      }
    },
    [repoPath]
  );

  const closeDiff = () => {
    setDiffFile(null);
    setDiff(null);
  };

  const startRename = (id: string, currentMessage: string) => {
    setRenamingId(id);
    setRenameValue(currentMessage);
  };

  const submitRename = () => {
    if (renamingId !== null && renameValue.trim()) {
      onRename(renamingId, renameValue.trim());
    }
    setRenamingId(null);
    setRenameValue('');
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameValue('');
  };

  return (
    <div className="flex flex-col h-full">
      {/* Create stash */}
      <div className="px-2 py-1.5 border-b border-jb-border">
        {isCreating ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Stash message (optional)"
              className="flex-1 text-xs bg-jb-bg border border-jb-border rounded px-1.5 py-0.5 text-jb-text focus:outline-none focus:border-jb-accent"
            />
            <button
              onClick={handleCreate}
              className="text-jb-green hover:text-jb-green"
              title="Stash changes (including untracked)"
            >
              <Check size={14} />
            </button>
            <button
              onClick={handleCancel}
              className="text-jb-text-dim hover:text-jb-text"
              title="Cancel"
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setIsCreating(true)}
            disabled={!hasChanges}
            className="flex items-center gap-1 text-xs text-jb-accent hover:text-jb-accent-hover disabled:opacity-40 disabled:cursor-not-allowed"
            title={
              hasChanges
                ? 'Save all local changes to a new stash'
                : 'No local changes to stash'
            }
          >
            <Archive size={12} />
            Stash Changes...
          </button>
        )}
      </div>

      {/* Stash list */}
      <div className="flex-1 overflow-y-auto">
        {stashes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-24 text-xs text-jb-text-dim gap-1">
            <Archive size={20} className="opacity-30" />
            <span>No stashes</span>
            <span className="text-2xs">
              Stash saves your uncommitted changes for later
            </span>
          </div>
        ) : (
          stashes.map((stash) => (
            <div key={stash.id} className="border-b border-jb-border/50">
              {/* Entry row — click to expand the file list */}
              <div
                className="group flex items-center gap-1.5 px-2 py-1.5 text-xs hover:bg-jb-bg-light cursor-pointer"
                title={stash.message}
                onClick={() => void toggleExpand(stash.id)}
              >
                <span className="text-jb-text-dim flex-shrink-0">
                  {expanded === stash.id ? (
                    <ChevronDown size={12} />
                  ) : (
                    <ChevronRight size={12} />
                  )}
                </span>
                <Archive size={12} className="text-jb-purple flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  {renamingId === stash.id ? (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        autoFocus
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') submitRename();
                          else if (e.key === 'Escape') cancelRename();
                        }}
                        placeholder="New stash message"
                        className="flex-1 min-w-0 text-xs bg-jb-bg border border-jb-border rounded px-1.5 py-0.5 text-jb-text focus:outline-none focus:border-jb-accent"
                      />
                      <button
                        onClick={submitRename}
                        className="text-jb-green flex-shrink-0"
                        title="Rename"
                      >
                        <Check size={13} />
                      </button>
                      <button
                        onClick={cancelRename}
                        className="text-jb-text-dim hover:text-jb-text flex-shrink-0"
                        title="Cancel"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <div className="truncate text-jb-text">{stash.message}</div>
                  )}
                  <div className="flex items-center gap-2 text-2xs text-jb-text-dim">
                    <span>{stash.fileCount} file(s)</span>
                    {stash.branch && (
                      <span className="flex items-center gap-0.5">
                        <GitBranchIcon size={9} />
                        {stash.branch}
                      </span>
                    )}
                    <span>{formatDate(stash.date)}</span>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    startRename(stash.id, stash.message);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-jb-text-dim hover:text-jb-text transition-opacity flex-shrink-0"
                  title="Rename stash message"
                >
                  <Pencil size={12} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onApply(stash.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-jb-text-dim hover:text-jb-accent transition-opacity flex-shrink-0"
                  title="Apply (restore files, keep stash)"
                >
                  <Download size={12} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onPop(stash.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-jb-text-dim hover:text-jb-green transition-opacity flex-shrink-0"
                  title="Pop (restore files and remove stash)"
                >
                  <ArchiveRestore size={12} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDrop(stash.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-jb-text-dim hover:text-jb-red transition-opacity flex-shrink-0"
                  title="Drop (delete stash)"
                >
                  <Trash2 size={12} />
                </button>
              </div>

              {/* File list of the expanded shelf entry */}
              {expanded === stash.id && (
                <div className="pb-1 bg-jb-bg-dark/40">
                  {filesLoading && (
                    <div className="flex items-center gap-2 pl-8 py-1.5 text-2xs text-jb-text-dim">
                      <Loader2 size={11} className="animate-spin" />
                      Loading files…
                    </div>
                  )}
                  {!filesLoading && files.length === 0 && (
                    <div className="pl-8 py-1.5 text-2xs text-jb-text-dim">
                      No file details available
                    </div>
                  )}
                  {!filesLoading &&
                    files.map((f) => {
                      const color = getGitStatusColor(f.status);
                      const name = f.path.split('/').pop() || f.path;
                      const dir = f.path.includes('/')
                        ? f.path.slice(0, f.path.lastIndexOf('/'))
                        : '';
                      return (
                        <div
                          key={f.path}
                          className="flex items-center gap-1.5 pl-8 pr-2 py-[3px] text-xs hover:bg-jb-bg-light cursor-pointer"
                          title={`${f.path} — click to view stashed content`}
                          onClick={() => void openFileDiff(stash.id, f.path)}
                        >
                          <span
                            className={`truncate flex-shrink-0 max-w-[60%] ${f.status === 'deleted' ? 'line-through opacity-70' : ''}`}
                            style={{ color }}
                          >
                            {name}
                          </span>
                          {dir && (
                            <span className="flex-1 min-w-0 truncate text-2xs text-jb-text-dim opacity-50">
                              {dir}
                            </span>
                          )}
                          {!dir && <span className="flex-1" />}
                          <span
                            className="min-w-[16px] px-0.5 py-px text-center text-2xs font-bold rounded flex-shrink-0 leading-none"
                            style={{
                              color,
                              backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`,
                            }}
                          >
                            {STATUS_LETTER[f.status] ?? '•'}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Stashed file content popup */}
      {diffFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={closeDiff}
        >
          <div
            className="bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl w-[860px] max-w-[92vw] h-[560px] max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <GitDiff
              diff={diff}
              loading={diffLoading}
              selectedFile={diffFile}
              onClose={closeDiff}
            />
          </div>
        </div>
      )}
    </div>
  );
}

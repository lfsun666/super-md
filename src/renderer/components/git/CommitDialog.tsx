import React, { useState, useEffect, useRef } from 'react';
import { X, GitCommit, FileText, Check } from 'lucide-react';
import type { GitFile } from '../../../shared/types';

interface CommitDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCommit: (message: string, amend?: boolean) => Promise<void>;
  stagedFiles: GitFile[];
  loading: boolean;
}

const STATUS_LETTER: Record<string, string> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  renamed: 'R',
  untracked: 'U',
  conflicted: 'C',
};

const STATUS_COLOR: Record<string, string> = {
  modified: 'text-jb-yellow',
  added: 'text-jb-green',
  deleted: 'text-jb-red',
  renamed: 'text-jb-blue',
  untracked: 'text-jb-text-dim',
  conflicted: 'text-jb-red',
};

function getShortName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function getDirPath(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  if (parts.length <= 1) return '';
  return parts.slice(0, -1).join('/');
}

export default function CommitDialog({
  isOpen,
  onClose,
  onCommit,
  stagedFiles,
  loading,
}: CommitDialogProps) {
  const [message, setMessage] = useState('');
  const [amend, setAmend] = useState(false);
  const [committing, setCommitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      setMessage('');
      setAmend(false);
      setCommitting(false);
      // Focus textarea after render
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const canCommit = message.trim().length > 0 && stagedFiles.length > 0 && !committing;

  const handleCommit = async () => {
    if (!canCommit) return;
    setCommitting(true);
    try {
      await onCommit(message, amend);
      onClose();
    } catch {
      // Error handled by caller
    } finally {
      setCommitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Ctrl/Cmd+Enter to commit
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleCommit();
    }
    // Escape to close
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-jb-bg border border-jb-border rounded-lg shadow-2xl flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-jb-border bg-jb-bg-dark rounded-t-lg">
          <GitCommit size={16} className="text-jb-accent" />
          <span className="text-sm font-medium text-jb-text flex-1">Commit Changes</span>
          <button
            onClick={onClose}
            className="text-jb-text-dim hover:text-jb-text"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Commit message */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                Commit Message
              </label>
              <span className="text-2xs text-jb-text-dim">{message.length} chars</span>
            </div>
            <textarea
              ref={textareaRef}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Enter commit message..."
              rows={4}
              className="w-full text-xs font-code bg-jb-bg-dark border border-jb-border rounded px-2 py-1.5 text-jb-text resize-y focus:outline-none focus:border-jb-accent"
            />
            <div className="text-2xs text-jb-text-dim mt-0.5">
              Press Ctrl+Enter to commit, Esc to close
            </div>
          </div>

          {/* Amend checkbox */}
          <label className="flex items-center gap-1.5 text-xs text-jb-text cursor-pointer">
            <input
              type="checkbox"
              checked={amend}
              onChange={(e) => setAmend(e.target.checked)}
              className="w-3 h-3 accent-jb-accent"
            />
            Amend previous commit
          </label>

          {/* Staged files */}
          <div>
            <div className="flex items-center gap-1 mb-1">
              <Check size={12} className="text-jb-green" />
              <label className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                Staged Files ({stagedFiles.length})
              </label>
            </div>
            {stagedFiles.length === 0 ? (
              <div className="text-xs text-jb-text-dim py-2 text-center bg-jb-bg-dark rounded border border-jb-border">
                No staged files. Stage changes before committing.
              </div>
            ) : (
              <div className="max-h-40 overflow-y-auto border border-jb-border rounded bg-jb-bg-dark">
                {stagedFiles.map((file) => (
                  <div
                    key={file.path}
                    className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-jb-bg-light text-xs border-b border-jb-border/50 last:border-b-0"
                  >
                    <span
                      className={`font-code font-bold w-3 text-center flex-shrink-0 ${
                        STATUS_COLOR[file.status] || 'text-jb-text-dim'
                      }`}
                    >
                      {STATUS_LETTER[file.status] || '?'}
                    </span>
                    <FileText size={11} className="text-jb-text-dim flex-shrink-0" />
                    <span className="truncate text-jb-text">
                      {getShortName(file.relativePath || file.path)}
                    </span>
                    <span className="truncate text-2xs text-jb-text-dim">
                      {getDirPath(file.relativePath || file.path)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-2.5 border-t border-jb-border bg-jb-bg-dark rounded-b-lg">
          <button
            onClick={onClose}
            className="px-3 py-1 text-xs text-jb-text border border-jb-border rounded hover:bg-jb-bg-light"
          >
            Cancel
          </button>
          <button
            onClick={handleCommit}
            disabled={!canCommit || loading || committing}
            className={`px-3 py-1 text-xs rounded flex items-center gap-1 ${
              canCommit && !loading && !committing
                ? 'bg-jb-accent text-white border border-jb-accent hover:bg-jb-accent-hover'
                : 'bg-jb-bg-dark text-jb-text-dim border border-jb-border cursor-not-allowed'
            }`}
          >
            <GitCommit size={12} />
            {committing ? 'Committing...' : 'Commit'}
          </button>
        </div>
      </div>
    </div>
  );
}

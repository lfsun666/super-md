import React, { useEffect } from 'react';
import {
  X,
  GitBranch as GitBranchIcon,
  Archive,
  ArrowRightLeft,
  Trash2,
  Loader2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import type { CheckoutStrategy } from '../../../shared/types';

interface CheckoutConflictModalProps {
  /** Branch the user is trying to switch to. */
  branch: string;
  /** Repo-relative paths blocking the checkout. */
  files: string[];
  /** True while a strategy is being executed. */
  busy: boolean;
  onResolve: (strategy: CheckoutStrategy) => void;
  onCancel: () => void;
}

/**
 * Shown when `git checkout` is blocked by local changes. Instead of a raw
 * git error the user picks how to proceed: smart switch (shelve → switch →
 * restore), shelve & switch, or discard & switch.
 */
export default function CheckoutConflictModal({
  branch,
  files,
  busy,
  onResolve,
  onCancel,
}: CheckoutConflictModalProps) {
  // Close on Escape (unless an operation is running)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [busy, onCancel]);

  const option = (
    strategy: CheckoutStrategy,
    icon: React.ReactNode,
    title: string,
    desc: string,
    danger = false,
    recommended = false
  ) => (
    <button
      onClick={() => onResolve(strategy)}
      disabled={busy}
      className={`w-full flex items-start gap-2.5 px-3 py-2 rounded border text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        danger
          ? 'border-jb-red/40 hover:bg-jb-red/10'
          : recommended
            ? 'border-jb-accent/60 bg-jb-accent/10 hover:bg-jb-accent/20'
            : 'border-jb-border hover:bg-jb-bg-light'
      }`}
    >
      <span
        className={`mt-0.5 flex-shrink-0 ${danger ? 'text-jb-red' : 'text-jb-accent'}`}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span
          className={`block text-xs font-semibold ${danger ? 'text-jb-red' : 'text-jb-text'}`}
        >
          {title}
          {recommended && (
            <span className="ml-1.5 text-2xs font-normal text-jb-accent">
              Recommended
            </span>
          )}
        </span>
        <span className="block text-2xs text-jb-text-dim mt-0.5">{desc}</span>
      </span>
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl w-[440px] max-w-[92vw] max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 h-9 border-b border-jb-border flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="text-jb-yellow flex-shrink-0" />
            <span className="text-xs font-semibold text-jb-text truncate">
              Switch to
            </span>
            <span className="flex items-center gap-1 text-xs text-jb-accent truncate">
              <GitBranchIcon size={12} />
              {branch}
            </span>
          </div>
          <button
            onClick={onCancel}
            disabled={busy}
            className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors disabled:opacity-50"
            title="Cancel (Esc)"
          >
            <X size={14} />
          </button>
        </div>

        {/* Blocked files */}
        <div className="px-3 pt-2.5 flex-shrink-0">
          <p className="text-xs text-jb-text">
            Your local changes to {files.length} file
            {files.length === 1 ? '' : 's'} would be overwritten by switching
            branches:
          </p>
        </div>
        <div className="mx-3 mt-1.5 mb-2.5 max-h-32 overflow-y-auto rounded border border-jb-border bg-jb-bg/60">
          {files.map((f) => (
            <div
              key={f}
              className="flex items-center gap-1.5 px-2 py-1 text-2xs text-jb-text-dim border-b border-jb-border/40 last:border-b-0"
              title={f}
            >
              <FileText size={11} className="flex-shrink-0 opacity-60" />
              <span className="truncate">{f}</span>
            </div>
          ))}
        </div>

        {/* Options */}
        <div className="px-3 pb-3 flex flex-col gap-1.5 overflow-y-auto">
          {option(
            'smart',
            busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRightLeft size={15} />,
            'Smart Switch',
            `Shelve the changes, switch to ${branch}, then restore them there — your edits follow you.`,
            false,
            true
          )}
          {option(
            'shelve',
            <Archive size={15} />,
            'Shelve & Switch',
            'Set the changes aside in the STASHES tab; restore them later on any branch.',
          )}
          {option(
            'discard',
            <Trash2 size={15} />,
            'Discard & Switch',
            `Permanently discard the local changes to the ${files.length} file${files.length === 1 ? '' : 's'} above. Cannot be undone.`,
            true
          )}
          <button
            onClick={onCancel}
            disabled={busy}
            className="w-full px-3 py-1.5 rounded border border-jb-border text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors disabled:opacity-50"
          >
            Cancel — stay on the current branch
          </button>
        </div>
      </div>
    </div>
  );
}

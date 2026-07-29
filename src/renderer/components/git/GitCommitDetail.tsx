import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  GitCommit,
  User,
  Clock,
  Copy,
  Check,
  FilePlus,
  FileMinus,
  FileEdit,
  FileSymlink,
  RefreshCw,
} from 'lucide-react';
import type {
  CommitDetail,
  CommitFileChange,
  GitDiff as GitDiffType,
} from '../../../shared/types';
import GitDiff from './GitDiff';

interface GitCommitDetailProps {
  repoPath: string;
  sha: string;
  onBack: () => void;
}

const STATUS_META: Record<
  CommitFileChange['status'],
  { icon: typeof FileEdit; className: string; label: string }
> = {
  added: { icon: FilePlus, className: 'text-jb-green', label: 'A' },
  deleted: { icon: FileMinus, className: 'text-jb-red', label: 'D' },
  modified: { icon: FileEdit, className: 'text-jb-blue', label: 'M' },
  renamed: { icon: FileSymlink, className: 'text-jb-purple', label: 'R' },
};

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function GitCommitDetail({
  repoPath,
  sha,
  onBack,
}: GitCommitDetailProps) {
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<CommitFileChange | null>(null);
  const [diff, setDiff] = useState<GitDiffType | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelectedFile(null);
    setDiff(null);
    window.api?.git
      ?.commitDetail(repoPath, sha)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load commit');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoPath, sha]);

  const handleFileClick = useCallback(
    async (file: CommitFileChange) => {
      setSelectedFile(file);
      setDiffLoading(true);
      try {
        const d = await window.api?.git?.commitFileDiff(
          repoPath,
          sha,
          file.path,
          file.oldPath
        );
        setDiff(d ?? null);
      } catch {
        setDiff(null);
      } finally {
        setDiffLoading(false);
      }
    },
    [repoPath, sha]
  );

  const handleCopySha = useCallback(() => {
    if (!detail) return;
    navigator.clipboard.writeText(detail.sha).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }, [detail]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-jb-text-dim gap-2">
        <RefreshCw size={14} className="animate-spin" />
        <span>Loading commit...</span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-xs text-jb-text-dim gap-2 p-3">
        <GitCommit size={24} className="opacity-30" />
        <span className="text-jb-red text-center break-all">
          {error || 'Commit not found'}
        </span>
        <button
          onClick={onBack}
          className="text-jb-accent hover:text-jb-accent-hover underline"
        >
          Back to log
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-jb-border bg-jb-bg-dark flex-shrink-0">
        <button
          onClick={onBack}
          className="text-jb-text-dim hover:text-jb-text flex-shrink-0"
          title="Back to log"
        >
          <ArrowLeft size={14} />
        </button>
        <GitCommit size={12} className="text-jb-accent flex-shrink-0" />
        <span className="font-code text-xs text-jb-accent">{detail.shortSha}</span>
        <button
          onClick={handleCopySha}
          className="text-jb-text-dim hover:text-jb-text flex-shrink-0"
          title="Copy full SHA"
        >
          {copied ? <Check size={11} className="text-jb-green" /> : <Copy size={11} />}
        </button>
      </div>

      {/* Meta */}
      <div className="px-3 py-2 border-b border-jb-border flex-shrink-0 space-y-1">
        <p className="text-xs text-jb-text whitespace-pre-wrap break-words">
          {detail.message}
        </p>
        <div className="flex items-center gap-3 text-2xs text-jb-text-dim">
          <span className="flex items-center gap-1 truncate" title={detail.email}>
            <User size={9} />
            <span className="truncate max-w-32">{detail.author}</span>
          </span>
          <span className="flex items-center gap-1">
            <Clock size={9} />
            {formatDate(detail.date)}
          </span>
          <span>{detail.files.length} file{detail.files.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      {/* File list */}
      <div
        className={`overflow-y-auto flex-shrink-0 ${selectedFile ? 'max-h-40 border-b border-jb-border' : 'flex-1'}`}
      >
        {detail.files.length === 0 ? (
          <p className="text-2xs text-jb-text-dim p-3">No file changes</p>
        ) : (
          detail.files.map((file) => {
            const meta = STATUS_META[file.status];
            const Icon = meta.icon;
            const isSelected = selectedFile?.path === file.path;
            return (
              <button
                key={file.path}
                onClick={() => handleFileClick(file)}
                className={`w-full text-left flex items-center gap-1.5 px-2 py-1 text-xs border-b border-jb-border/40 hover:bg-jb-bg-light ${
                  isSelected ? 'bg-jb-bg-light' : ''
                }`}
                title={
                  file.oldPath ? `${file.oldPath} → ${file.path}` : file.path
                }
              >
                <Icon size={11} className={`flex-shrink-0 ${meta.className}`} />
                <span className="truncate flex-1 text-jb-text">{file.path}</span>
                <span className={`text-2xs font-bold flex-shrink-0 ${meta.className}`}>
                  {meta.label}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Diff view for the selected file */}
      {selectedFile && (
        <div className="flex-1 min-h-0">
          <GitDiff
            diff={diff}
            loading={diffLoading}
            selectedFile={selectedFile.path}
            onClose={() => {
              setSelectedFile(null);
              setDiff(null);
            }}
          />
        </div>
      )}
    </div>
  );
}

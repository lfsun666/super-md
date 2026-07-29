import React from 'react';
import { GitCommit, Tag, User, Clock, RefreshCw, GitBranch } from 'lucide-react';
import type { CommitNode } from '../../../shared/types';

interface GitLogProps {
  commits: CommitNode[];
  loading: boolean;
  onCommitClick?: (sha: string) => void;
}

function formatRelativeDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay === 1) return 'yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;

  // Same year → MM-DD, otherwise → YYYY-MM-DD
  const isSameYear = date.getFullYear() === now.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  if (isSameYear) return `${mm}-${dd}`;
  return `${date.getFullYear()}-${mm}-${dd}`;
}

function getRefBadges(refs: string[]): { type: 'branch' | 'tag' | 'remote'; name: string }[] {
  const badges: { type: 'branch' | 'tag' | 'remote'; name: string }[] = [];
  for (const ref of refs) {
    if (ref.startsWith('HEAD')) continue;
    if (ref.startsWith('tag: ')) {
      badges.push({ type: 'tag', name: ref.slice(5) });
    } else if (ref.includes('/')) {
      // Remote branch like origin/main
      badges.push({ type: 'remote', name: ref });
    } else {
      badges.push({ type: 'branch', name: ref });
    }
  }
  return badges;
}

const REF_STYLES: Record<string, string> = {
  branch: 'bg-jb-blue/20 text-jb-blue border-jb-blue/30',
  tag: 'bg-jb-orange/20 text-jb-orange border-jb-orange/30',
  remote: 'bg-jb-purple/20 text-jb-purple border-jb-purple/30',
};

const AVATAR_COLORS = [
  'bg-jb-blue/20 text-jb-blue',
  'bg-jb-green/20 text-jb-green',
  'bg-jb-orange/20 text-jb-orange',
  'bg-jb-purple/20 text-jb-purple',
  'bg-jb-teal/20 text-jb-teal',
  'bg-jb-yellow/20 text-jb-yellow',
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getFirstLine(message: string): string {
  const lines = message.split('\n');
  return lines[0] || message;
}

function getAvatarLetter(author: string): string {
  const trimmed = author.trim();
  return trimmed.charAt(0).toUpperCase() || '?';
}

interface CommitRowProps {
  commit: CommitNode;
  onClick?: (sha: string) => void;
}

function CommitRow({ commit, onClick }: CommitRowProps) {
  const refBadges = getRefBadges(commit.refs);
  const firstLine = getFirstLine(commit.message);
  const avatarColor = getAvatarColor(commit.author);
  const isMerge = commit.parents.length > 1;

  return (
    <button
      onClick={() => onClick?.(commit.sha)}
      className="w-full text-left flex items-start gap-2 px-2 py-1 hover:bg-jb-bg-light border-b border-jb-border/50 group min-h-[36px]"
    >
      {/* Avatar */}
      <div
        className={`flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-2xs font-bold ${avatarColor}`}
      >
        {getAvatarLetter(commit.author)}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          {refBadges.length > 0 && (
            <div className="flex items-center gap-0.5 flex-shrink-0">
              {refBadges.slice(0, 3).map((badge, idx) => (
                <span
                  key={idx}
                  className={`inline-flex items-center gap-0.5 px-1 py-0 rounded text-2xs border ${REF_STYLES[badge.type]}`}
                >
                  {badge.type === 'tag' && <Tag size={8} />}
                  {badge.type === 'branch' && <GitBranch size={8} />}
                  <span className="truncate max-w-24">{badge.name}</span>
                </span>
              ))}
            </div>
          )}
          <span className="text-xs text-jb-text truncate group-hover:text-jb-accent">
            {firstLine}
          </span>
        </div>

        <div className="flex items-center gap-2 mt-0.5 text-2xs text-jb-text-dim">
          <span className="font-code text-jb-accent/80">{commit.shortSha}</span>
          <span className="flex items-center gap-0.5 truncate">
            <User size={9} />
            <span className="truncate max-w-24">{commit.author}</span>
          </span>
          <span className="flex items-center gap-0.5">
            <Clock size={9} />
            {formatRelativeDate(commit.date)}
          </span>
          {isMerge && (
            <span className="text-jb-purple flex items-center gap-0.5">
              <GitCommit size={9} />
              merge
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

export default function GitLog({ commits, loading, onCommitClick }: GitLogProps) {
  if (loading && commits.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-jb-text-dim gap-2">
        <RefreshCw size={14} className="animate-spin" />
        <span>Loading log...</span>
      </div>
    );
  }

  if (commits.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-xs text-jb-text-dim gap-2">
        <GitCommit size={24} className="opacity-30" />
        <span>No commits</span>
        <span className="text-2xs">Commit history will appear here</span>
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0">
      {commits.map((commit) => (
        <CommitRow key={commit.sha} commit={commit} onClick={onCommitClick} />
      ))}
    </div>
  );
}

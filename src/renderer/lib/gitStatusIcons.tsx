import React from 'react';

export const GitStatusIcons: Record<string, React.ReactNode> = {
  modified: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="2" width="8" height="8" rx="1" fill="var(--git-modified)" opacity="0.85" />
    </svg>
  ),
  added: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="2" width="8" height="8" rx="1" fill="var(--git-added)" opacity="0.85" />
    </svg>
  ),
  deleted: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="2" width="8" height="8" rx="1" fill="var(--git-deleted)" opacity="0.7" />
    </svg>
  ),
  untracked: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect
        x="2"
        y="2"
        width="8"
        height="8"
        rx="1"
        fill="var(--git-untracked)"
        opacity="0.75"
      />
    </svg>
  ),
  conflicted: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="2" width="8" height="8" rx="1" fill="var(--git-conflicted)" opacity="0.85" />
    </svg>
  ),
};

export function getGitStatusColor(status: string): string {
  const colors: Record<string, string> = {
    modified: 'var(--git-modified)',
    added: 'var(--git-added)',
    deleted: 'var(--git-deleted)',
    untracked: 'var(--git-untracked)',
    conflicted: 'var(--git-conflicted)',
  };
  return colors[status] || 'var(--jb-text-dim)';
}

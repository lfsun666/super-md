import React from 'react';
import { X, FileText, RefreshCw } from 'lucide-react';
import type { GitDiff as GitDiffType } from '../../../shared/types';

interface GitDiffProps {
  diff: GitDiffType | null;
  loading: boolean;
  selectedFile: string | null;
  onClose: () => void;
}

export interface DiffLine {
  type: 'add' | 'del' | 'context' | 'hunk';
  oldNum: number;
  newNum: number;
  content: string;
}

export function computeDiff(oldContent: string, newContent: string): DiffLine[] {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  const result: DiffLine[] = [];

  // Simple LCS-based diff
  const n = oldLines.length;
  const m = newLines.length;
  const dp: number[][] = Array(n + 1)
    .fill(null)
    .map(() => Array(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  let i = 0;
  let j = 0;
  let oldNum = 1;
  let newNum = 1;

  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      result.push({ type: 'context', oldNum, newNum, content: oldLines[i] });
      i++;
      j++;
      oldNum++;
      newNum++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'del', oldNum, newNum: 0, content: oldLines[i] });
      i++;
      oldNum++;
    } else {
      result.push({ type: 'add', oldNum: 0, newNum, content: newLines[j] });
      j++;
      newNum++;
    }
  }

  while (i < n) {
    result.push({ type: 'del', oldNum, newNum: 0, content: oldLines[i] });
    i++;
    oldNum++;
  }

  while (j < m) {
    result.push({ type: 'add', oldNum: 0, newNum, content: newLines[j] });
    j++;
    newNum++;
  }

  return result;
}

function getShortName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

export function DiffLineRow({ line }: { line: DiffLine }) {
  const bgClass =
    line.type === 'add'
      ? 'bg-jb-green/10'
      : line.type === 'del'
        ? 'bg-jb-red/10'
        : '';
  const textClass =
    line.type === 'add'
      ? 'text-jb-green'
      : line.type === 'del'
        ? 'text-jb-red'
        : 'text-jb-text';
  const prefix =
    line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ';

  return (
    <div className={`flex ${bgClass} hover:bg-jb-bg-light`}>
      <span className="w-10 flex-shrink-0 text-right pr-2 text-2xs text-jb-text-dim select-none font-code">
        {line.oldNum > 0 ? line.oldNum : ''}
      </span>
      <span className="w-10 flex-shrink-0 text-right pr-2 text-2xs text-jb-text-dim select-none font-code border-r border-jb-border">
        {line.newNum > 0 ? line.newNum : ''}
      </span>
      <span className={`w-4 flex-shrink-0 text-center select-none font-code ${textClass}`}>
        {prefix}
      </span>
      <span className={`flex-1 pr-2 whitespace-pre font-code ${textClass}`}>
        {line.content || ' '}
      </span>
    </div>
  );
}

export interface SplitRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

/** Pair deleted/added runs side by side for the split (two-pane) diff view. */
export function buildSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.type === 'context' || line.type === 'hunk') {
      rows.push({ left: line, right: line });
      i++;
      continue;
    }
    // Collect the whole changed run, then zip deletions against additions.
    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && (lines[i].type === 'del' || lines[i].type === 'add')) {
      (lines[i].type === 'del' ? dels : adds).push(lines[i]);
      i++;
    }
    const max = Math.max(dels.length, adds.length);
    for (let k = 0; k < max; k++) {
      rows.push({ left: dels[k] ?? null, right: adds[k] ?? null });
    }
  }
  return rows;
}

/** One row of the side-by-side diff: old version left, new version right. */
export function SplitDiffRow({ row }: { row: SplitRow }) {
  const renderSide = (line: DiffLine | null, side: 'left' | 'right') => {
    const num = line ? (side === 'left' ? line.oldNum : line.newNum) : 0;
    const bg = !line
      ? 'bg-jb-bg-light/40'
      : line.type === 'del'
        ? 'bg-jb-red/10'
        : line.type === 'add'
          ? 'bg-jb-green/10'
          : '';
    const text =
      line?.type === 'del'
        ? 'text-jb-red'
        : line?.type === 'add'
          ? 'text-jb-green'
          : 'text-jb-text';
    return (
      <div className={`flex-1 min-w-0 flex ${bg}`}>
        <span className="w-10 flex-shrink-0 text-right pr-2 text-2xs text-jb-text-dim select-none font-code">
          {num > 0 ? num : ''}
        </span>
        <span className={`flex-1 min-w-0 pr-2 whitespace-pre-wrap break-all font-code ${text}`}>
          {line ? line.content || ' ' : ' '}
        </span>
      </div>
    );
  };
  return (
    <div className="flex items-stretch hover:bg-jb-bg-light/50">
      {renderSide(row.left, 'left')}
      <div className="w-px bg-jb-border flex-shrink-0" />
      {renderSide(row.right, 'right')}
    </div>
  );
}

export default function GitDiff({ diff, loading, selectedFile, onClose }: GitDiffProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-jb-text-dim gap-2">
        <RefreshCw size={14} className="animate-spin" />
        <span>Loading diff...</span>
      </div>
    );
  }

  if (!diff || !selectedFile) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-xs text-jb-text-dim gap-2">
        <FileText size={24} className="opacity-30" />
        <span>No file selected</span>
        <span className="text-2xs">Select a file to view its diff</span>
      </div>
    );
  }

  const diffLines = computeDiff(diff.oldContent, diff.newContent);
  const addedCount = diffLines.filter((l) => l.type === 'add').length;
  const removedCount = diffLines.filter((l) => l.type === 'del').length;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-2 py-1 border-b border-jb-border bg-jb-bg-dark">
        <FileText size={12} className="text-jb-text-dim flex-shrink-0" />
        <span className="text-xs text-jb-text truncate flex-1" title={selectedFile}>
          {getShortName(selectedFile)}
        </span>
        <span className="text-2xs text-jb-green flex-shrink-0">+{addedCount}</span>
        <span className="text-2xs text-jb-red flex-shrink-0">-{removedCount}</span>
        <button
          onClick={onClose}
          className="text-jb-text-dim hover:text-jb-text flex-shrink-0"
          title="Close diff"
        >
          <X size={14} />
        </button>
      </div>

      {/* Diff content */}
      <div className="flex-1 overflow-auto font-code text-2xs leading-5">
        {diffLines.length === 0 ? (
          <div className="flex items-center justify-center h-16 text-xs text-jb-text-dim">
            No changes detected
          </div>
        ) : (
          diffLines.map((line, idx) => <DiffLineRow key={idx} line={line} />)
        )}
      </div>
    </div>
  );
}

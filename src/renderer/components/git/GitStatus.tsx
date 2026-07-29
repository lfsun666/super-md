import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  FileText,
  Check,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Undo2,
  EyeOff,
} from 'lucide-react';
import { getGitStatusColor } from '../../lib/gitStatusIcons';
import type { GitStatus, GitFile } from '../../../shared/types';

/** Single-letter status badge shown at the right edge of a row (JetBrains style). */
const STATUS_LETTER: Record<string, string> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  untracked: 'U',
  conflicted: 'C',
  renamed: 'R',
};

interface GitStatusProps {
  status: GitStatus | null;
  loading: boolean;
  /** Reports the currently checked file paths — the commit box commits exactly these. */
  onSelectionChange: (paths: string[]) => void;
  /** Shelve the checked files into a stash (restore later from the Stashes tab). */
  onStashSelected: (paths: string[]) => void;
  onFileClick: (file: GitFile, staged: boolean) => void;
  onDiscard?: (file: GitFile) => void;
  onDiscardAll?: () => void;
  onIgnore?: (file: GitFile) => void;
}

function getShortName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function getDirPath(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  if (parts.length <= 1) return '';
  return parts.slice(0, -1).join('/');
}

/** Checkbox that also renders the indeterminate (partially selected) state. */
function TriCheckbox({
  checked,
  indeterminate,
  onChange,
  title,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (checked: boolean) => void;
  title?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(e) => {
        e.stopPropagation();
        onChange(e.target.checked);
      }}
      onClick={(e) => e.stopPropagation()}
      title={title}
      className="w-3 h-3 accent-jb-accent flex-shrink-0 cursor-pointer"
    />
  );
}

interface FileRowProps {
  file: GitFile;
  checked: boolean;
  onToggle: (file: GitFile, checked: boolean) => void;
  onClick: (file: GitFile) => void;
  onDiscard?: (file: GitFile) => void;
  onIgnore?: (file: GitFile) => void;
}

function FileRow({ file, checked, onToggle, onClick, onDiscard, onIgnore }: FileRowProps) {
  const rel = file.relativePath || file.path;
  const color = getGitStatusColor(file.status);
  const dir = getDirPath(rel);
  return (
    <div
      className={`group flex items-center gap-1.5 pl-3 pr-2 py-[3px] hover:bg-jb-bg-light cursor-pointer text-xs transition-colors ${
        checked ? 'bg-jb-accent/10' : 'opacity-70'
      }`}
      onClick={() => onClick(file)}
      title={rel}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          e.stopPropagation();
          onToggle(file, e.target.checked);
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-3 h-3 accent-jb-accent flex-shrink-0"
      />
      {/* File name colored by status; deleted files get a strike-through */}
      <span
        className={`truncate flex-shrink-0 max-w-[60%] ${file.status === 'deleted' ? 'line-through opacity-70' : ''}`}
        style={{ color }}
      >
        {getShortName(rel)}
      </span>
      {dir && (
        <span className="flex-1 min-w-0 truncate text-2xs text-jb-text-dim opacity-50">
          {dir}
        </span>
      )}
      {!dir && <span className="flex-1" />}
      {/* Hover actions replace the status letter to keep rows quiet */}
      <div className="hidden group-hover:flex items-center gap-0.5 flex-shrink-0">
        {onIgnore && file.status === 'untracked' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onIgnore(file);
            }}
            title="Add to .gitignore"
            className="p-0.5 rounded hover:bg-jb-border text-jb-text-dim hover:text-jb-orange transition-colors"
          >
            <EyeOff size={11} />
          </button>
        )}
        {onDiscard && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDiscard(file);
            }}
            title="Discard changes (rollback)"
            className="p-0.5 rounded hover:bg-jb-border text-jb-text-dim hover:text-jb-red transition-colors"
          >
            <Undo2 size={11} />
          </button>
        )}
      </div>
      {/* Status letter chip — tinted background makes the state readable at a glance */}
      <span
        className="group-hover:hidden min-w-[16px] px-0.5 py-px text-center text-2xs font-bold rounded flex-shrink-0 leading-none"
        style={{
          color,
          backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`,
        }}
      >
        {STATUS_LETTER[file.status] ?? '•'}
      </span>
    </div>
  );
}

interface GroupProps {
  title: string;
  icon: React.ReactNode;
  files: GitFile[];
  onFileClick: (file: GitFile) => void;
  checkedSet: Set<string>;
  onToggleFile: (file: GitFile, checked: boolean) => void;
  onToggleGroup: (files: GitFile[], checked: boolean) => void;
  onDiscard?: (file: GitFile) => void;
  onIgnore?: (file: GitFile) => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  accentClass: string;
  /** Tailwind classes for the count badge — group color coding. */
  badgeClass: string;
}

function FileGroup({
  title,
  icon,
  files,
  onFileClick,
  checkedSet,
  onToggleFile,
  onToggleGroup,
  onDiscard,
  onIgnore,
  secondaryActionLabel,
  onSecondaryAction,
  accentClass,
  badgeClass,
}: GroupProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (files.length === 0) return null;

  const selectedInGroup = files.filter((f) => checkedSet.has(f.path)).length;
  const allSelected = selectedInGroup === files.length;

  return (
    <div className="pb-0.5">
      {/* Group header — actions only surface on hover to reduce noise */}
      <div
        className={`group/hdr flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none ${accentClass}`}
        onClick={() => setCollapsed(!collapsed)}
      >
        <span className="text-jb-text-dim flex-shrink-0">
          {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        </span>
        {/* Group checkbox — check / uncheck every file in this group */}
        <TriCheckbox
          checked={allSelected}
          indeterminate={selectedInGroup > 0 && !allSelected}
          onChange={(checked) => onToggleGroup(files, checked)}
          title={allSelected ? 'Uncheck group' : 'Check group'}
        />
        {icon}
        <span className="text-2xs font-semibold uppercase tracking-wider text-jb-text">
          {title}
        </span>
        <span className={`text-2xs px-1.5 py-px rounded-full leading-none font-semibold ${badgeClass}`}>
          {files.length}
        </span>
        <span className="flex-1" />
        {secondaryActionLabel && onSecondaryAction && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSecondaryAction();
            }}
            className="opacity-0 group-hover/hdr:opacity-100 text-2xs px-1.5 py-0.5 rounded hover:bg-jb-bg-light transition-all text-jb-red/80 hover:text-jb-red"
            title={secondaryActionLabel}
          >
            {secondaryActionLabel}
          </button>
        )}
      </div>
      {!collapsed && (
        <div>
          {files.map((file) => (
            <FileRow
              key={file.path}
              file={file}
              checked={checkedSet.has(file.path)}
              onToggle={onToggleFile}
              onClick={onFileClick}
              onDiscard={onDiscard}
              onIgnore={onIgnore}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function GitStatus({
  status,
  loading,
  onSelectionChange,
  onStashSelected,
  onFileClick,
  onDiscard,
  onDiscardAll,
  onIgnore,
}: GitStatusProps) {
  // Everything is checked by default; we only remember what the user UNchecked
  // so files appearing after a refresh start out checked automatically.
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  // Merge staged + unstaged + untracked into one flat "Changes" list — the
  // staging area is an implementation detail the UI no longer surfaces.
  // A file that is both staged and modified again appears once.
  const { changes, conflicted, stagedOnly } = useMemo(() => {
    if (!status) {
      return { changes: [] as GitFile[], conflicted: [] as GitFile[], stagedOnly: new Set<string>() };
    }
    const stagedPaths = new Set(status.staged.map((f) => f.path));
    const unstagedPaths = new Set(status.unstaged.map((f) => f.path));
    const merged: GitFile[] = [
      ...status.staged,
      ...status.unstaged.filter((f) => !stagedPaths.has(f.path)),
      ...status.untracked,
    ];
    // Staged-only files diff against HEAD..index; everything else against the worktree.
    const stagedOnlySet = new Set(
      status.staged.filter((f) => !unstagedPaths.has(f.path)).map((f) => f.path)
    );
    return { changes: merged, conflicted: status.conflicted, stagedOnly: stagedOnlySet };
  }, [status]);

  const allFiles = useMemo(() => [...conflicted, ...changes], [conflicted, changes]);
  const checkedSet = useMemo(
    () => new Set(allFiles.filter((f) => !excluded.has(f.path)).map((f) => f.path)),
    [allFiles, excluded]
  );

  // Tell the commit box which files are checked (it commits exactly these).
  useEffect(() => {
    onSelectionChange(Array.from(checkedSet));
  }, [checkedSet, onSelectionChange]);

  const toggleFile = (file: GitFile, checked: boolean) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (checked) next.delete(file.path);
      else next.add(file.path);
      return next;
    });
  };

  // Check / uncheck a whole group at once (group header or master checkbox).
  const toggleGroup = (files: GitFile[], checked: boolean) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      for (const f of files) {
        if (checked) next.delete(f.path);
        else next.add(f.path);
      }
      return next;
    });
  };

  if (loading && !status) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-jb-text-dim gap-2">
        <RefreshCw size={14} className="animate-spin" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-xs text-jb-text-dim gap-1">
        <FileText size={20} className="opacity-40" />
        <span>No changes</span>
      </div>
    );
  }

  if (allFiles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-xs text-jb-text-dim gap-1">
        <Check size={20} className="text-jb-green opacity-60" />
        <span>Working tree clean</span>
        <span className="text-2xs">No changes to commit</span>
      </div>
    );
  }

  const selectedCount = checkedSet.size;
  const allSelected = selectedCount === allFiles.length;

  return (
    <div className="flex flex-col">
      {/* Sticky toolbar — master check all / none plus "stash checked" */}
      <div
        className={`flex items-center gap-1.5 px-3 py-1.5 border-b border-jb-border sticky top-0 z-10 transition-colors ${
          selectedCount > 0 ? 'bg-jb-accent/10' : 'bg-jb-bg-dark'
        }`}
      >
        <TriCheckbox
          checked={allSelected}
          indeterminate={selectedCount > 0 && !allSelected}
          onChange={(checked) => toggleGroup(allFiles, checked)}
          title={allSelected ? 'Uncheck all' : 'Check all'}
        />
        <button
          onClick={() => toggleGroup(allFiles, !allSelected)}
          className="text-2xs text-jb-text-dim hover:text-jb-text transition-colors"
        >
          {allSelected ? 'Uncheck All' : 'Check All'}
        </button>
        <span className="text-2xs text-jb-text flex-1 text-right font-medium">
          {`${selectedCount} / ${allFiles.length} to commit`}
        </span>
        {selectedCount > 0 && (
          <button
            onClick={() => onStashSelected(Array.from(checkedSet))}
            title="Stash the checked files — they leave this list and can be restored from the Stashes tab"
            className="text-2xs text-jb-purple hover:text-white hover:bg-jb-purple/80 flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-jb-purple/40 transition-colors"
          >
            <Archive size={10} /> Stash
          </button>
        )}
      </div>

      <FileGroup
        title="Conflicted"
        icon={<AlertTriangle size={12} className="text-jb-red" />}
        files={conflicted}
        onFileClick={(f) => onFileClick(f, false)}
        checkedSet={checkedSet}
        onToggleFile={toggleFile}
        onToggleGroup={toggleGroup}
        accentClass="bg-jb-red/10 border-l-2 border-l-jb-red"
        badgeClass="bg-jb-red/20 text-jb-red"
      />
      <FileGroup
        title="Changes"
        icon={<FileText size={12} className="text-jb-yellow" />}
        files={changes}
        onFileClick={(f) => onFileClick(f, stagedOnly.has(f.path))}
        checkedSet={checkedSet}
        onToggleFile={toggleFile}
        onToggleGroup={toggleGroup}
        onDiscard={onDiscard}
        onIgnore={onIgnore}
        secondaryActionLabel={onDiscardAll ? 'Discard All' : undefined}
        onSecondaryAction={onDiscardAll}
        accentClass="bg-jb-yellow/5 border-l-2 border-l-jb-yellow/70"
        badgeClass="bg-jb-yellow/20 text-jb-yellow"
      />
    </div>
  );
}

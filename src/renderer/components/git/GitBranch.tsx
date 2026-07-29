import React, { useState } from 'react';
import {
  GitBranch as GitBranchIcon,
  GitMerge,
  Plus,
  Trash2,
  Check,
  X,
  ChevronDown,
  ChevronRight,
  Globe,
  RefreshCw,
} from 'lucide-react';
import type { BranchInfo } from '../../../shared/types';

interface GitBranchProps {
  branches: { local: BranchInfo[]; remote: BranchInfo[] };
  currentBranch: string;
  onCheckout: (branch: string) => void;
  onCreateBranch: (name: string) => void;
  onDeleteBranch: (name: string) => void;
  onMerge?: (branch: string) => void;
}

function getShortName(branchName: string): string {
  // For remote branches like "origin/main", show just "main"
  const parts = branchName.split('/');
  return parts[parts.length - 1] || branchName;
}

function getRemotePrefix(branchName: string): string {
  const parts = branchName.split('/');
  if (parts.length > 1) {
    return parts.slice(0, -1).join('/');
  }
  return '';
}

interface BranchRowProps {
  branch: BranchInfo;
  isCurrent: boolean;
  onCheckout: (branch: string) => void;
  onDelete: (branch: string) => void;
  onMerge?: (branch: string) => void;
}

function BranchRow({ branch, isCurrent, onCheckout, onDelete, onMerge }: BranchRowProps) {
  return (
    <div
      className={`group flex items-center gap-1.5 px-2 py-1 text-xs cursor-pointer hover:bg-jb-bg-light ${
        isCurrent ? 'bg-jb-accent/10' : ''
      }`}
      onClick={() => !isCurrent && onCheckout(branch.name)}
      onDoubleClick={() => !isCurrent && onCheckout(branch.name)}
      title={branch.name}
    >
      {isCurrent ? (
        <Check size={12} className="text-jb-accent flex-shrink-0" />
      ) : (
        <GitBranchIcon size={12} className="text-jb-text-dim flex-shrink-0 opacity-0 group-hover:opacity-100" />
      )}
      <div className="flex-1 min-w-0 flex items-baseline gap-1">
        <span className={`truncate ${isCurrent ? 'text-jb-accent font-medium' : 'text-jb-text'}`}>
          {getShortName(branch.name)}
        </span>
        {!branch.isRemote && branch.tracking && (
          <span className="text-2xs text-jb-text-dim truncate">
            → {branch.tracking}
          </span>
        )}
      </div>
      {!isCurrent && onMerge && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onMerge(branch.name);
          }}
          className="opacity-0 group-hover:opacity-100 text-jb-text-dim hover:text-jb-accent flex-shrink-0 transition-opacity"
          title="Merge into current branch"
        >
          <GitMerge size={11} />
        </button>
      )}
      {!isCurrent && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete(branch.name);
          }}
          className="opacity-0 group-hover:opacity-100 text-jb-text-dim hover:text-jb-red flex-shrink-0 transition-opacity"
          title="Delete branch"
        >
          <Trash2 size={11} />
        </button>
      )}
    </div>
  );
}

interface SectionProps {
  title: string;
  icon: React.ReactNode;
  branches: BranchInfo[];
  currentBranch: string;
  onCheckout: (branch: string) => void;
  onDelete: (branch: string) => void;
  onMerge?: (branch: string) => void;
  defaultOpen?: boolean;
}

function BranchSection({
  title,
  icon,
  branches,
  currentBranch,
  onCheckout,
  onDelete,
  onMerge,
  defaultOpen = true,
}: SectionProps) {
  const [collapsed, setCollapsed] = useState(!defaultOpen);

  return (
    <div className="border-b border-jb-border">
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="flex items-center gap-1 w-full px-2 py-1 hover:bg-jb-bg-light text-left"
      >
        {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        {icon}
        <span className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim flex-1">
          {title}
        </span>
        <span className="text-2xs text-jb-text-dim">{branches.length}</span>
      </button>
      {!collapsed && (
        <div>
          {branches.map((branch) => (
            <BranchRow
              key={branch.name}
              branch={branch}
              isCurrent={branch.name === currentBranch || getShortName(branch.name) === currentBranch}
              onCheckout={onCheckout}
              onDelete={onDelete}
              onMerge={onMerge}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function GitBranch({
  branches,
  currentBranch,
  onCheckout,
  onCreateBranch,
  onDeleteBranch,
  onMerge,
}: GitBranchProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');

  const handleCreate = () => {
    const name = newBranchName.trim();
    if (name) {
      onCreateBranch(name);
      setNewBranchName('');
      setIsCreating(false);
    }
  };

  const handleCancel = () => {
    setNewBranchName('');
    setIsCreating(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCreate();
    } else if (e.key === 'Escape') {
      handleCancel();
    }
  };

  const hasBranches = branches.local.length > 0 || branches.remote.length > 0;

  return (
    <div className="flex flex-col">
      {/* New branch button */}
      <div className="px-2 py-1.5 border-b border-jb-border">
        {isCreating ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              type="text"
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="branch-name"
              className="flex-1 text-xs bg-jb-bg border border-jb-border rounded px-1.5 py-0.5 text-jb-text focus:outline-none focus:border-jb-accent font-code"
            />
            <button
              onClick={handleCreate}
              className="text-jb-green hover:text-jb-green"
              title="Create branch"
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
            className="flex items-center gap-1 text-xs text-jb-accent hover:text-jb-accent-hover"
          >
            <Plus size={12} />
            New Branch...
          </button>
        )}
      </div>

      {/* Branch sections */}
      <div className="flex-1 overflow-y-auto">
        {!hasBranches ? (
          <div className="flex flex-col items-center justify-center h-24 text-xs text-jb-text-dim gap-1">
            <GitBranchIcon size={20} className="opacity-30" />
            <span>No branches</span>
          </div>
        ) : (
          <>
            <BranchSection
              title="Local"
              icon={<GitBranchIcon size={12} className="text-jb-text-dim" />}
              branches={branches.local}
              currentBranch={currentBranch}
              onCheckout={onCheckout}
              onDelete={onDeleteBranch}
              onMerge={onMerge}
              defaultOpen={true}
            />
            <BranchSection
              title="Remote"
              icon={<Globe size={12} className="text-jb-text-dim" />}
              branches={branches.remote}
              currentBranch={currentBranch}
              onCheckout={onCheckout}
              onDelete={onDeleteBranch}
              onMerge={onMerge}
              defaultOpen={false}
            />
          </>
        )}
      </div>
    </div>
  );
}

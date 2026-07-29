import React from 'react';
import {
  FolderTree,
  GitBranch,
  ListTree,
  Search,
  Settings,
} from 'lucide-react';
import type { LeftView } from '../../App';

interface SideBarProps {
  activeView: LeftView;
  panelVisible?: boolean;
  onViewChange: (view: LeftView) => void;
  onOpenSearch?: () => void;
  onOpenSettings?: () => void;
}

const views: { id: LeftView; icon: React.ElementType; label: string }[] = [
  { id: 'files', icon: FolderTree, label: 'Files' },
  { id: 'search', icon: Search, label: 'Search in Files' },
  { id: 'outline', icon: ListTree, label: 'Outline' },
  { id: 'git', icon: GitBranch, label: 'Git' },
];

export default function SideBar({
  activeView,
  panelVisible = true,
  onViewChange,
  onOpenSearch,
  onOpenSettings,
}: SideBarProps) {
  return (
    <div className="w-12 flex-shrink-0 bg-jb-bg-dark border-r border-jb-border flex flex-col items-center py-2 gap-1">
      {/* Top: View switchers — clicking the active one collapses the dock */}
      {views.map(({ id, icon: Icon, label }) => (
        <button
          key={id}
          onClick={() => onViewChange(id)}
          title={`${label}${activeView === id && panelVisible ? ' — click to collapse' : ''}`}
          className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
            activeView === id && panelVisible
              ? 'bg-jb-accent/20 text-jb-accent'
              : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg'
          }`}
        >
          <Icon size={18} />
        </button>
      ))}

      {/* Spacer pushes bottom icons down */}
      <div className="flex-1" />

      {/* Bottom: Command palette + Settings */}
      <button
        onClick={onOpenSearch}
        title="Command Palette (Ctrl+Shift+P)"
        className="w-8 h-8 flex items-center justify-center rounded-md text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
      >
        <Search size={18} />
      </button>
      <button
        onClick={onOpenSettings}
        title="Settings (Ctrl+,)"
        className="w-8 h-8 flex items-center justify-center rounded-md text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
      >
        <Settings size={18} />
      </button>
    </div>
  );
}

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { FileNode } from '../../../shared/types';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useEditorStore } from '../../stores/editorStore';
import FileHistoryModal from '../git/FileHistoryModal';
import { getFileKind } from '../../lib/fileKind';
import {
  Folder,
  FolderOpen,
  File as FileIcon,
  FileText,
  FileJson,
  FileCode,
  Image as ImageIcon,
  Table2,
  FileSpreadsheet,
  FileType2,
  FileArchive,
  Film,
  Music,
  Shapes,
  ChevronRight,
  ChevronDown,
  Plus,
  Pencil,
  Trash2,
  History,
  ExternalLink,
} from 'lucide-react';

export interface FileTreeProps {
  root: FileNode | null;
  onFileClick: (filePath: string) => void;
  loading?: boolean;
  /** Currently active editor file — highlighted in the tree. */
  activePath?: string | null;
  /** Reveal request: expand ancestors and scroll the file into view. */
  reveal?: RevealRequest | null;
  /** Expand-all / collapse-all request from the dock toolbar. */
  fold?: FoldRequest | null;
  /** Root context-menu request (right-click on the dock toolbar row). */
  rootMenu?: RootMenuRequest | null;
}

/** A reveal request; `nonce` changes so the same path can be revealed again. */
export interface RevealRequest {
  path: string;
  nonce: number;
}

/** Root context-menu request at given screen coordinates. */
export interface RootMenuRequest {
  x: number;
  y: number;
  nonce: number;
}

/** Expand/collapse-all request; `nonce` lets the same action fire again. */
export interface FoldRequest {
  mode: 'expand' | 'collapse';
  nonce: number;
}

/** Whether `childPath` is inside directory `dirPath` (either separator). */
function isInsideDir(childPath: string, dirPath: string): boolean {
  return childPath.startsWith(dirPath + '\\') || childPath.startsWith(dirPath + '/');
}

/** Per-kind file icon so different formats are recognizable at a glance. */
function FileKindIcon({ name }: { name: string }) {
  switch (getFileKind(name)) {
    case 'markdown':
      return <FileText size={13} className="flex-shrink-0 text-jb-blue" />;
    case 'html':
      return <FileCode size={13} className="flex-shrink-0 text-jb-orange" />;
    case 'json':
      return <FileJson size={13} className="flex-shrink-0 text-jb-yellow" />;
    case 'csv':
      return <Table2 size={13} className="flex-shrink-0 text-jb-green" />;
    case 'excel':
      return <FileSpreadsheet size={13} className="flex-shrink-0 text-jb-green" />;
    case 'word':
      return <FileType2 size={13} className="flex-shrink-0 text-jb-blue" />;
    case 'pdf':
      return <FileText size={13} className="flex-shrink-0 text-jb-red" />;
    case 'drawio':
      return <Shapes size={13} className="flex-shrink-0 text-jb-orange" />;
    case 'audio':
      return <Music size={13} className="flex-shrink-0 text-jb-purple" />;
    case 'video':
      return <Film size={13} className="flex-shrink-0 text-jb-purple" />;
    case 'archive':
      return <FileArchive size={13} className="flex-shrink-0 text-jb-yellow" />;
    case 'image':
      return <ImageIcon size={13} className="flex-shrink-0 text-jb-purple" />;
    case 'code':
      return <FileCode size={13} className="flex-shrink-0 text-jb-teal" />;
    default:
      return <FileIcon size={13} className="flex-shrink-0 text-jb-text-dim" />;
  }
}

interface ContextMenuState {
  x: number;
  y: number;
  node: FileNode;
}

interface CreatingState {
  parentPath: string;
  type: 'file' | 'folder';
}

/** Directory part of a path (falls back to the path itself for root-like input). */
function parentDirOf(p: string): string {
  const lastSep = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  return lastSep >= 0 ? p.substring(0, lastSep) : p;
}

/** Depth-first lookup of a node by exact path. */
function findNodeByPath(node: FileNode, target: string): FileNode | null {
  if (node.path === target) return node;
  for (const child of node.children ?? []) {
    const found = findNodeByPath(child, target);
    if (found) return found;
  }
  return null;
}

/** Whether dragging `src` onto directory `targetDir` is a meaningful move. */
function canDropInto(src: string | null, targetDir: string): boolean {
  if (!src) return false;
  if (src === targetDir) return false; // onto itself
  if (parentDirOf(src) === targetDir) return false; // already there
  if (isInsideDir(targetDir, src)) return false; // folder into its own descendant
  return true;
}

/** Inline rename input that replaces the node label. */
function RenameInput({
  initialName,
  onSubmit,
  onCancel,
}: {
  initialName: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (value.trim()) onSubmit(value.trim());
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <input
      ref={inputRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        if (value.trim()) onSubmit(value.trim());
        else onCancel();
      }}
      className="text-xs bg-jb-bg-dark border border-jb-accent rounded px-1 py-0.5 text-jb-text outline-none w-full"
      style={{ caretColor: 'var(--jb-accent)' }}
    />
  );
}

/**
 * A single tree node row with expand/collapse and context menu support.
 * Inline rename/create inputs are rendered here so they work at ANY depth
 * (they used to exist only for top-level nodes, which made the context
 * menu appear broken for nested files/folders).
 */
function TreeRow({
  node,
  depth,
  onFileClick,
  onContextMenu,
  renamingPath,
  creating,
  onRenameSubmit,
  onCreateSubmit,
  onEditCancel,
  activePath,
  reveal,
  fold,
  dragPath,
  dropDir,
  onDragStartNode,
  onDragEndNode,
  onDragOverDir,
  onDropInto,
}: {
  node: FileNode;
  depth: number;
  onFileClick: (path: string) => void;
  onContextMenu: (e: React.MouseEvent, node: FileNode) => void;
  renamingPath: string | null;
  creating: CreatingState | null;
  onRenameSubmit: (name: string) => void;
  onCreateSubmit: (name: string) => void;
  onEditCancel: () => void;
  activePath?: string | null;
  reveal?: RevealRequest | null;
  fold?: FoldRequest | null;
  /** Path currently being dragged (drag-to-move), if any. */
  dragPath: string | null;
  /** Directory currently highlighted as the drop target. */
  dropDir: string | null;
  onDragStartNode: (path: string) => void;
  onDragEndNode: () => void;
  onDragOverDir: (dirPath: string | null) => void;
  onDropInto: (dirPath: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(depth < 1);
  const isCreatingHere = node.isDirectory && creating?.parentPath === node.path;
  const rowRef = useRef<HTMLButtonElement>(null);
  // Hovering a closed folder while dragging auto-expands it after a beat.
  const expandTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (expandTimer.current != null) window.clearTimeout(expandTimer.current);
    },
    []
  );

  const handleDragStart = useCallback(
    (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', node.path);
      onDragStartNode(node.path);
    },
    [node.path, onDragStartNode]
  );

  // Auto-expand a folder when a new file/folder is being created inside it.
  useEffect(() => {
    if (isCreatingHere) setIsOpen(true);
  }, [isCreatingHere]);

  // Reveal support: folders on the path open up; the target file scrolls
  // into view (it may mount a few renders after its ancestors expand).
  useEffect(() => {
    if (!reveal) return;
    if (node.isDirectory && isInsideDir(reveal.path, node.path)) {
      setIsOpen(true);
    } else if (!node.isDirectory && reveal.path === node.path) {
      rowRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  // Expand/collapse-all. Running on mount is what makes "expand all"
  // cascade: child rows mounted by an opening parent see the same request
  // and open themselves in turn.
  useEffect(() => {
    if (!fold || !node.isDirectory) return;
    setIsOpen(fold.mode === 'expand');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fold]);

  const handleClick = useCallback(() => {
    if (node.isDirectory) {
      setIsOpen((v) => !v);
    } else {
      onFileClick(node.path);
    }
  }, [node, onFileClick]);

  if (node.isDirectory) {
    return (
      <div>
        {renamingPath === node.path ? (
          <div
            className="flex items-center gap-1 py-0.5 px-1"
            style={{ paddingLeft: depth * 16 + 4 }}
          >
            <Folder size={13} className="text-jb-accent flex-shrink-0" />
            <RenameInput
              initialName={node.name}
              onSubmit={onRenameSubmit}
              onCancel={onEditCancel}
            />
          </div>
        ) : (
          <button
            className={`flex items-center gap-1 w-full text-left py-0.5 px-1 hover:bg-jb-bg rounded text-xs text-jb-text transition-colors ${
              dropDir === node.path ? 'bg-jb-accent/20 ring-1 ring-inset ring-jb-accent' : ''
            }`}
            style={{ paddingLeft: depth * 16 + 4 }}
            onClick={handleClick}
            onContextMenu={(e) => onContextMenu(e, node)}
            draggable
            onDragStart={handleDragStart}
            onDragEnd={onDragEndNode}
            onDragOver={(e) => {
              e.stopPropagation();
              if (!canDropInto(dragPath, node.path)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dropDir !== node.path) onDragOverDir(node.path);
              if (!isOpen && expandTimer.current == null) {
                expandTimer.current = window.setTimeout(() => {
                  expandTimer.current = null;
                  setIsOpen(true);
                }, 600);
              }
            }}
            onDragLeave={(e) => {
              if (expandTimer.current != null) {
                window.clearTimeout(expandTimer.current);
                expandTimer.current = null;
              }
              if (dropDir === node.path && !e.currentTarget.contains(e.relatedTarget as Node)) {
                onDragOverDir(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (expandTimer.current != null) {
                window.clearTimeout(expandTimer.current);
                expandTimer.current = null;
              }
              onDropInto(node.path);
            }}
          >
            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {isOpen ? (
              <FolderOpen size={13} className="text-jb-accent flex-shrink-0" />
            ) : (
              <Folder size={13} className="text-jb-accent flex-shrink-0" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
        )}
        {/* Inline create input — first row inside the target folder */}
        {isOpen && isCreatingHere && creating && (
          <div
            className="flex items-center gap-1 py-0.5 px-1"
            style={{ paddingLeft: (depth + 1) * 16 + 4 }}
          >
            {creating.type === 'file' ? (
              <FileIcon size={13} className="text-jb-text-dim flex-shrink-0" />
            ) : (
              <Folder size={13} className="text-jb-accent flex-shrink-0" />
            )}
            <RenameInput
              initialName=""
              onSubmit={onCreateSubmit}
              onCancel={onEditCancel}
            />
          </div>
        )}
        {isOpen &&
          node.children?.map((child) => (
            <TreeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              onFileClick={onFileClick}
              onContextMenu={onContextMenu}
              renamingPath={renamingPath}
              creating={creating}
              onRenameSubmit={onRenameSubmit}
              onCreateSubmit={onCreateSubmit}
              onEditCancel={onEditCancel}
              activePath={activePath}
              reveal={reveal}
              fold={fold}
              dragPath={dragPath}
              dropDir={dropDir}
              onDragStartNode={onDragStartNode}
              onDragEndNode={onDragEndNode}
              onDragOverDir={onDragOverDir}
              onDropInto={onDropInto}
            />
          ))}
      </div>
    );
  }

  if (renamingPath === node.path) {
    return (
      <div
        className="flex items-center gap-1 py-0.5 px-1"
        style={{ paddingLeft: depth * 16 + 20 }}
      >
        <FileIcon size={13} className="text-jb-text-dim flex-shrink-0" />
        <RenameInput
          initialName={node.name}
          onSubmit={onRenameSubmit}
          onCancel={onEditCancel}
        />
      </div>
    );
  }

  const isActive = activePath === node.path;
  // Dropping onto a file moves the dragged item into the file's folder.
  const fileDropDir = parentDirOf(node.path);

  return (
    <button
      ref={rowRef}
      className={`flex items-center gap-1 w-full text-left py-0.5 px-1 rounded text-xs transition-colors ${
        isActive
          ? 'bg-jb-accent/20 text-jb-text'
          : 'text-jb-text-dim hover:bg-jb-bg'
      }`}
      style={{ paddingLeft: depth * 16 + 20 }}
      onClick={() => onFileClick(node.path)}
      onContextMenu={(e) => onContextMenu(e, node)}
      title={node.path}
      draggable
      onDragStart={handleDragStart}
      onDragEnd={onDragEndNode}
      onDragOver={(e) => {
        e.stopPropagation();
        if (!canDropInto(dragPath, fileDropDir)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dropDir !== fileDropDir) onDragOverDir(fileDropDir);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDropInto(fileDropDir);
      }}
    >
      <FileKindIcon name={node.name} />
      <span className="truncate">{node.name}</span>
    </button>
  );
}

export function FileTree({ root, onFileClick, loading, activePath, reveal, fold, rootMenu }: FileTreeProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [renaming, setRenaming] = useState<{ node: FileNode } | null>(null);
  const [historyFile, setHistoryFile] = useState<string | null>(null);
  const { repoPath, isRepo } = useWorkspaceStore();
  const [creating, setCreating] = useState<CreatingState | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // Drag-to-move: the dragged node's path and the highlighted drop directory.
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropDir, setDropDir] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const onClick = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Keep the menu fully inside the viewport (rows near the bottom edge
  // used to push it off screen).
  useEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(contextMenu.x, window.innerWidth - rect.width - 4));
    const ny = Math.max(0, Math.min(contextMenu.y, window.innerHeight - rect.height - 4));
    if (nx !== contextMenu.x || ny !== contextMenu.y) {
      setContextMenu({ ...contextMenu, x: nx, y: ny });
    }
  }, [contextMenu]);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, node: FileNode) => {
      e.preventDefault();
      e.stopPropagation();
      setContextMenu({ x: e.clientX, y: e.clientY, node });
    },
    []
  );

  const triggerRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  // We use root directly, but the refresh mechanism reloads the tree from disk.
  const [displayTree, setDisplayTree] = useState<FileNode | null>(root);
  useEffect(() => {
    if (refreshKey > 0 && root?.path) {
      window.api?.fs?.openFolder(root.path).then((tree) => {
        if (tree) setDisplayTree(tree);
      });
    } else {
      setDisplayTree(root);
    }
  }, [root, refreshKey]);

  // Root-level context menu requested from outside (dock toolbar row) —
  // creating files at the workspace root must work however long the tree is.
  useEffect(() => {
    if (rootMenu && displayTree) {
      setContextMenu({ x: rootMenu.x, y: rootMenu.y, node: displayTree });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootMenu]);

  // New file/folder go into the clicked folder — or, when a file was
  // right-clicked, into the folder that contains it.
  const startCreate = useCallback((node: FileNode, type: 'file' | 'folder') => {
    setContextMenu(null);
    const parentPath = node.isDirectory ? node.path : parentDirOf(node.path);
    setCreating({ parentPath, type });
  }, []);

  const handleRename = useCallback((node: FileNode) => {
    setContextMenu(null);
    setRenaming({ node });
  }, []);

  const handleDelete = useCallback(
    async (node: FileNode) => {
      setContextMenu(null);
      const kind = node.isDirectory ? 'folder' : 'file';
      const ok = await window.api.dialog.confirm({
        message: `Delete ${kind} "${node.name}"?`,
        detail: `${node.isDirectory ? 'All contents will be deleted.\n' : ''}This cannot be undone.`,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return;
      try {
        await window.api?.fs?.delete(node.path);
        toast.success(`Deleted ${node.name}`);
        triggerRefresh();
      } catch (err) {
        console.error('Failed to delete:', err);
        toast.error('Delete failed', {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [triggerRefresh]
  );

  const handleShowHistory = useCallback((node: FileNode) => {
    setContextMenu(null);
    setHistoryFile(node.path);
  }, []);

  const handleRevealInExplorer = useCallback((node: FileNode) => {
    setContextMenu(null);
    window.api?.shell?.showInFolder(node.path);
  }, []);

  const handleCreateSubmit = useCallback(
    async (name: string) => {
      if (!creating) return;
      try {
        if (creating.type === 'file') {
          // Default to markdown when no extension is given (dotfiles keep their name).
          const fileName = /\.[^.\\/]+$/.test(name) ? name : `${name}.md`;
          const created = await window.api?.fs?.createFile(creating.parentPath, fileName);
          toast.success(`Created ${fileName}`);
          // Open freshly created editable files right away (anything except
          // images/binaries — extension-less names count as markdown).
          const kind = getFileKind(fileName);
          if (created && kind !== 'image' && kind !== 'binary') {
            onFileClick(created);
          }
        } else {
          await window.api?.fs?.createDir(creating.parentPath, name);
          toast.success(`Created folder ${name}`);
        }
        triggerRefresh();
      } catch (err) {
        console.error('Failed to create:', err);
        toast.error('Create failed', {
          description: err instanceof Error ? err.message : String(err),
        });
      }
      setCreating(null);
    },
    [creating, triggerRefresh, onFileClick]
  );

  const handleRenameSubmit = useCallback(
    async (newName: string) => {
      if (!renaming) return;
      const node = renaming.node;
      if (newName === node.name) {
        setRenaming(null);
        return;
      }
      const parentPath = parentDirOf(node.path);
      const separator = node.path.includes('\\') ? '\\' : '/';
      const newPath = parentPath + separator + newName;
      try {
        await window.api?.fs?.rename(node.path, newPath);
        // Keep open tabs pointing at the new location.
        useEditorStore.getState().remapPaths(node.path, newPath);
        toast.success(`Renamed to ${newName}`);
        triggerRefresh();
      } catch (err) {
        console.error('Failed to rename:', err);
        toast.error('Rename failed', {
          description: err instanceof Error ? err.message : String(err),
        });
      }
      setRenaming(null);
    },
    [renaming, triggerRefresh]
  );

  const cancelEdit = useCallback(() => {
    setRenaming(null);
    setCreating(null);
  }, []);

  // ---- Drag & drop move ----

  const handleDragStartNode = useCallback((path: string) => {
    setDragPath(path);
  }, []);

  const handleDragEndNode = useCallback(() => {
    setDragPath(null);
    setDropDir(null);
  }, []);

  const handleDragOverDir = useCallback((dirPath: string | null) => {
    setDropDir(dirPath);
  }, []);

  const handleDropInto = useCallback(
    async (dirPath: string) => {
      const src = dragPath;
      setDragPath(null);
      setDropDir(null);
      if (!src || !canDropInto(src, dirPath)) return;
      const name = src.split(/[\\/]/).pop() ?? src;
      // Refuse when the target already contains an item with the same name
      // (fs.rename would silently overwrite a file there).
      const targetNode = displayTree ? findNodeByPath(displayTree, dirPath) : null;
      if (targetNode?.children?.some((c) => c.name === name)) {
        toast.error('移动失败', { description: `目标文件夹里已存在同名项：${name}` });
        return;
      }
      const separator = src.includes('\\') ? '\\' : '/';
      const newPath = dirPath + separator + name;
      try {
        await window.api?.fs?.rename(src, newPath);
        // Keep open tabs pointing at the new location.
        useEditorStore.getState().remapPaths(src, newPath);
        toast.success(`已移动 ${name}`, {
          description: `→ ${dirPath}`,
        });
        triggerRefresh();
      } catch (err) {
        console.error('Failed to move:', err);
        toast.error('移动失败', {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [dragPath, displayTree, triggerRefresh]
  );

  // ---- Rendering ----

  if (loading) {
    return (
      <div className="file-tree-font p-3 text-xs text-jb-text-dim">Loading...</div>
    );
  }

  if (!displayTree) {
    return (
      <div className="file-tree-font p-2">
        <p className="text-xs text-jb-text-dim px-1">No files</p>
        <p className="text-2xs text-jb-text-dim px-1 mt-1 opacity-60">
          Open a folder first
        </p>
      </div>
    );
  }

  const isEmpty = !displayTree.children || displayTree.children.length === 0;
  const isRootNode = contextMenu?.node.path === displayTree.path;

  return (
    <div
      className={`file-tree-font p-1 relative min-h-full flex-1 ${
        dropDir === displayTree.path ? 'bg-jb-accent/10' : ''
      }`}
      // Right-clicking the empty area targets the workspace root.
      onContextMenu={(e) => handleContextMenu(e, displayTree)}
      // Dropping on the empty area moves the dragged item to the workspace root.
      onDragOver={(e) => {
        if (!canDropInto(dragPath, displayTree.path)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dropDir !== displayTree.path) setDropDir(displayTree.path);
      }}
      onDragLeave={(e) => {
        if (
          dropDir === displayTree.path &&
          !e.currentTarget.contains(e.relatedTarget as Node)
        ) {
          setDropDir(null);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        handleDropInto(displayTree.path);
      }}
    >
      {isEmpty && !creating && (
        <p className="text-xs text-jb-text-dim px-1 py-1">
          Empty folder — right-click to create a file
        </p>
      )}
      {displayTree.children?.map((child) => (
        <TreeRow
          key={child.path}
          node={child}
          depth={0}
          onFileClick={onFileClick}
          onContextMenu={handleContextMenu}
          renamingPath={renaming?.node.path ?? null}
          creating={creating}
          onRenameSubmit={handleRenameSubmit}
          onCreateSubmit={handleCreateSubmit}
          onEditCancel={cancelEdit}
          activePath={activePath}
          reveal={reveal}
          fold={fold}
          dragPath={dragPath}
          dropDir={dropDir}
          onDragStartNode={handleDragStartNode}
          onDragEndNode={handleDragEndNode}
          onDragOverDir={handleDragOverDir}
          onDropInto={handleDropInto}
        />
      ))}

      {/* Root-level create input (creating directly in the workspace root) */}
      {creating && creating.parentPath === displayTree.path && (
        <div
          className="flex items-center gap-1 py-0.5 px-1"
          style={{ paddingLeft: 4 }}
        >
          {creating.type === 'file' ? (
            <FileIcon size={13} className="text-jb-text-dim flex-shrink-0" />
          ) : (
            <Folder size={13} className="text-jb-accent flex-shrink-0" />
          )}
          <RenameInput
            initialName=""
            onSubmit={handleCreateSubmit}
            onCancel={cancelEdit}
          />
        </div>
      )}

      {/* Context Menu */}
      {contextMenu && (
        <div
          ref={menuRef}
          className="jb-pop fixed z-50 min-w-[160px] bg-jb-bg-dark border border-jb-border rounded-md shadow-lg py-1 text-xs"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <button
            onClick={() => startCreate(contextMenu.node, 'file')}
            className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            <Plus size={12} />
            <span>New File</span>
          </button>
          <button
            onClick={() => startCreate(contextMenu.node, 'folder')}
            className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            <Plus size={12} />
            <span>New Folder</span>
          </button>
          <div className="my-1 border-t border-jb-border" />
          {!contextMenu.node.isDirectory && isRepo && repoPath && (
            <button
              onClick={() => handleShowHistory(contextMenu.node)}
              className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
            >
              <History size={12} />
              <span>Git History</span>
            </button>
          )}
          <button
            onClick={() => handleRevealInExplorer(contextMenu.node)}
            className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            <ExternalLink size={12} />
            <span>Reveal in Explorer</span>
          </button>
          {/* The workspace root itself cannot be renamed or deleted */}
          {!isRootNode && (
            <>
              <div className="my-1 border-t border-jb-border" />
              <button
                onClick={() => handleRename(contextMenu.node)}
                className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
              >
                <Pencil size={12} />
                <span>Rename</span>
              </button>
              <button
                onClick={() => handleDelete(contextMenu.node)}
                className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-red transition-colors"
              >
                <Trash2 size={12} />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Single file Git history modal */}
      {historyFile && repoPath && (
        <FileHistoryModal
          repoPath={repoPath}
          filePath={historyFile}
          onClose={() => setHistoryFile(null)}
        />
      )}
    </div>
  );
}

export default FileTree;

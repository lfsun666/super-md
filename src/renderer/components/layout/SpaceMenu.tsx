import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Boxes,
  ChevronDown,
  Check,
  Clock,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Loader2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import {
  getRecentWorkspaces,
  removeRecentWorkspace,
} from '../../lib/recentWorkspaces';
import { openWorkspacePath, repoNameFromUrl } from '../../lib/workspaceActions';

/**
 * Title-bar Space (workspace) switcher — sits left of the branch dropdown:
 * New Space / Open / Clone Repository, the current Space and the recent list
 * (name + full path, wrapping) are all one click away.
 */
export default function SpaceMenu() {
  const { repoPath, repoName } = useWorkspaceStore();
  const [open, setOpen] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Inline "New Space" flow: parent dir picked, waiting for a name.
  const [newParent, setNewParent] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  // Inline "Clone Repository" flow.
  const [cloning, setCloning] = useState(false);
  const [cloneUrl, setCloneUrl] = useState('');
  const [cloneParent, setCloneParent] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  // Close on outside click (ignored while a clone runs so progress stays visible).
  useEffect(() => {
    if (!open) return;
    const handler = () => {
      if (!busy) setOpen(false);
    };
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [open, busy]);

  // Fresh recents + reset transient sub-flows every time the menu opens.
  useEffect(() => {
    if (open) {
      getRecentWorkspaces().then(setRecents);
      setNewParent(null);
      setNewName('');
      setCloning(false);
      setCloneUrl('');
      setCloneParent(null);
    }
  }, [open]);

  const openSpace = useCallback(async (folderPath: string) => {
    setOpen(false);
    await openWorkspacePath(folderPath);
  }, []);

  const handleOpenDialog = useCallback(async () => {
    const folderPath = await window.api?.dialog?.openFolder();
    if (folderPath) await openSpace(folderPath);
  }, [openSpace]);

  const handleNewSpace = useCallback(async () => {
    const parent = await window.api?.dialog?.openFolder();
    if (!parent) return;
    setNewParent(parent);
    setCloning(false);
    requestAnimationFrame(() => nameRef.current?.focus());
  }, []);

  const handleCreateSpace = useCallback(async () => {
    const name = newName.trim();
    if (!newParent || !name || busy) return;
    if (/[\\/:*?"<>|]/.test(name)) {
      toast.warning('Invalid folder name', { description: name });
      return;
    }
    setBusy(true);
    try {
      const created = await window.api.fs.createDir(newParent, name);
      toast.success(`Created space ${name}`);
      await openSpace(created);
    } catch (err) {
      toast.error('Create space failed', {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }, [newParent, newName, busy, openSpace]);

  const handleClone = useCallback(async () => {
    const url = cloneUrl.trim();
    if (!url || !cloneParent || busy) return;
    const name = repoNameFromUrl(url);
    if (!name) {
      toast.warning('Cannot derive a folder name from that URL');
      return;
    }
    const target = `${cloneParent}\\${name}`;
    setBusy(true);
    try {
      await window.api.git.clone(url, target);
      toast.success(`Cloned ${name}`);
      await openSpace(target);
    } catch (err) {
      toast.error('Clone failed', {
        description: (err instanceof Error ? err.message : String(err)).replace(
          /^Error invoking remote method '[^']+': (Error: )?/,
          ''
        ),
      });
    } finally {
      setBusy(false);
    }
  }, [cloneUrl, cloneParent, busy, openSpace]);

  const handleRemoveRecent = useCallback(async (p: string) => {
    await removeRecentWorkspace(p);
    setRecents(await getRecentWorkspaces());
  }, []);

  const itemCls =
    'flex items-center gap-2 w-full text-left px-3 py-1.5 text-xs text-jb-text hover:bg-jb-bg-light transition-colors';
  const inputCls =
    'flex-1 min-w-0 bg-jb-bg border border-jb-border rounded px-2 py-1 text-xs text-jb-text outline-none focus:border-jb-accent placeholder:text-jb-text-dim';

  const others = recents.filter(
    (p) => !repoPath || p.toLowerCase() !== repoPath.toLowerCase()
  );

  return (
    <div
      className="relative"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        title="Spaces (workspaces)"
        className="flex items-center gap-1 px-2 py-0.5 rounded border border-jb-border text-xs text-jb-text hover:bg-jb-bg transition-colors"
      >
        <Boxes size={11} className="text-jb-accent" />
        <span className="truncate max-w-36">{repoName || 'Open Space'}</span>
        <ChevronDown size={10} className="text-jb-text-dim" />
      </button>

      {open && (
        <div className="jb-pop absolute top-full left-0 mt-1 w-80 bg-jb-bg border border-jb-border rounded-md shadow-2xl z-50 flex flex-col overflow-hidden">
          {/* Actions */}
          <div className="py-1 border-b border-jb-border">
            <button onClick={handleNewSpace} className={itemCls} disabled={busy}>
              <FolderPlus size={12} className="text-jb-text-dim" />
              New Space…
            </button>
            {newParent && (
              <div className="px-3 pb-1.5">
                <div className="text-2xs text-jb-text-dim break-all mb-1">{newParent}</div>
                <div className="flex items-center gap-1">
                  <input
                    ref={nameRef}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Space folder name…"
                    className={inputCls}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleCreateSpace();
                      if (e.key === 'Escape') setNewParent(null);
                    }}
                  />
                  <button
                    onClick={() => void handleCreateSpace()}
                    disabled={!newName.trim() || busy}
                    className="px-2 py-1 rounded bg-jb-accent text-white text-xs hover:bg-jb-accent-hover disabled:opacity-50"
                  >
                    Create
                  </button>
                </div>
              </div>
            )}
            <button onClick={handleOpenDialog} className={itemCls} disabled={busy}>
              <FolderOpen size={12} className="text-jb-text-dim" />
              Open…
            </button>
            <button
              onClick={() => {
                setCloning((v) => !v);
                setNewParent(null);
                requestAnimationFrame(() => urlRef.current?.focus());
              }}
              className={itemCls}
              disabled={busy}
            >
              <GitBranch size={12} className="text-jb-text-dim" />
              Clone Repository…
            </button>
            {cloning && (
              <div className="px-3 pb-1.5 space-y-1">
                <input
                  ref={urlRef}
                  value={cloneUrl}
                  onChange={(e) => setCloneUrl(e.target.value)}
                  placeholder="Repository URL (https:// or git@)…"
                  className={`${inputCls} w-full`}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setCloning(false);
                  }}
                  spellCheck={false}
                />
                <div className="flex items-center gap-1">
                  <button
                    onClick={async () => {
                      const dir = await window.api?.dialog?.openFolder();
                      if (dir) setCloneParent(dir);
                    }}
                    disabled={busy}
                    className="flex-1 min-w-0 text-left px-2 py-1 rounded border border-jb-border text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light break-all"
                    title="Choose the parent folder to clone into"
                  >
                    {cloneParent
                      ? `${cloneParent}\\${repoNameFromUrl(cloneUrl) || '…'}`
                      : 'Choose destination folder…'}
                  </button>
                  <button
                    onClick={() => void handleClone()}
                    disabled={!cloneUrl.trim() || !cloneParent || busy}
                    className="px-2 py-1 rounded bg-jb-accent text-white text-xs hover:bg-jb-accent-hover disabled:opacity-50 flex items-center gap-1 flex-shrink-0"
                  >
                    {busy && <Loader2 size={11} className="animate-spin" />}
                    Clone
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Current space */}
          {repoPath && (
            <div className="py-1 border-b border-jb-border">
              <div className="px-3 py-0.5 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                Open Space
              </div>
              <div className="flex items-start gap-2 px-3 py-1">
                <Check size={12} className="text-jb-accent flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs text-jb-text">{repoName}</div>
                  <div className="text-2xs text-jb-text-dim break-all whitespace-normal">
                    {repoPath}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Recent spaces */}
          <div className="py-1 max-h-72 overflow-y-auto">
            <div className="flex items-center gap-1 px-3 py-0.5 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
              <Clock size={10} />
              Recent Spaces
            </div>
            {others.length === 0 && (
              <div className="px-3 py-1 text-2xs text-jb-text-dim">No recent spaces</div>
            )}
            {others.map((p) => {
              const name = p.split(/[/\\]/).pop() || p;
              return (
                <div
                  key={p}
                  className="group flex items-start gap-2 px-3 py-1 hover:bg-jb-bg-light cursor-pointer"
                  onClick={() => void openSpace(p)}
                  title={p}
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-jb-text">{name}</div>
                    {/* Full path, allowed to wrap so long paths stay readable */}
                    <div className="text-2xs text-jb-text-dim break-all whitespace-normal">
                      {p}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleRemoveRecent(p);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-jb-text-dim hover:text-jb-red flex-shrink-0"
                    title="Remove from list"
                  >
                    <X size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

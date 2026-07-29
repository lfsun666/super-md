import React, { useCallback, useEffect, useState } from 'react';
import {
  Images,
  X,
  RefreshCw,
  Trash2,
  FolderOpen,
  Link2,
  Unlink,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ImageScanEntry } from '../../../shared/types';

interface ImageManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  rootPath: string | null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** file:// URL so the renderer can show a thumbnail of a local image. */
function toFileUrl(absPath: string): string {
  return encodeURI(`file:///${absPath.replace(/\\/g, '/')}`).replace(/#/g, '%23');
}

/**
 * Workspace image manager — lists every image with its reference count so
 * unreferenced files can be reviewed and cleaned up safely.
 */
export function ImageManagerModal({ isOpen, onClose, rootPath }: ImageManagerModalProps) {
  const [entries, setEntries] = useState<ImageScanEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const scan = useCallback(async () => {
    if (!rootPath) return;
    setLoading(true);
    try {
      const result = await window.api.images.scan(rootPath);
      setEntries(result);
    } catch (err) {
      toast.error('Image scan failed', {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, [rootPath]);

  useEffect(() => {
    if (isOpen) void scan();
  }, [isOpen, scan]);

  // Esc closes the dialog
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const unreferenced = entries.filter((e) => e.refCount === 0);
  const referenced = entries.filter((e) => e.refCount > 0);
  const totalSize = entries.reduce((sum, e) => sum + e.sizeBytes, 0);
  const wastedSize = unreferenced.reduce((sum, e) => sum + e.sizeBytes, 0);

  const deleteOne = useCallback(
    async (entry: ImageScanEntry) => {
      const ok = await window.api.dialog.confirm({
        message: `Delete "${entry.relativePath}"?`,
        detail: 'This cannot be undone.',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return;
      try {
        await window.api.fs.delete(entry.path);
        setEntries((prev) => prev.filter((e) => e.path !== entry.path));
        toast.success('Image deleted', { description: entry.relativePath });
      } catch (err) {
        toast.error('Delete failed', {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    },
    []
  );

  const deleteAllUnreferenced = useCallback(async () => {
    if (unreferenced.length === 0) return;
    const ok = await window.api.dialog.confirm({
      message: `Delete all ${unreferenced.length} unreferenced images (${formatSize(wastedSize)})?`,
      detail: 'This cannot be undone.',
      confirmLabel: 'Delete All',
      danger: true,
    });
    if (!ok) return;
    setDeleting(true);
    let deleted = 0;
    let failed = 0;
    for (const entry of unreferenced) {
      try {
        await window.api.fs.delete(entry.path);
        deleted++;
      } catch {
        failed++;
      }
    }
    setEntries((prev) => prev.filter((e) => e.refCount > 0));
    setDeleting(false);
    if (failed > 0) {
      toast.warning(`Deleted ${deleted} images, ${failed} failed`);
    } else {
      toast.success(`Deleted ${deleted} unreferenced images`, {
        description: `${formatSize(wastedSize)} freed`,
      });
    }
    void scan();
  }, [unreferenced, wastedSize, scan]);

  if (!isOpen) return null;

  const renderRow = (entry: ImageScanEntry) => (
    <div
      key={entry.path}
      className="flex items-center gap-3 px-3 py-2 border-b border-jb-border/50 hover:bg-jb-bg transition-colors group"
    >
      <div className="w-12 h-12 flex-shrink-0 rounded border border-jb-border bg-jb-bg overflow-hidden flex items-center justify-center">
        <img
          src={toFileUrl(entry.path)}
          alt=""
          loading="lazy"
          className="max-w-full max-h-full object-contain"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-xs text-jb-text truncate">{entry.relativePath}</div>
        <div className="flex items-center gap-2 text-2xs text-jb-text-dim mt-0.5">
          <span>{formatSize(entry.sizeBytes)}</span>
          {entry.refCount > 0 ? (
            <span className="flex items-center gap-1 text-jb-accent">
              <Link2 size={10} />
              {entry.refCount} reference{entry.refCount > 1 ? 's' : ''}
            </span>
          ) : (
            <span className="flex items-center gap-1 text-yellow-500">
              <Unlink size={10} />
              unreferenced
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={() => window.api.shell.showInFolder(entry.path)}
          title="Reveal in Explorer"
          className="p-1.5 rounded hover:bg-jb-border/50 text-jb-text-dim hover:text-jb-text"
        >
          <FolderOpen size={13} />
        </button>
        {entry.refCount === 0 && (
          <button
            onClick={() => void deleteOne(entry)}
            title="Delete image"
            className="p-1.5 rounded hover:bg-red-500/15 text-jb-text-dim hover:text-red-400"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="flex flex-col bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl overflow-hidden"
        style={{ width: 640, height: '70vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-jb-border">
          <Images size={15} className="text-jb-accent" />
          <span className="text-sm font-medium text-jb-text">Image Manager</span>
          <span className="text-2xs text-jb-text-dim">
            {entries.length} images · {formatSize(totalSize)}
          </span>
          <div className="flex-1" />
          <button
            onClick={() => void scan()}
            disabled={loading}
            title="Rescan workspace"
            className="p-1.5 rounded hover:bg-jb-border/50 text-jb-text-dim hover:text-jb-text disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-jb-border/50 text-jb-text-dim hover:text-jb-text"
          >
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="px-4 py-10 text-center text-xs text-jb-text-dim">
              Scanning workspace images…
            </div>
          ) : entries.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-jb-text-dim">
              No images found in this workspace
            </div>
          ) : (
            <>
              {unreferenced.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 px-3 py-2 sticky top-0 bg-jb-bg-dark border-b border-jb-border">
                    <span className="text-2xs font-semibold uppercase tracking-wide text-yellow-500">
                      Unreferenced ({unreferenced.length} · {formatSize(wastedSize)})
                    </span>
                    <div className="flex-1" />
                    <button
                      onClick={() => void deleteAllUnreferenced()}
                      disabled={deleting}
                      className="flex items-center gap-1 text-2xs px-2 py-1 rounded border border-red-500/40 text-red-400 hover:bg-red-500/15 disabled:opacity-50"
                    >
                      <Trash2 size={11} />
                      {deleting ? 'Deleting…' : 'Delete all'}
                    </button>
                  </div>
                  {unreferenced.map(renderRow)}
                </div>
              )}
              {referenced.length > 0 && (
                <div>
                  <div className="px-3 py-2 sticky top-0 bg-jb-bg-dark border-b border-jb-border">
                    <span className="text-2xs font-semibold uppercase tracking-wide text-jb-text-dim">
                      Referenced ({referenced.length})
                    </span>
                  </div>
                  {referenced.map(renderRow)}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer hint */}
        <div className="px-4 py-2 border-t border-jb-border text-2xs text-jb-text-dim">
          References are counted across all Markdown/text documents in the workspace.
        </div>
      </div>
    </div>
  );
}

export default ImageManagerModal;

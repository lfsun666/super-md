import { app } from 'electron';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import { GitService } from './GitService';
import type {
  ShelfEntry,
  CommitFileChange,
  GitDiff,
  GitFile,
} from '../../shared/types';

interface ShelfFileMeta {
  /** Repo-relative path with forward slashes. */
  path: string;
  status: CommitFileChange['status'];
}

interface ShelfMeta {
  id: string;
  name: string;
  date: string;
  branch: string;
  files: ShelfFileMeta[];
}

/**
 * App-owned shelf ("stash") — JetBrains-style shelved changes.
 *
 * Entries live entirely inside the app's own storage
 * (`userData/shelves/<repo-key>/<id>/`), NOT in `git stash`:
 * - `meta.json` — name, date, branch and the file list
 * - `<n>.old` / `<n>.new` — full before/after snapshots of each file
 *
 * Git is only used to *capture* changes (status + HEAD content) and to
 * *revert* the working tree after shelving. Renaming, listing, applying
 * and dropping never touch git, so entries can be renamed freely and
 * survive any git operation.
 */
export class ShelfService {
  constructor(
    private repoPath: string,
    private git: GitService
  ) {}

  private get root(): string {
    const key = `${path.basename(this.repoPath)}-${crypto
      .createHash('sha1')
      .update(path.resolve(this.repoPath).toLowerCase())
      .digest('hex')
      .slice(0, 8)}`;
    return path.join(app.getPath('userData'), 'shelves', key);
  }

  private entryDir(id: string): string {
    // Ids are generated internally; sanitize anyway before joining.
    return path.join(this.root, id.replace(/[^a-z0-9-]/gi, ''));
  }

  private async readMeta(id: string): Promise<ShelfMeta> {
    const raw = await fs.readFile(path.join(this.entryDir(id), 'meta.json'), 'utf-8');
    return JSON.parse(raw) as ShelfMeta;
  }

  private async writeMeta(meta: ShelfMeta): Promise<void> {
    await fs.writeFile(
      path.join(this.entryDir(meta.id), 'meta.json'),
      JSON.stringify(meta, null, 2),
      'utf-8'
    );
  }

  // ---- Listing ----

  async list(): Promise<ShelfEntry[]> {
    await this.migrateGitStashes();
    let ids: string[] = [];
    try {
      ids = (await fs.readdir(this.root, { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
    } catch {
      return [];
    }
    const entries: ShelfEntry[] = [];
    for (const id of ids) {
      try {
        const meta = await this.readMeta(id);
        entries.push({
          id: meta.id,
          message: meta.name,
          date: meta.date,
          branch: meta.branch,
          fileCount: meta.files.length,
        });
      } catch {
        // Skip broken entries instead of failing the whole list.
      }
    }
    // Newest first; id as a stable tie-breaker.
    entries.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    return entries;
  }

  // ---- Shelving ----

  /** Save the given files (or all changes) into a new shelf, then clean them from the working tree. Returns the new entry's id. */
  async shelve(name?: string, files?: string[]): Promise<string> {
    const targets = await this.collectChanges(files);
    if (targets.length === 0) {
      throw new Error('No changes to shelve');
    }

    const id = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = this.entryDir(id);
    await fs.mkdir(dir, { recursive: true });

    const metaFiles: ShelfFileMeta[] = [];
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      // Old side: content at HEAD (empty for added/untracked files).
      try {
        const old = await this.git.showFile(`HEAD:${t.rel}`);
        await fs.writeFile(path.join(dir, `${i}.old`), old, 'utf-8');
      } catch {
        // Not in HEAD — nothing to store.
      }
      // New side: current worktree bytes (missing for deletions). Buffers
      // keep images and other binary files intact.
      try {
        const buf = await fs.readFile(t.abs);
        await fs.writeFile(path.join(dir, `${i}.new`), buf);
      } catch {
        // File gone from the worktree — a deletion.
      }
      metaFiles.push({ path: t.rel, status: t.status });
    }

    const fallback = `Changes ${new Date()
      .toISOString()
      .slice(0, 16)
      .replace('T', ' ')}`;
    await this.writeMeta({
      id,
      name: name?.trim() || fallback,
      date: new Date().toISOString(),
      branch: await this.git.getCurrentBranch(),
      files: metaFiles,
    });

    // Clean the shelved files out of the working tree (unstage first so
    // checkout restores the HEAD version, not the staged one).
    const paths = targets.map((t) => t.abs);
    try {
      await this.git.unstage(paths);
    } catch {
      // Repo without HEAD — nothing staged to reset.
    }
    await this.git.discard(paths);
    return id;
  }

  /** All current changes vs HEAD, deduped, optionally limited to `files` (absolute paths). */
  private async collectChanges(
    files?: string[]
  ): Promise<Array<{ abs: string; rel: string; status: ShelfFileMeta['status'] }>> {
    const status = await this.git.getStatus();
    const byPath = new Map<string, { abs: string; rel: string; status: ShelfFileMeta['status'] }>();

    const put = (f: GitFile, s: ShelfFileMeta['status']) => {
      byPath.set(path.resolve(f.path), {
        abs: f.path,
        rel: f.relativePath.replace(/\\/g, '/'),
        status: s,
      });
    };
    // Order matters: working-tree state wins over the index state.
    for (const f of status.staged) put(f, f.status === 'renamed' ? 'renamed' : (f.status as ShelfFileMeta['status']));
    for (const f of status.conflicted) put(f, 'modified');
    for (const f of status.unstaged) put(f, f.status as ShelfFileMeta['status']);
    for (const f of status.untracked) put(f, 'added');

    let all = [...byPath.values()];

    // git reports untracked directories as a single "dir/" entry — expand them.
    const expanded: typeof all = [];
    for (const t of all) {
      if (t.rel.endsWith('/')) {
        for (const rel of await this.walkFiles(t.abs)) {
          expanded.push({
            abs: path.join(this.repoPath, rel),
            rel: rel.replace(/\\/g, '/'),
            status: 'added',
          });
        }
      } else {
        expanded.push(t);
      }
    }
    all = expanded;

    if (files && files.length > 0) {
      const wanted = new Set(files.map((p) => path.resolve(p)));
      all = all.filter((t) => wanted.has(path.resolve(t.abs)));
    }
    return all;
  }

  /** Recursively list files under `dir`, as repo-relative paths. */
  private async walkFiles(dir: string): Promise<string[]> {
    const out: string[] = [];
    let items: import('fs').Dirent[] = [];
    try {
      items = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const item of items) {
      const abs = path.join(dir, item.name);
      if (item.isDirectory()) {
        out.push(...(await this.walkFiles(abs)));
      } else {
        out.push(path.relative(this.repoPath, abs));
      }
    }
    return out;
  }

  // ---- Restoring / managing ----

  /** Write the shelved contents back into the working tree (keeps the shelf). */
  async apply(id: string): Promise<void> {
    const meta = await this.readMeta(id);
    const dir = this.entryDir(id);
    for (let i = 0; i < meta.files.length; i++) {
      const f = meta.files[i];
      const abs = path.join(this.repoPath, f.path);
      if (f.status === 'deleted') {
        await fs.rm(abs, { force: true });
        continue;
      }
      try {
        const buf = await fs.readFile(path.join(dir, `${i}.new`));
        await fs.mkdir(path.dirname(abs), { recursive: true });
        await fs.writeFile(abs, buf);
      } catch {
        // No new-side snapshot — nothing to restore for this file.
      }
    }
  }

  /** Apply and then delete the shelf. */
  async pop(id: string): Promise<void> {
    await this.apply(id);
    await this.drop(id);
  }

  async drop(id: string): Promise<void> {
    await fs.rm(this.entryDir(id), { recursive: true, force: true });
  }

  /** Renaming only rewrites meta.json — completely git-free. */
  async rename(id: string, newName: string): Promise<void> {
    const meta = await this.readMeta(id);
    meta.name = newName.trim() || meta.name;
    await this.writeMeta(meta);
  }

  async files(id: string): Promise<CommitFileChange[]> {
    const meta = await this.readMeta(id);
    return meta.files.map((f) => ({ path: f.path, status: f.status }));
  }

  async fileDiff(id: string, relativePath: string): Promise<GitDiff> {
    const meta = await this.readMeta(id);
    const idx = meta.files.findIndex((f) => f.path === relativePath);
    const dir = this.entryDir(id);
    let oldContent = '';
    let newContent = '';
    if (idx !== -1) {
      try {
        oldContent = await fs.readFile(path.join(dir, `${idx}.old`), 'utf-8');
      } catch {
        oldContent = '';
      }
      try {
        newContent = await fs.readFile(path.join(dir, `${idx}.new`), 'utf-8');
      } catch {
        newContent = '';
      }
    }
    return {
      path: path.join(this.repoPath, relativePath),
      oldContent,
      newContent,
      type: 'commit',
    };
  }

  // ---- One-time migration from `git stash` ----

  /**
   * Import existing `git stash` entries into the shelf once, so nothing the
   * user stashed with the old implementation disappears. The original git
   * stashes are left untouched as a backup.
   */
  private async migrateGitStashes(): Promise<void> {
    const marker = path.join(this.root, '.git-stash-migrated');
    try {
      await fs.access(marker);
      return; // already migrated
    } catch {
      // fall through
    }
    await fs.mkdir(this.root, { recursive: true });
    try {
      const stashes = await this.git.stashList();
      for (const stash of stashes) {
        const files = await this.git.stashFiles(stash.index);
        if (files.length === 0) continue;
        const id = `mig${stash.index}-${crypto.randomBytes(3).toString('hex')}`;
        const dir = this.entryDir(id);
        await fs.mkdir(dir, { recursive: true });
        const metaFiles: ShelfFileMeta[] = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          try {
            const diff = await this.git.stashFileDiff(stash.index, f.path);
            if (diff.oldContent) {
              await fs.writeFile(path.join(dir, `${i}.old`), diff.oldContent, 'utf-8');
            }
            if (diff.newContent) {
              await fs.writeFile(path.join(dir, `${i}.new`), diff.newContent, 'utf-8');
            }
          } catch {
            // Keep the file entry even if its content couldn't be read.
          }
          metaFiles.push({ path: f.path, status: f.status });
        }
        await this.writeMeta({
          id,
          name: stash.message || `Imported stash@{${stash.index}}`,
          date: stash.date || new Date().toISOString(),
          branch: stash.branch,
          files: metaFiles,
        });
      }
    } catch {
      // No git stashes (or not a repo) — nothing to import.
    }
    await fs.writeFile(marker, new Date().toISOString(), 'utf-8');
  }
}

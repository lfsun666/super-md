import { app } from 'electron';
import fs from 'fs';
import path from 'path';

/**
 * Lightweight JSON persistence for settings and app state.
 *
 * Layout:
 * - `userData/storage-location.json` — tiny pointer file: { dataDir: string | null }.
 *   Always lives in the default userData folder so we can find the real store.
 * - `<dataDir ?? userData>/settings.json` — the actual key-value store
 *   (theme, font sizes, lastWorkspace, viewMode, ...).
 */
export class StorageService {
  private cache: Record<string, unknown> | null = null;
  private dataDir: string | null = null;

  private get pointerFile(): string {
    return path.join(app.getPath('userData'), 'storage-location.json');
  }

  get defaultDir(): string {
    return app.getPath('userData');
  }

  get settingsFile(): string {
    return path.join(this.dataDir ?? this.defaultDir, 'settings.json');
  }

  constructor() {
    this.loadPointer();
  }

  private loadPointer(): void {
    try {
      const raw = fs.readFileSync(this.pointerFile, 'utf-8');
      const parsed = JSON.parse(raw) as { dataDir?: string | null };
      if (parsed.dataDir && fs.existsSync(parsed.dataDir)) {
        this.dataDir = parsed.dataDir;
      }
    } catch {
      this.dataDir = null;
    }
  }

  private savePointer(): void {
    try {
      fs.mkdirSync(path.dirname(this.pointerFile), { recursive: true });
      fs.writeFileSync(
        this.pointerFile,
        JSON.stringify({ dataDir: this.dataDir }, null, 2),
        'utf-8'
      );
    } catch (err) {
      console.error('[StorageService] Failed to save pointer file:', err);
    }
  }

  private load(): Record<string, unknown> {
    if (this.cache) return this.cache;
    try {
      const raw = fs.readFileSync(this.settingsFile, 'utf-8');
      this.cache = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      this.cache = {};
    }
    return this.cache;
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.settingsFile), { recursive: true });
      fs.writeFileSync(
        this.settingsFile,
        JSON.stringify(this.cache ?? {}, null, 2),
        'utf-8'
      );
    } catch (err) {
      console.error('[StorageService] Failed to save settings:', err);
    }
  }

  get(key: string): unknown {
    return this.load()[key];
  }

  set(key: string, value: unknown): void {
    const data = this.load();
    if (value === undefined) {
      delete data[key];
    } else {
      data[key] = value;
    }
    this.save();
  }

  getStorageInfo(): { settingsFile: string; dataDir: string | null; defaultDir: string } {
    return {
      settingsFile: this.settingsFile,
      dataDir: this.dataDir,
      defaultDir: this.defaultDir,
    };
  }

  /** Move the store to a new directory (null = back to default userData). */
  setDataDir(dir: string | null): { settingsFile: string; dataDir: string | null; defaultDir: string } {
    const data = { ...this.load() };
    this.dataDir = dir && dir !== this.defaultDir ? dir : null;
    this.savePointer();
    this.cache = data;
    this.save(); // write current settings to the new location
    return this.getStorageInfo();
  }
}

export const storageService = new StorageService();

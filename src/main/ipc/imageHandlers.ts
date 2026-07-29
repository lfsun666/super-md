import { ipcMain } from 'electron';
import { IMAGES_SCAN } from '../../shared/ipcChannels';
import type { ImageScanEntry } from '../../shared/types';

const IMG_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif'];
const DOC_EXTS = ['md', 'markdown', 'mdx', 'mdown', 'markdn', 'txt'];
const IGNORE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/out/**',
  '**/.vite/**',
  '**/dist/**',
];
const MAX_FILES = 5000;

/** True for refs that are not local files (remote URLs, data URIs…). */
function isRemoteRef(src: string): boolean {
  return /^(https?:|data:|file:|\/\/)/i.test(src);
}

export function registerImageHandlers(): void {
  // Scan the workspace: every image file + how often documents reference it.
  ipcMain.handle(
    IMAGES_SCAN,
    async (_event, rootPath: string): Promise<ImageScanEntry[]> => {
      const fg = (await import('fast-glob')).default;
      const path = await import('path');
      const { readFile, stat } = await import('fs/promises');

      const globOpts = {
        cwd: rootPath,
        ignore: IGNORE,
        absolute: true,
        caseSensitiveMatch: false,
        suppressErrors: true,
        dot: false,
        onlyFiles: true,
      };
      const imageFiles = (
        await fg(`**/*.{${IMG_EXTS.join(',')}}`, globOpts)
      ).slice(0, MAX_FILES);
      const docFiles = (
        await fg(`**/*.{${DOC_EXTS.join(',')}}`, globOpts)
      ).slice(0, MAX_FILES);

      // Count references per normalized absolute image path.
      const refCount = new Map<string, number>();
      const addRef = (docDir: string, ref: string) => {
        if (isRemoteRef(ref)) return;
        let cleaned = ref.replace(/[?#].*$/, '');
        try {
          cleaned = decodeURIComponent(cleaned);
        } catch {
          // Keep the raw ref if it isn't valid URI encoding.
        }
        const abs = path.isAbsolute(cleaned)
          ? path.normalize(cleaned)
          : path.resolve(docDir, cleaned);
        const key = abs.toLowerCase();
        refCount.set(key, (refCount.get(key) ?? 0) + 1);
      };

      for (const doc of docFiles) {
        const content = await readFile(doc, 'utf-8').catch(() => '');
        if (!content) continue;
        const dir = path.dirname(doc);
        // Markdown syntax: ![alt](src "title")
        const mdRe = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
        let m: RegExpExecArray | null;
        while ((m = mdRe.exec(content))) addRef(dir, m[1]);
        // Raw HTML: <img src="...">
        const htmlRe = /<img\b[^>]*?\ssrc=["']([^"']+)["']/gi;
        while ((m = htmlRe.exec(content))) addRef(dir, m[1]);
      }

      const entries: ImageScanEntry[] = [];
      for (const file of imageFiles) {
        const normalized = path.normalize(file);
        const s = await stat(normalized).catch(() => null);
        entries.push({
          path: normalized,
          relativePath: path.relative(rootPath, normalized).replace(/\\/g, '/'),
          sizeBytes: s?.size ?? 0,
          refCount: refCount.get(normalized.toLowerCase()) ?? 0,
        });
      }
      // Unreferenced first (cleanup candidates), then by path for stability.
      entries.sort(
        (a, b) =>
          (a.refCount === 0 ? 0 : 1) - (b.refCount === 0 ? 0 : 1) ||
          a.relativePath.localeCompare(b.relativePath)
      );
      return entries;
    }
  );
}

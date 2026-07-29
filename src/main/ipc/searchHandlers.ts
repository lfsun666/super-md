import { ipcMain } from 'electron';
import { SEARCH_IN_FILES } from '../../shared/ipcChannels';
import type { SearchMatch } from '../../shared/types';

// Same extension set the editor can open — keeps results clickable.
const TEXT_EXTS = ['md', 'markdown', 'mdx', 'mdown', 'markdn', 'txt'];

const MAX_FILES = 5000;
const MAX_MATCHES = 1000;

export function registerSearchHandlers(): void {
  ipcMain.handle(
    SEARCH_IN_FILES,
    async (
      _event,
      rootPath: string,
      term: string,
      options: { caseSensitive?: boolean } = {}
    ): Promise<SearchMatch[]> => {
      if (!term) return [];
      const fg = (await import('fast-glob')).default;
      const path = await import('path');
      const { readFile } = await import('fs/promises');

      const files = await fg(
        TEXT_EXTS.map((ext) => `**/*.${ext}`),
        {
          cwd: rootPath,
          absolute: true,
          onlyFiles: true,
          suppressErrors: true,
          followSymbolicLinks: false,
          caseSensitiveMatch: false,
          ignore: ['**/node_modules/**', '**/.git/**', '**/out/**', '**/.vite/**', '**/dist/**'],
        }
      );

      const needle = options.caseSensitive ? term : term.toLowerCase();
      const results: SearchMatch[] = [];

      for (const file of files.slice(0, MAX_FILES)) {
        let content: string;
        try {
          content = await readFile(file, 'utf-8');
        } catch {
          continue;
        }
        if (content.includes('\u0000')) continue; // skip binary-looking files

        const lines = content.split(/\r?\n/);
        for (let ln = 0; ln < lines.length; ln++) {
          const hay = options.caseSensitive ? lines[ln] : lines[ln].toLowerCase();
          let idx = hay.indexOf(needle);
          while (idx !== -1) {
            results.push({
              filePath: path.normalize(file),
              relativePath: path.relative(rootPath, file),
              line: ln + 1,
              column: idx + 1,
              preview: lines[ln].trim().slice(0, 240),
            });
            if (results.length >= MAX_MATCHES) return results;
            idx = hay.indexOf(needle, idx + needle.length);
          }
        }
      }
      return results;
    }
  );
}

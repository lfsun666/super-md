/**
 * File kind detection — decides which viewer/editor a file opens in.
 * Files WITHOUT an extension are treated as Markdown (user rule).
 */

export type FileKind = 'markdown' | 'html' | 'json' | 'csv' | 'excel' | 'image' | 'code' | 'binary';

const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdx', 'mdown', 'markdn', 'txt']);
const HTML_EXTS = new Set(['html', 'htm', 'xhtml']);
const JSON_EXTS = new Set(['json', 'jsonc', 'json5', 'geojson', 'webmanifest']);
const CSV_EXTS = new Set(['csv', 'tsv']);
// Spreadsheets open in the in-app Excel viewer (SheetJS); xlsm is view-only.
const EXCEL_EXTS = new Set(['xlsx', 'xls', 'xlsm', 'ods']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif']);

// Known non-text formats we can't render — handed to the OS instead.
const BINARY_EXTS = new Set([
  'exe', 'dll', 'so', 'dylib', 'node', 'wasm', 'class', 'jar', 'war',
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'dmg', 'msi',
  'pdf', 'doc', 'docx', 'ppt', 'pptx',
  'mp3', 'mp4', 'wav', 'avi', 'mkv', 'mov', 'flac', 'ogg', 'webm',
  'ttf', 'otf', 'woff', 'woff2', 'eot',
  'bin', 'dat', 'db', 'sqlite', 'sqlite3', 'pak', 'asar',
]);

/** Extension (lowercase, no dot) of a path/file name; '' when absent. */
export function extOf(nameOrPath: string): string {
  const name = nameOrPath.split(/[/\\]/).pop() || nameOrPath;
  const dot = name.lastIndexOf('.');
  // ".gitignore"-style dotfiles count as having the extension after the dot.
  if (dot <= 0) return '';
  return name.substring(dot + 1).toLowerCase();
}

export function getFileKind(nameOrPath: string): FileKind {
  const ext = extOf(nameOrPath);
  if (!ext) return 'markdown'; // no extension → treat as .md
  if (MARKDOWN_EXTS.has(ext)) return 'markdown';
  if (HTML_EXTS.has(ext)) return 'html';
  if (JSON_EXTS.has(ext)) return 'json';
  if (CSV_EXTS.has(ext)) return 'csv';
  if (EXCEL_EXTS.has(ext)) return 'excel';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (BINARY_EXTS.has(ext)) return 'binary';
  // Anything else (js/ts/css/xml/yaml/py/java/logs/…) opens as plain text code.
  return 'code';
}

/** MIME type for the image viewer. */
export function imageMime(nameOrPath: string): string {
  const ext = extOf(nameOrPath);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'svg':
      return 'image/svg+xml';
    case 'ico':
      return 'image/x-icon';
    default:
      return `image/${ext || 'png'}`;
  }
}

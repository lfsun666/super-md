/**
 * File kind detection — decides which viewer/editor a file opens in.
 * Files WITHOUT an extension are treated as Markdown (user rule).
 */

export type FileKind =
  | 'markdown' | 'html' | 'json' | 'csv' | 'excel' | 'word' | 'pdf'
  | 'drawio' | 'audio' | 'video' | 'archive' | 'image' | 'code' | 'binary';

const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdx', 'mdown', 'markdn', 'txt']);
const HTML_EXTS = new Set(['html', 'htm', 'xhtml']);
const JSON_EXTS = new Set(['json', 'jsonc', 'json5', 'geojson', 'webmanifest']);
const CSV_EXTS = new Set(['csv', 'tsv']);
// Spreadsheets open in the in-app Excel viewer (SheetJS); xlsm is view-only.
const EXCEL_EXTS = new Set(['xlsx', 'xls', 'xlsm', 'ods']);
// Word documents open in the in-app Word viewer (read-only preview via mammoth);
// legacy .doc has no reliable JS parser and falls back to an "open externally" prompt.
const WORD_EXTS = new Set(['docx', 'doc']);
// PDFs render in-app via Chromium's built-in viewer (file:// URL in an iframe;
// blob: URLs do NOT trigger the PDF plugin in subframes).
const PDF_EXTS = new Set(['pdf']);
// draw.io diagrams are plain XML — edited in the embedded diagrams.net editor
// (online) with an XML source fallback.
const DRAWIO_EXTS = new Set(['drawio', 'dio']);
// Media plays with Chromium's <audio>/<video> element (codecs Chromium ships).
const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv']);
// Zip archives get a read-only content listing (jszip).
const ARCHIVE_EXTS = new Set(['zip']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif']);

// Known non-text formats we can't render — handed to the OS instead.
const BINARY_EXTS = new Set([
  'exe', 'dll', 'so', 'dylib', 'node', 'wasm', 'class', 'jar', 'war',
  'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'dmg', 'msi',
  'ppt', 'pptx',
  'avi', 'mkv',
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
  if (WORD_EXTS.has(ext)) return 'word';
  if (PDF_EXTS.has(ext)) return 'pdf';
  if (DRAWIO_EXTS.has(ext)) return 'drawio';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (ARCHIVE_EXTS.has(ext)) return 'archive';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (BINARY_EXTS.has(ext)) return 'binary';
  // Anything else (js/ts/css/xml/yaml/py/java/logs/…) opens as plain text code.
  return 'code';
}

/**
 * Kinds whose tab.content stays '' — the viewer loads (and saves) its own
 * bytes via readFileBase64/writeFileBase64, so the text save/reload pipeline
 * must never touch these tabs.
 */
export function isByteBackedKind(kind: FileKind): boolean {
  return (
    kind === 'image' || kind === 'excel' || kind === 'word' ||
    kind === 'pdf' || kind === 'audio' || kind === 'video' || kind === 'archive'
  );
}

/**
 * file:/// URL for framing local content (PDF iframe, media src).
 * encodeURI keeps slashes but misses # and ?, which are legal in file names.
 */
export function toFileUrl(p: string): string {
  return (
    'file:///' +
    encodeURI(p.replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F')
  );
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

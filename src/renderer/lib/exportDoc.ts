import { marked } from 'marked';
import { toast } from 'sonner';
import type { OpenFile } from '../../shared/types';

/** Directory part of an absolute path (no trailing separator). */
function dirOf(filePath: string): string {
  return filePath.replace(/[\\/][^\\/]*$/, '');
}

/** Strip the extension from a file name. */
function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

// ---- Local image handling (bundle / inline referenced images on export) ----

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
};

/** True for refs that are not local files (remote URLs, data URIs…). */
function isRemoteRef(src: string): boolean {
  return /^(https?:|data:|file:|\/\/)/i.test(src);
}

/** Resolve a relative ref (image/link) against the document directory (Windows path). */
export function resolveRelative(baseDir: string, ref: string): string {
  let cleaned = ref.replace(/[?#].*$/, '');
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // Keep the raw ref if it isn't valid URI encoding.
  }
  // Already absolute (C:\... or \\server\...)
  if (/^[a-zA-Z]:[\\/]/.test(cleaned) || cleaned.startsWith('\\\\')) {
    return cleaned.replace(/\//g, '\\');
  }
  const parts = baseDir.replace(/\//g, '\\').replace(/\\+$/, '').split('\\');
  for (const seg of cleaned.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('\\');
}

/** Collect unique local image refs (exactly as written) from a markdown doc. */
export function collectLocalImageRefs(markdown: string): string[] {
  const refs = new Set<string>();
  // Markdown syntax: ![alt](src "title")
  const mdRe = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdRe.exec(markdown))) {
    if (!isRemoteRef(m[1])) refs.add(m[1]);
  }
  // Raw HTML: <img src="...">
  const htmlRe = /<img\b[^>]*?\ssrc=["']([^"']+)["']/gi;
  while ((m = htmlRe.exec(markdown))) {
    if (!isRemoteRef(m[1])) refs.add(m[1]);
  }
  return [...refs];
}

/**
 * Replace every local <img src> in rendered HTML with a base64 data URI so
 * the exported file is fully self-contained (no broken images when moved).
 */
async function inlineLocalImages(
  html: string,
  baseDir: string
): Promise<{ html: string; inlined: number; missing: number }> {
  const re = /<img\b[^>]*?\ssrc="([^"]+)"/gi;
  const srcs = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (!isRemoteRef(m[1])) srcs.add(m[1]);
  }
  let out = html;
  let inlined = 0;
  let missing = 0;
  for (const src of srcs) {
    const abs = resolveRelative(baseDir, src);
    const ext = abs.split('.').pop()?.toLowerCase() || '';
    const mime = IMAGE_MIME[ext];
    if (!mime) {
      missing++;
      continue;
    }
    try {
      const b64 = await window.api.fs.readFileBase64(abs);
      out = out.split(`src="${src}"`).join(`src="data:${mime};base64,${b64}"`);
      inlined++;
    } catch {
      missing++;
    }
  }
  return { html: out, inlined, missing };
}

function warnMissingImages(missing: number): void {
  if (missing > 0) {
    toast.warning(`${missing} referenced image${missing > 1 ? 's' : ''} could not be embedded`, {
      description: 'Check that the image files still exist next to the document.',
    });
  }
}

const EXPORT_CSS = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    max-width: 860px; margin: 0 auto; padding: 32px 40px;
    font-family: -apple-system, "Segoe UI", "Microsoft YaHei", Roboto, sans-serif;
    font-size: 15px; line-height: 1.7; color: #24292f; background: #ffffff;
    word-wrap: break-word;
  }
  h1, h2, h3, h4, h5, h6 { margin: 1.4em 0 0.6em; line-height: 1.3; font-weight: 600; }
  h1 { font-size: 1.9em; border-bottom: 1px solid #d8dee4; padding-bottom: 0.3em; }
  h2 { font-size: 1.5em; border-bottom: 1px solid #d8dee4; padding-bottom: 0.3em; }
  h3 { font-size: 1.25em; }
  a { color: #0969da; text-decoration: none; }
  a:hover { text-decoration: underline; }
  img { max-width: 100%; }
  code {
    font-family: "JetBrains Mono", Consolas, "Courier New", monospace;
    font-size: 0.88em; background: #f0f2f4; border-radius: 4px; padding: 0.15em 0.4em;
  }
  pre {
    background: #f6f8fa; border-radius: 6px; padding: 14px 16px; overflow-x: auto;
    line-height: 1.5;
  }
  pre code { background: none; padding: 0; font-size: 0.85em; }
  blockquote {
    margin: 0; padding: 0 1em; color: #57606a; border-left: 4px solid #d8dee4;
  }
  table { border-collapse: collapse; margin: 1em 0; display: block; overflow-x: auto; }
  th, td { border: 1px solid #d8dee4; padding: 6px 13px; }
  th { background: #f6f8fa; font-weight: 600; }
  hr { border: none; border-top: 1px solid #d8dee4; margin: 2em 0; }
  ul, ol { padding-left: 2em; }
  li + li { margin-top: 0.25em; }
  input[type="checkbox"] { margin-right: 0.4em; }
  .mermaid-diagram { text-align: center; margin: 1.2em 0; }
  .mermaid-diagram svg, .mermaid-diagram img { max-width: 100%; }
  /* highlight.js — GitHub-light inspired palette */
  .hljs-comment, .hljs-quote { color: #6e7781; font-style: italic; }
  .hljs-keyword, .hljs-selector-tag, .hljs-type { color: #cf222e; }
  .hljs-string, .hljs-regexp, .hljs-addition { color: #0a3069; }
  .hljs-number, .hljs-literal, .hljs-symbol, .hljs-bullet { color: #0550ae; }
  .hljs-title, .hljs-title.function_, .hljs-section { color: #8250df; }
  .hljs-title.class_, .hljs-built_in { color: #953800; }
  .hljs-attr, .hljs-attribute, .hljs-variable, .hljs-template-variable, .hljs-params { color: #116329; }
  .hljs-tag, .hljs-name, .hljs-selector-id, .hljs-selector-class { color: #116329; }
  .hljs-meta, .hljs-deletion { color: #82071e; }
  .hljs-emphasis { font-style: italic; }
  .hljs-strong { font-weight: 600; }
`;

// ---- Diagram & syntax-highlight post-processing for exported HTML ----

/** Render every ```mermaid block inside `container` into an inline SVG. */
async function renderMermaidBlocks(container: HTMLElement): Promise<void> {
  const blocks = Array.from(container.querySelectorAll('pre > code.language-mermaid'));
  if (blocks.length === 0) return;
  const { default: mermaid } = await import('mermaid');
  // Light theme to match the light export stylesheet. htmlLabels off so the
  // SVG stays canvas-safe (foreignObject taints canvas when rasterizing).
  mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    securityLevel: 'loose',
    flowchart: { htmlLabels: false },
  });
  for (const code of blocks) {
    const pre = code.parentElement as HTMLElement;
    const holder = document.createElement('div');
    holder.className = 'mermaid-diagram';
    try {
      const id = `xmmd-${Math.random().toString(36).slice(2, 10)}`;
      const { svg } = await mermaid.render(id, code.textContent || '');
      holder.innerHTML = svg;
      pre.replaceWith(holder);
    } catch {
      // Leave the source block in place if the diagram fails to render.
    }
  }
}

/** Rasterize an inline SVG element to a PNG data URI (for Word export). */
function svgToPngDataUri(svgEl: SVGSVGElement): Promise<string> {
  return new Promise((resolve, reject) => {
    const vb = svgEl.viewBox?.baseVal;
    const w = Math.ceil(vb?.width || svgEl.clientWidth || 800);
    const h = Math.ceil(vb?.height || svgEl.clientHeight || 600);
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const scale = 2; // 2x for crisp print quality
      const canvas = document.createElement('canvas');
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('canvas 2d unavailable'));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('svg rasterize failed'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  });
}

/** Replace rendered mermaid SVGs with <img> PNGs (Word can't show inline SVG). */
async function rasterizeMermaidSvgs(container: HTMLElement): Promise<void> {
  for (const holder of Array.from(container.querySelectorAll('.mermaid-diagram'))) {
    const svgEl = holder.querySelector('svg');
    if (!svgEl) continue;
    try {
      const dataUri = await svgToPngDataUri(svgEl as SVGSVGElement);
      const img = document.createElement('img');
      img.src = dataUri;
      holder.replaceChildren(img);
    } catch {
      // Keep the SVG — better than dropping the diagram entirely.
    }
  }
}

/** Apply highlight.js colors to every fenced code block in `container`. */
async function highlightCodeBlocks(container: HTMLElement): Promise<void> {
  const blocks = Array.from(container.querySelectorAll('pre > code[class*="language-"]'));
  if (blocks.length === 0) return;
  const { default: hljs } = await import('highlight.js/lib/common');
  for (const code of blocks) {
    const lang = /language-([\w-]+)/.exec(code.className)?.[1] || '';
    if (lang === 'mermaid') continue;
    try {
      const result = hljs.getLanguage(lang)
        ? hljs.highlight(code.textContent || '', { language: lang, ignoreIllegals: true })
        : hljs.highlightAuto(code.textContent || '');
      code.innerHTML = result.value;
      code.classList.add('hljs');
    } catch {
      // Plain block is fine.
    }
  }
}

/**
 * Render a markdown document into a standalone HTML page.
 * Mermaid diagrams become inline SVG (or PNG for Word), code blocks get
 * syntax colors, and a <base> tag keeps relative images working.
 */
export async function markdownToHtml(
  markdown: string,
  title: string,
  baseDir?: string,
  opts: { mermaidAsPng?: boolean } = {}
): Promise<string> {
  const rawBody = marked.parse(markdown, { async: false, gfm: true, breaks: false }) as string;
  const holder = document.createElement('div');
  holder.innerHTML = rawBody;
  await renderMermaidBlocks(holder);
  if (opts.mermaidAsPng) await rasterizeMermaidSvgs(holder);
  await highlightCodeBlocks(holder);
  const body = holder.innerHTML;
  const baseHref = baseDir
    ? `<base href="${encodeURI(`file:///${baseDir.replace(/\\/g, '/')}/`).replace(/#/g, '%23')}">`
    : '';
  return [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8">',
    baseHref,
    `<title>${title.replace(/</g, '&lt;')}</title>`,
    `<style>${EXPORT_CSS}</style>`,
    '</head>',
    `<body>${body}</body>`,
    '</html>',
  ].join('\n');
}

/** Export a tab's markdown as a standalone .html file (asks for a location). */
export async function exportTabAsHtml(tab: OpenFile): Promise<void> {
  try {
    const outPath = await window.api?.dialog?.saveFile({
      defaultPath: `${baseName(tab.name)}.html`,
      filters: [{ name: 'HTML', extensions: ['html'] }],
    });
    if (!outPath) return;
    const raw = await markdownToHtml(tab.content, baseName(tab.name), dirOf(tab.path));
    // Embed referenced images so the file survives being moved or shared.
    const { html, inlined, missing } = await inlineLocalImages(raw, dirOf(tab.path));
    await window.api.fs.writeFile(outPath, html);
    toast.success('Exported HTML', {
      description: inlined > 0 ? `${outPath} (${inlined} images embedded)` : outPath,
    });
    warnMissingImages(missing);
  } catch (err) {
    toast.error('Failed to export HTML', {
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Export a tab's markdown as a .pdf via the main-process print pipeline. */
export async function exportTabAsPdf(tab: OpenFile): Promise<void> {
  try {
    const outPath = await window.api?.dialog?.saveFile({
      defaultPath: `${baseName(tab.name)}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (!outPath) return;
    const raw = await markdownToHtml(tab.content, baseName(tab.name), dirOf(tab.path));
    // Embed images so the print window renders them regardless of location.
    const { html, missing } = await inlineLocalImages(raw, dirOf(tab.path));
    toast.info('Generating PDF…');
    await window.api.export.pdf(html, outPath);
    toast.success('Exported PDF', { description: outPath });
    warnMissingImages(missing);
  } catch (err) {
    toast.error('Failed to export PDF', {
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Export a tab as a Markdown copy, bundling every referenced local image
 * alongside it (same relative layout) so no image is lost.
 */
export async function exportTabAsMarkdown(tab: OpenFile): Promise<void> {
  try {
    const outPath = await window.api?.dialog?.saveFile({
      defaultPath: tab.name,
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    });
    if (!outPath) return;
    await window.api.fs.writeFile(outPath, tab.content);

    const srcDir = dirOf(tab.path);
    const destDir = dirOf(outPath);
    let copied = 0;
    let missing = 0;
    if (srcDir.toLowerCase() !== destDir.toLowerCase()) {
      for (const ref of collectLocalImageRefs(tab.content)) {
        const src = resolveRelative(srcDir, ref);
        const dest = resolveRelative(destDir, ref);
        if (src.toLowerCase() === dest.toLowerCase()) continue;
        try {
          await window.api.fs.copyFile(src, dest);
          copied++;
        } catch {
          missing++;
        }
      }
    }
    toast.success('Exported Markdown', {
      description: copied > 0 ? `${outPath} (+${copied} images copied)` : outPath,
    });
    if (missing > 0) {
      toast.warning(`${missing} referenced image${missing > 1 ? 's' : ''} could not be copied`, {
        description: 'Check that the image files still exist next to the document.',
      });
    }
  } catch (err) {
    toast.error('Failed to export Markdown', {
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Export a tab as a Word-compatible .doc file (HTML with Word namespaces —
 * opens directly in Microsoft Word / WPS). Images are embedded as base64.
 */
export async function exportTabAsWord(tab: OpenFile): Promise<void> {
  try {
    const outPath = await window.api?.dialog?.saveFile({
      defaultPath: `${baseName(tab.name)}.doc`,
      filters: [{ name: 'Word Document', extensions: ['doc'] }],
    });
    if (!outPath) return;
    // No <base> tag — Word can't use it; every image must be embedded.
    // Word can't render inline SVG, so mermaid diagrams become PNGs.
    const raw = await markdownToHtml(tab.content, baseName(tab.name), undefined, {
      mermaidAsPng: true,
    });
    const { html, inlined, missing } = await inlineLocalImages(raw, dirOf(tab.path));
    const doc = html
      .replace(
        '<html>',
        '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">'
      )
      .replace(
        '<head>',
        '<head>\n<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->'
      );
    await window.api.fs.writeFile(outPath, doc);
    toast.success('Exported Word document', {
      description: inlined > 0 ? `${outPath} (${inlined} images embedded)` : outPath,
    });
    warnMissingImages(missing);
  } catch (err) {
    toast.error('Failed to export Word document', {
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Strip markdown/HTML markup and export the tab as a plain .txt file. */
export async function exportTabAsText(tab: OpenFile): Promise<void> {
  try {
    const outPath = await window.api?.dialog?.saveFile({
      defaultPath: `${baseName(tab.name)}.txt`,
      filters: [{ name: 'Plain Text', extensions: ['txt'] }],
    });
    if (!outPath) return;
    // Render to HTML, then let the DOM give us clean text content.
    const body = marked.parse(tab.content, { async: false, gfm: true }) as string;
    const holder = document.createElement('div');
    holder.innerHTML = body;
    const text = (holder.textContent ?? '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    await window.api.fs.writeFile(outPath, text + '\n');
    toast.success('Exported plain text', { description: outPath });
  } catch (err) {
    toast.error('Failed to export text', {
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Copy the rendered document to the clipboard as rich HTML (with a plain
 * text fallback) — paste straight into Word, email or chat apps.
 */
export async function copyTabAsHtml(tab: OpenFile): Promise<void> {
  try {
    const raw = await markdownToHtml(tab.content, baseName(tab.name), dirOf(tab.path));
    const { html } = await inlineLocalImages(raw, dirOf(tab.path));
    const blob = new Blob([html], { type: 'text/html' });
    const textBlob = new Blob([tab.content], { type: 'text/plain' });
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/html': blob, 'text/plain': textBlob }),
    ]);
    toast.success('Copied as HTML', {
      description: 'Paste into Word, email or any rich text editor.',
    });
  } catch (err) {
    toast.error('Failed to copy as HTML', {
      description: err instanceof Error ? err.message : String(err),
    });
  }
}

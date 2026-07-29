import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Braces,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  Eye,
  File as FileEntryIcon,
  FileWarning,
  Film,
  Folder,
  Image as ImageIcon,
  Minimize2,
  Music,
  RefreshCw,
  Shapes,
  Table as TableIcon,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import type { OpenFile } from '../../../shared/types';
import { useEditorStore } from '../../stores/editorStore';
import { extOf, getFileKind, imageMime, toFileUrl } from '../../lib/fileKind';
import ExcelView from './ExcelViewer';

/**
 * Multi-format file viewer for non-Markdown tabs:
 *  - HTML → rendered page preview (iframe) + editable source
 *  - JSON → collapsible tree + one-click format / minify + editable source
 *  - CSV/TSV → table preview + editable source
 *  - Excel (xlsx/xls/ods) → editable spreadsheet grid (see ExcelViewer)
 *  - Word (docx) → read-only rendered preview (mammoth); .doc → open externally
 *  - PDF → Chromium's built-in PDF viewer (file:// iframe)
 *  - draw.io → embedded diagrams.net editor (online) + XML source fallback
 *  - Audio / Video → Chromium <audio>/<video> player
 *  - Zip → read-only content listing (jszip)
 *  - Images → zoomable viewer
 *  - Everything else (text) → plain code editor
 * Edits go through editorStore (updateContent + markDirty) so the normal
 * Ctrl+S / auto-save pipeline persists them.
 */

// ---------- Shared bits ----------

function useTabEditor(tab: OpenFile) {
  const updateContent = useEditorStore((s) => s.updateContent);
  const markDirty = useEditorStore((s) => s.markDirty);
  return useCallback(
    (content: string) => {
      updateContent(tab.path, content);
      markDirty(tab.path, true);
    },
    [tab.path, updateContent, markDirty]
  );
}

function ModeButton({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs transition-colors ${
        active
          ? 'bg-jb-accent/20 text-jb-accent'
          : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
      }`}
    >
      {children}
    </button>
  );
}

function Toolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1 px-2 h-7 border-b border-jb-border bg-jb-bg-dark flex-shrink-0 select-none">
      {children}
    </div>
  );
}

function SourceEditor({ tab }: { tab: OpenFile }) {
  const applyEdit = useTabEditor(tab);
  return (
    <textarea
      key={`viewer-src-${tab.path}`}
      className="w-full h-full resize-none border-0 outline-none bg-jb-bg text-jb-text p-4 font-code leading-relaxed"
      style={{ caretColor: 'var(--jb-accent)', fontSize: 'var(--jb-code-font-size, 13px)' }}
      value={tab.content}
      onChange={(e) => applyEdit(e.target.value)}
      spellCheck={false}
    />
  );
}

// ---------- HTML ----------

function HtmlView({ tab }: { tab: OpenFile }) {
  const [mode, setMode] = useState<'preview' | 'source'>('preview');

  // Inject a <base> tag so relative images/styles resolve next to the file.
  const srcDoc = useMemo(() => {
    const dir = tab.path.replace(/[\\/][^\\/]*$/, '');
    const baseHref = `file:///${dir.replace(/\\/g, '/')}/`;
    const baseTag = `<base href="${baseHref}">`;
    if (/<base[\s>]/i.test(tab.content)) return tab.content;
    if (/<head[^>]*>/i.test(tab.content)) {
      return tab.content.replace(/<head[^>]*>/i, (m) => `${m}${baseTag}`);
    }
    return baseTag + tab.content;
  }, [tab.content, tab.path]);

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">HTML</span>
        <ModeButton active={mode === 'preview'} onClick={() => setMode('preview')} title="Rendered page preview">
          <Eye size={11} />Preview
        </ModeButton>
        <ModeButton active={mode === 'source'} onClick={() => setMode('source')} title="Edit HTML source">
          <Code2 size={11} />Source
        </ModeButton>
      </Toolbar>
      {mode === 'preview' ? (
        <iframe
          key={`html-preview-${tab.path}`}
          title={tab.name}
          className="flex-1 w-full border-0 bg-white"
          sandbox="allow-same-origin"
          srcDoc={srcDoc}
        />
      ) : (
        <div className="flex-1 min-h-0">
          <SourceEditor tab={tab} />
        </div>
      )}
    </div>
  );
}

// ---------- JSON ----------

function JsonValue({ value }: { value: unknown }) {
  if (value === null) return <span className="text-jb-text-dim italic">null</span>;
  switch (typeof value) {
    case 'string':
      return <span className="text-jb-green">"{value}"</span>;
    case 'number':
      return <span className="text-jb-blue">{String(value)}</span>;
    case 'boolean':
      return <span className="text-jb-orange">{String(value)}</span>;
    default:
      return <span className="text-jb-text-dim">{String(value)}</span>;
  }
}

function JsonNode({
  nodeKey,
  value,
  depth,
}: {
  nodeKey: string | null;
  value: unknown;
  depth: number;
}) {
  const isObj = value !== null && typeof value === 'object';
  const [open, setOpen] = useState(depth < 2);

  const keyLabel =
    nodeKey !== null ? <span className="text-jb-purple">{nodeKey}</span> : null;

  if (!isObj) {
    return (
      <div className="flex gap-1 py-px hover:bg-jb-bg-light rounded px-1" style={{ paddingLeft: depth * 16 + 20 }}>
        {keyLabel}
        {nodeKey !== null && <span className="text-jb-text-dim">:</span>}
        <JsonValue value={value} />
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  const summary = isArray ? `[${entries.length}]` : `{${entries.length}}`;

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 py-px w-full text-left hover:bg-jb-bg-light rounded px-1"
        style={{ paddingLeft: depth * 16 + 4 }}
      >
        {open ? <ChevronDown size={11} className="text-jb-text-dim flex-shrink-0" /> : <ChevronRight size={11} className="text-jb-text-dim flex-shrink-0" />}
        {keyLabel}
        {nodeKey !== null && <span className="text-jb-text-dim">:</span>}
        <span className="text-jb-text-dim">{isArray ? 'Array' : 'Object'} <span className="opacity-60">{summary}</span></span>
      </button>
      {open &&
        entries.map(([k, v]) => (
          <JsonNode key={k} nodeKey={k} value={v} depth={depth + 1} />
        ))}
    </div>
  );
}

function JsonView({ tab }: { tab: OpenFile }) {
  const [mode, setMode] = useState<'tree' | 'source'>('tree');
  const applyEdit = useTabEditor(tab);

  const parsed = useMemo(() => {
    try {
      return { value: JSON.parse(tab.content) as unknown, error: null as string | null };
    } catch (err) {
      return { value: undefined, error: err instanceof Error ? err.message : String(err) };
    }
  }, [tab.content]);

  const handleFormat = useCallback(() => {
    if (parsed.error) {
      toast.error('Invalid JSON — fix syntax errors first', { description: parsed.error });
      return;
    }
    applyEdit(JSON.stringify(parsed.value, null, 2) + '\n');
    toast.success('JSON formatted (2-space indent)');
  }, [parsed, applyEdit]);

  const handleMinify = useCallback(() => {
    if (parsed.error) {
      toast.error('Invalid JSON — fix syntax errors first', { description: parsed.error });
      return;
    }
    applyEdit(JSON.stringify(parsed.value));
    toast.success('JSON minified');
  }, [parsed, applyEdit]);

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">JSON</span>
        <ModeButton active={mode === 'tree'} onClick={() => setMode('tree')} title="Collapsible tree view">
          <Braces size={11} />Tree
        </ModeButton>
        <ModeButton active={mode === 'source'} onClick={() => setMode('source')} title="Edit JSON source">
          <Code2 size={11} />Source
        </ModeButton>
        <div className="w-px h-3.5 bg-jb-border mx-0.5" />
        <ModeButton active={false} onClick={handleFormat} title="Pretty-print with 2-space indent">
          <Wand2 size={11} />Format
        </ModeButton>
        <ModeButton active={false} onClick={handleMinify} title="Minify to a single line">
          <Minimize2 size={11} />Minify
        </ModeButton>
        <div className="flex-1" />
        {parsed.error ? (
          <span className="text-2xs text-jb-red truncate max-w-[50%]" title={parsed.error}>Parse error</span>
        ) : (
          <span className="text-2xs text-jb-green">Valid</span>
        )}
      </Toolbar>
      {mode === 'tree' ? (
        parsed.error ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-jb-text-dim">
            <FileWarning size={24} className="text-jb-red opacity-60" />
            <span className="text-xs">Invalid JSON</span>
            <span className="text-2xs font-code text-jb-red max-w-[80%] text-center">{parsed.error}</span>
            <button
              onClick={() => setMode('source')}
              className="mt-1 px-2 py-1 rounded text-2xs bg-jb-bg-light text-jb-text hover:bg-jb-border transition-colors"
            >
              Edit source
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-auto font-code text-xs p-2 leading-5">
            <JsonNode nodeKey={null} value={parsed.value} depth={0} />
          </div>
        )
      ) : (
        <div className="flex-1 min-h-0">
          <SourceEditor tab={tab} />
        </div>
      )}
    </div>
  );
}

// ---------- CSV / TSV ----------

function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const CSV_ROW_LIMIT = 1000;

function CsvView({ tab }: { tab: OpenFile }) {
  const [mode, setMode] = useState<'table' | 'source'>('table');
  const delim = extOf(tab.name) === 'tsv' ? '\t' : ',';

  const rows = useMemo(() => parseDelimited(tab.content, delim), [tab.content, delim]);
  const header = rows[0] ?? [];
  const body = rows.slice(1, 1 + CSV_ROW_LIMIT);
  const truncated = rows.length - 1 > CSV_ROW_LIMIT;

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">{delim === '\t' ? 'TSV' : 'CSV'}</span>
        <ModeButton active={mode === 'table'} onClick={() => setMode('table')} title="Table preview">
          <TableIcon size={11} />Table
        </ModeButton>
        <ModeButton active={mode === 'source'} onClick={() => setMode('source')} title="Edit raw text">
          <Code2 size={11} />Source
        </ModeButton>
        <div className="flex-1" />
        <span className="text-2xs text-jb-text-dim">
          {Math.max(rows.length - 1, 0)} rows × {header.length} cols
        </span>
      </Toolbar>
      {mode === 'table' ? (
        <div className="flex-1 overflow-auto">
          <table className="border-collapse text-xs font-code">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="bg-jb-bg-dark border border-jb-border px-2 py-1 text-jb-text-dim font-normal text-2xs">#</th>
                {header.map((h, i) => (
                  <th key={i} className="bg-jb-bg-dark border border-jb-border px-2 py-1 text-jb-text font-semibold text-left whitespace-nowrap">
                    {h || <span className="opacity-40">(empty)</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="hover:bg-jb-bg-light">
                  <td className="border border-jb-border px-2 py-0.5 text-jb-text-dim text-2xs text-right select-none">{ri + 1}</td>
                  {header.map((_, ci) => (
                    <td key={ci} className="border border-jb-border px-2 py-0.5 text-jb-text whitespace-nowrap max-w-[400px] overflow-hidden text-ellipsis">
                      {r[ci] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {truncated && (
            <div className="p-2 text-2xs text-jb-text-dim">
              Showing first {CSV_ROW_LIMIT} rows — switch to Source to see everything.
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0">
          <SourceEditor tab={tab} />
        </div>
      )}
    </div>
  );
}

// ---------- Image ----------

const CHECKERBOARD: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(128,128,128,.15) 25%, transparent 25%, transparent 75%, rgba(128,128,128,.15) 75%), linear-gradient(45deg, rgba(128,128,128,.15) 25%, transparent 25%, transparent 75%, rgba(128,128,128,.15) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 8px 8px',
};

function ImageView({ tab }: { tab: OpenFile }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let alive = true;
    setSrc(null);
    setError(null);
    window.api.fs
      .readFileBase64(tab.path)
      .then((b64) => {
        if (alive) setSrc(`data:${imageMime(tab.name)};base64,${b64}`);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [tab.path, tab.name]);

  const stepZoom = useCallback(
    (dir: 1 | -1) => {
      setZoom((z) => {
        const cur = z === 'fit' ? 100 : z;
        return Math.min(800, Math.max(10, cur + dir * 25));
      });
    },
    []
  );

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2 text-jb-text-dim">
        <FileWarning size={24} className="text-jb-red opacity-60" />
        <span className="text-xs">Failed to load image</span>
        <span className="text-2xs font-code">{error}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <ImageIcon size={12} className="text-jb-accent" />
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">{extOf(tab.name) || 'image'}</span>
        <ModeButton active={zoom === 'fit'} onClick={() => setZoom('fit')} title="Fit to window">Fit</ModeButton>
        <ModeButton active={zoom === 100} onClick={() => setZoom(100)} title="Actual size">100%</ModeButton>
        <ModeButton active={false} onClick={() => stepZoom(-1)} title="Zoom out"><ZoomOut size={11} /></ModeButton>
        <ModeButton active={false} onClick={() => stepZoom(1)} title="Zoom in"><ZoomIn size={11} /></ModeButton>
        {typeof zoom === 'number' && <span className="text-2xs text-jb-text-dim">{zoom}%</span>}
        <div className="flex-1" />
        {natural && (
          <span className="text-2xs text-jb-text-dim">{natural.w} × {natural.h}px</span>
        )}
      </Toolbar>
      <div className="flex-1 overflow-auto flex items-center justify-center p-4" style={CHECKERBOARD}>
        {!src ? (
          <div className="flex items-center gap-2 text-xs text-jb-text-dim">
            <RefreshCw size={13} className="animate-spin" />Loading…
          </div>
        ) : (
          <img
            src={src}
            alt={tab.name}
            onLoad={(e) => {
              const img = e.currentTarget;
              setNatural({ w: img.naturalWidth, h: img.naturalHeight });
            }}
            style={
              zoom === 'fit'
                ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }
                : { width: natural ? (natural.w * zoom) / 100 : undefined, maxWidth: 'none', flexShrink: 0 }
            }
            className="shadow-lg"
            draggable={false}
          />
        )}
      </div>
    </div>
  );
}

// ---------- Word (docx / doc) ----------

/** Decode the base64 file payload into the ArrayBuffer mammoth expects. */
function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Document-like styling for the rendered docx HTML inside the iframe. */
const WORD_PREVIEW_CSS = `
  html { background: #e8e8e8; }
  body {
    max-width: 820px; margin: 24px auto; padding: 48px 56px;
    background: #fff; color: #1f2328; box-shadow: 0 1px 6px rgba(0,0,0,.25);
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: 15px; line-height: 1.75; word-wrap: break-word;
  }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; margin: 8px 0; }
  td, th { border: 1px solid #c9d1d9; padding: 4px 10px; }
  h1, h2, h3, h4 { line-height: 1.35; }
  pre { background: #f6f8fa; padding: 10px 12px; border-radius: 4px; overflow: auto; }
  a { color: #0969da; }
`;

function WordView({ tab }: { tab: OpenFile }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState(0);

  const ext = extOf(tab.name);
  // Legacy binary .doc — mammoth only understands OOXML (.docx).
  const isLegacyDoc = ext === 'doc';

  const openExternally = useCallback(() => {
    void window.api?.shell?.openExternal(`file:///${tab.path.replace(/\\/g, '/')}`);
  }, [tab.path]);

  useEffect(() => {
    if (isLegacyDoc) return;
    let alive = true;
    setHtml(null);
    setError(null);
    setWarnings(0);
    (async () => {
      try {
        const mammoth = await import('mammoth/mammoth.browser');
        const b64 = await window.api.fs.readFileBase64(tab.path);
        const result = await mammoth.convertToHtml({ arrayBuffer: base64ToArrayBuffer(b64) });
        if (!alive) return;
        setWarnings(result.messages.length);
        setHtml(result.value);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, [tab.path, isLegacyDoc]);

  const srcDoc = useMemo(() => {
    if (html === null) return '';
    return `<!doctype html><html><head><meta charset="utf-8"><style>${WORD_PREVIEW_CSS}</style></head><body>${html}</body></html>`;
  }, [html]);

  const fallback = (title: string, detail?: string) => (
    <div className="flex-1 flex flex-col items-center justify-center gap-2 text-jb-text-dim">
      <FileWarning size={24} className="text-jb-orange opacity-70" />
      <span className="text-xs">{title}</span>
      {detail && <span className="text-2xs font-code max-w-[70%] text-center">{detail}</span>}
      <button
        onClick={openExternally}
        className="mt-1 flex items-center gap-1 px-2 py-1 rounded text-2xs bg-jb-bg-light text-jb-text hover:bg-jb-border transition-colors"
      >
        <ExternalLink size={11} />Open with system app
      </button>
    </div>
  );

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">{ext || 'word'}</span>
        <span className="text-2xs text-jb-orange">read-only preview</span>
        <div className="w-px h-3.5 bg-jb-border mx-0.5" />
        <ModeButton active={false} onClick={openExternally} title="Open in Word / system default app">
          <ExternalLink size={11} />Open externally
        </ModeButton>
        <div className="flex-1" />
        {warnings > 0 && (
          <span className="text-2xs text-jb-text-dim" title="Some elements (styles, shapes…) could not be converted">
            {warnings} conversion notes
          </span>
        )}
      </Toolbar>
      {isLegacyDoc ? (
        fallback(
          'Legacy .doc format can\u2019t be previewed in-app',
          'Convert it to .docx for inline preview, or open it with Word.'
        )
      ) : error ? (
        fallback('Failed to render document', error)
      ) : html === null ? (
        <div className="flex-1 flex items-center justify-center gap-2 text-xs text-jb-text-dim">
          <RefreshCw size={13} className="animate-spin" />Rendering…
        </div>
      ) : (
        <iframe
          key={`word-preview-${tab.path}`}
          title={tab.name}
          className="flex-1 w-full border-0"
          sandbox="allow-same-origin"
          srcDoc={srcDoc}
        />
      )}
    </div>
  );
}

// ---------- PDF ----------

function PdfView({ tab }: { tab: OpenFile }) {
  // Chromium's PDF plugin ignores blob: URLs in subframes — only a real
  // file:// navigation activates the viewer. Works in the packaged app since
  // the renderer itself is a file:// origin (dev server origin cannot frame it).
  const src = useMemo(() => toFileUrl(tab.path), [tab.path]);

  const openExternally = useCallback(() => {
    void window.api?.shell?.openExternal(src);
  }, [src]);

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">pdf</span>
        <ModeButton active={false} onClick={openExternally} title="Open with the system PDF reader">
          <ExternalLink size={11} />Open externally
        </ModeButton>
      </Toolbar>
      {/* No sandbox attribute here — a sandboxed iframe blocks the PDF plugin. */}
      <iframe
        key={`pdf-preview-${tab.path}`}
        title={tab.name}
        className="flex-1 w-full border-0"
        src={src}
      />
    </div>
  );
}

// ---------- draw.io ----------

const DRAWIO_EMBED_URL =
  'https://embed.diagrams.net/?embed=1&proto=json&spin=1&ui=dark&libraries=1&saveAndExit=0&noExitBtn=1';

function DrawioView({ tab }: { tab: OpenFile }) {
  const applyEdit = useTabEditor(tab);
  const [mode, setMode] = useState<'diagram' | 'source'>('diagram');
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [attempt, setAttempt] = useState(0);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  // Latest XML for the async 'init' handshake without re-running the effect.
  const contentRef = useRef(tab.content);
  contentRef.current = tab.content;

  useEffect(() => {
    if (mode !== 'diagram') return;
    setState('loading');
    // No 'init' handshake in time ⇒ diagrams.net unreachable (offline / blocked).
    const timer = setTimeout(() => {
      setState((s) => (s === 'loading' ? 'offline' : s));
    }, 15000);
    const post = (msg: Record<string, unknown>) => {
      frameRef.current?.contentWindow?.postMessage(JSON.stringify(msg), '*');
    };
    const onMessage = (e: MessageEvent) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      let msg: { event?: string; xml?: string };
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.event === 'init') {
        setState('ready');
        post({ action: 'load', xml: contentRef.current, autosave: 1 });
      } else if ((msg.event === 'autosave' || msg.event === 'save') && typeof msg.xml === 'string') {
        // Route edits through the normal dirty/save pipeline (Ctrl+S / auto-save).
        applyEdit(msg.xml);
        if (msg.event === 'save') {
          post({ action: 'status', message: 'Applied — Ctrl+S writes the file', modified: false });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [tab.path, mode, attempt, applyEdit]);

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">drawio</span>
        <ModeButton active={mode === 'diagram'} onClick={() => setMode('diagram')} title="Visual editor (diagrams.net, needs internet)">
          <Shapes size={11} />Diagram
        </ModeButton>
        <ModeButton active={mode === 'source'} onClick={() => setMode('source')} title="Edit the raw XML">
          <Code2 size={11} />Source
        </ModeButton>
        {mode === 'diagram' && state === 'loading' && (
          <span className="flex items-center gap-1 text-2xs text-jb-text-dim ml-2">
            <RefreshCw size={10} className="animate-spin" />Connecting to diagrams.net…
          </span>
        )}
      </Toolbar>
      {mode === 'source' ? (
        <SourceEditor tab={tab} />
      ) : state === 'offline' ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-jb-text-dim">
          <FileWarning size={24} className="text-jb-yellow opacity-70" />
          <span className="text-xs">Can't reach diagrams.net — the visual editor needs internet access</span>
          <div className="flex gap-2 mt-1">
            <button
              onClick={() => setAttempt((a) => a + 1)}
              className="px-3 py-1 rounded border border-jb-border text-xs text-jb-text hover:bg-jb-bg-light transition-colors"
            >
              Retry
            </button>
            <button
              onClick={() => setMode('source')}
              className="px-3 py-1 rounded border border-jb-border text-xs text-jb-text hover:bg-jb-bg-light transition-colors"
            >
              Edit XML source
            </button>
          </div>
        </div>
      ) : (
        <iframe
          ref={frameRef}
          key={`drawio-${tab.path}-${attempt}`}
          title={tab.name}
          className="flex-1 w-full border-0 bg-white"
          src={DRAWIO_EMBED_URL}
        />
      )}
    </div>
  );
}

// ---------- Audio / Video ----------

function MediaView({ tab, kind }: { tab: OpenFile; kind: 'audio' | 'video' }) {
  const [error, setError] = useState(false);
  // file:// src — no bytes through IPC, so large videos stream directly from disk.
  const src = useMemo(() => toFileUrl(tab.path), [tab.path]);

  useEffect(() => setError(false), [tab.path]);

  const openExternally = useCallback(() => {
    void window.api?.shell?.openExternal(src);
  }, [src]);

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        {kind === 'audio' ? (
          <Music size={12} className="text-jb-accent" />
        ) : (
          <Film size={12} className="text-jb-accent" />
        )}
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">{extOf(tab.name)}</span>
        <ModeButton active={false} onClick={openExternally} title="Open with the system player">
          <ExternalLink size={11} />Open externally
        </ModeButton>
      </Toolbar>
      <div className="flex-1 flex items-center justify-center overflow-hidden bg-jb-bg-dark p-4">
        {error ? (
          <div className="flex flex-col items-center gap-2 text-jb-text-dim">
            <FileWarning size={24} className="text-jb-yellow opacity-70" />
            <span className="text-xs">This codec isn't supported by the built-in player</span>
            <button
              onClick={openExternally}
              className="mt-1 px-3 py-1 rounded border border-jb-border text-xs text-jb-text hover:bg-jb-bg-light transition-colors"
            >
              Open with system app
            </button>
          </div>
        ) : kind === 'audio' ? (
          <audio key={src} src={src} controls className="w-[70%] max-w-[640px]" onError={() => setError(true)} />
        ) : (
          <video key={src} src={src} controls className="max-w-full max-h-full" onError={() => setError(true)} />
        )}
      </div>
    </div>
  );
}

// ---------- Zip archive ----------

interface ZipEntry {
  name: string;
  dir: boolean;
  size: number;
  date: Date | null;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function ArchiveView({ tab }: { tab: OpenFile }) {
  const [entries, setEntries] = useState<ZipEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openExternally = useCallback(() => {
    void window.api?.shell?.openExternal(toFileUrl(tab.path));
  }, [tab.path]);

  useEffect(() => {
    let alive = true;
    setEntries(null);
    setError(null);
    (async () => {
      try {
        const { default: JSZip } = await import('jszip');
        const b64 = await window.api.fs.readFileBase64(tab.path);
        const zip = await JSZip.loadAsync(b64, { base64: true });
        if (!alive) return;
        const list: ZipEntry[] = [];
        zip.forEach((relPath, entry) => {
          // uncompressedSize only exists on the internal _data blob (no public API).
          const size =
            (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
          list.push({ name: relPath, dir: entry.dir, size, date: entry.date ?? null });
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setEntries(list);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, [tab.path]);

  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">zip</span>
        <span className="text-2xs text-jb-text-dim">
          {entries ? `${entries.length} entries · read-only listing` : 'read-only listing'}
        </span>
        <div className="flex-1" />
        <ModeButton active={false} onClick={openExternally} title="Open with the system archive tool">
          <ExternalLink size={11} />Open externally
        </ModeButton>
      </Toolbar>
      {error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-jb-text-dim">
          <FileWarning size={24} className="text-jb-red opacity-60" />
          <span className="text-xs">Failed to read archive</span>
          <span className="text-2xs font-code max-w-[70%] text-center">{error}</span>
        </div>
      ) : !entries ? (
        <div className="flex-1 flex items-center justify-center gap-2 text-xs text-jb-text-dim">
          <RefreshCw size={13} className="animate-spin" />Reading archive…
        </div>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-jb-bg-dark">
              <tr className="text-left text-jb-text-dim border-b border-jb-border">
                <th className="px-3 py-1.5 font-medium">Name</th>
                <th className="px-3 py-1.5 font-medium w-24 text-right">Size</th>
                <th className="px-3 py-1.5 font-medium w-36">Modified</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.name} className="border-b border-jb-border/40 hover:bg-jb-bg-light/50">
                  <td className="px-3 py-1">
                    <span className="flex items-center gap-1.5 font-code">
                      {e.dir ? (
                        <Folder size={12} className="flex-shrink-0 text-jb-yellow" />
                      ) : (
                        <FileEntryIcon size={12} className="flex-shrink-0 text-jb-text-dim" />
                      )}
                      {e.name}
                    </span>
                  </td>
                  <td className="px-3 py-1 text-right text-jb-text-dim">{e.dir ? '' : formatBytes(e.size)}</td>
                  <td className="px-3 py-1 text-jb-text-dim">
                    {e.date ? `${e.date.getFullYear()}-${String(e.date.getMonth() + 1).padStart(2, '0')}-${String(e.date.getDate()).padStart(2, '0')}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------- Plain code / text ----------

function CodeView({ tab }: { tab: OpenFile }) {
  return (
    <div className="flex flex-col h-full">
      <Toolbar>
        <Code2 size={12} className="text-jb-accent" />
        <span className="text-2xs text-jb-text-dim uppercase font-semibold tracking-wider">{extOf(tab.name) || 'text'}</span>
        <div className="flex-1" />
        <span className="text-2xs text-jb-text-dim">{tab.content.split('\n').length} lines</span>
      </Toolbar>
      <div className="flex-1 min-h-0">
        <SourceEditor tab={tab} />
      </div>
    </div>
  );
}

// ---------- Entry ----------

export default function FileViewer({ tab }: { tab: OpenFile }) {
  const kind = getFileKind(tab.name);
  switch (kind) {
    case 'html':
      return <HtmlView tab={tab} />;
    case 'json':
      return <JsonView tab={tab} />;
    case 'csv':
      return <CsvView tab={tab} />;
    case 'excel':
      return <ExcelView tab={tab} />;
    case 'word':
      return <WordView tab={tab} />;
    case 'pdf':
      return <PdfView tab={tab} />;
    case 'drawio':
      return <DrawioView tab={tab} />;
    case 'audio':
      return <MediaView tab={tab} kind="audio" />;
    case 'video':
      return <MediaView tab={tab} kind="video" />;
    case 'archive':
      return <ArchiveView tab={tab} />;
    case 'image':
      return <ImageView tab={tab} />;
    default:
      return <CodeView tab={tab} />;
  }
}

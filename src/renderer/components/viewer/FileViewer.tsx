import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Braces,
  ChevronDown,
  ChevronRight,
  Code2,
  Eye,
  FileWarning,
  Image as ImageIcon,
  Minimize2,
  RefreshCw,
  Table as TableIcon,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import type { OpenFile } from '../../../shared/types';
import { useEditorStore } from '../../stores/editorStore';
import { extOf, getFileKind, imageMime } from '../../lib/fileKind';
import ExcelView from './ExcelViewer';

/**
 * Multi-format file viewer for non-Markdown tabs:
 *  - HTML → rendered page preview (iframe) + editable source
 *  - JSON → collapsible tree + one-click format / minify + editable source
 *  - CSV/TSV → table preview + editable source
 *  - Excel (xlsx/xls/ods) → editable spreadsheet grid (see ExcelViewer)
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
    case 'image':
      return <ImageView tab={tab} />;
    default:
      return <CodeView tab={tab} />;
  }
}

import React, {
  forwardRef,
  useImperativeHandle,
  useRef,
  useEffect,
  useState,
} from 'react';

export interface HeadingItem {
  level: number;
  text: string;
  pos: number;
}

/** Table operations that the host toolbar can trigger. */
export type TableAction =
  | 'insertTable'
  | 'addRowBefore'
  | 'addRowAfter'
  | 'addColBefore'
  | 'addColAfter'
  | 'moveRowUp'
  | 'moveRowDown'
  | 'moveColLeft'
  | 'moveColRight'
  | 'deleteRow'
  | 'deleteCol'
  | 'deleteTable'
  | 'duplicateRow'
  | 'clearCell'
  | 'copyTableMarkdown'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight';

/** Serialize a ProseMirror table node into GFM markdown (used by copy-table). */
function tableNodeToMarkdown(table: any): string {
  const rows: string[][] = [];
  const aligns: string[] = [];
  table.forEach((row: any, _offset: number, ri: number) => {
    const cells: string[] = [];
    row.forEach((cell: any) => {
      cells.push(cell.textContent.replace(/\|/g, '\\|').replace(/\n/g, ' ').trim());
      if (ri === 0) aligns.push(cell.attrs?.alignment ?? '');
    });
    rows.push(cells);
  });
  if (rows.length === 0) return '';
  const sep = aligns.map((a) =>
    a === 'left' ? ':---' : a === 'center' ? ':---:' : a === 'right' ? '---:' : '---'
  );
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [line(rows[0]), line(sep), ...rows.slice(1).map(line)].join('\n');
}

/** Inline formatting marks toggleable from the context menu. */
export type InlineMark = 'strong' | 'emphasis' | 'strike' | 'inlineCode';

export interface MilkdownEditorHandle {
  getMarkdown: () => string;
  setMarkdown: (md: string) => void;
  getHeadings: () => HeadingItem[];
  scrollToPos: (pos: number) => void;
  /** Move the section starting at heading `fromPos` before/after the section at `toPos`. */
  moveSection: (fromPos: number, toPos: number, place: 'before' | 'after') => void;
  findMatches: (
    term: string,
    options: { caseSensitive: boolean; regex: boolean }
  ) => { from: number; to: number }[];
  selectRange: (from: number, to: number) => void;
  replaceRange: (from: number, to: number, text: string) => void;
  /** Current selection as { from, to, text } (lines joined with \n); null when collapsed. */
  getSelectionRange: () => { from: number; to: number; text: string } | null;
  /** Replace [from, to] with plain text where every \n becomes a hard line break. */
  replaceRangeMultiline: (from: number, to: number, text: string) => void;
  tableAction: (action: TableAction) => void;
  /** Insert an M×N table at the caret (data rows × columns incl. header). */
  insertTable: (rows: number, cols: number) => void;
  /** Toggle bold/italic/strikethrough/inline-code on the selection. */
  toggleMark: (mark: InlineMark) => void;
  /** Wrap the selection in raw inline HTML (e.g. <span style="color:…">…</span>). */
  wrapSelectionHtml: (openTag: string, closeTag: string) => void;
}

export interface MilkdownEditorProps {
  value: string;
  onChange: (content: string) => void;
  onHeadingsChange?: (headings: HeadingItem[]) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  readOnly?: boolean;
  /** Directory of the file being edited — resolves relative image paths. */
  basePath?: string;
  /** Save a pasted/dropped image and return its markdown src (or null to skip). */
  onPasteImage?: (file: File) => Promise<string | null>;
  /** Follow a clicked link (Ctrl+click while editing, plain click in preview). */
  onLinkClick?: (href: string) => void;
  /** Fires when the cursor enters/leaves a table — drives the table toolbar. */
  onTableActiveChange?: (active: boolean) => void;
  /** Dim every block except the one being edited (focus mode). */
  focusMode?: boolean;
  /** Keep the caret vertically centered while typing (typewriter mode). */
  typewriterMode?: boolean;
  /** Magnify the block under the mouse (scale factor comes from --jb-hover-zoom). */
  hoverZoom?: boolean;
  /** Fires with the selection's plain text ('' when the selection collapses). */
  onSelectionChange?: (text: string) => void;
}

interface LoadedModules {
  core: any;
  utils: any;
  proseState: any;
  commonmark: any;
  gfm: any;
  proseTables: any;
}

/** Walk the ProseMirror doc and collect heading nodes with their positions. */
function extractHeadings(doc: any): HeadingItem[] {
  const headings: HeadingItem[] = [];
  if (!doc || typeof doc.descendants !== 'function') return headings;
  doc.descendants((node: any, pos: number) => {
    if (node.type && node.type.name === 'heading' && node.attrs && node.attrs.level) {
      headings.push({
        level: node.attrs.level as number,
        text: (node.textContent || '').trim(),
        pos,
      });
    }
  });
  return headings;
}

/** Find all occurrences of `term` within the document's text nodes. */
function findMatchesInDoc(
  doc: any,
  term: string,
  options: { caseSensitive: boolean; regex: boolean }
): { from: number; to: number }[] {
  const matches: { from: number; to: number }[] = [];
  if (!term || !doc || typeof doc.descendants !== 'function') return matches;

  let pattern: RegExp | null = null;
  if (options.regex) {
    try {
      pattern = new RegExp(term, options.caseSensitive ? 'g' : 'gi');
    } catch {
      return matches; // invalid regex → no matches
    }
  }

  const needle = options.caseSensitive ? term : term.toLowerCase();

  doc.descendants((node: any, pos: number) => {
    if (node.isText && node.text) {
      const text: string = node.text;
      if (pattern) {
        pattern.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = pattern.exec(text)) !== null) {
          matches.push({ from: pos + m.index, to: pos + m.index + m[0].length });
          if (m[0].length === 0) pattern.lastIndex++; // avoid infinite loop on empty match
        }
      } else {
        const hay = options.caseSensitive ? text : text.toLowerCase();
        let idx = hay.indexOf(needle);
        while (idx !== -1) {
          matches.push({ from: pos + idx, to: pos + idx + needle.length });
          idx = hay.indexOf(needle, idx + needle.length);
        }
      }
    }
  });

  return matches;
}

/** Convert a ProseMirror document position to a {line, col} pair. */
function posToLineCol(doc: any, pos: number): { line: number; col: number } {
  if (!doc || typeof doc.textBetween !== 'function') return { line: 1, col: 1 };
  try {
    const text = doc.textBetween(0, pos, '\n');
    const lines = text.split('\n');
    return { line: lines.length, col: (lines[lines.length - 1] || '').length + 1 };
  } catch {
    return { line: 1, col: 1 };
  }
}

/** Resolve a (possibly relative) image src to something the renderer can load. */
function resolveImageSrc(src: string, basePath?: string): string {
  if (!src || /^(https?:|data:|file:|blob:)/i.test(src)) return src;
  const isAbsolute = /^[a-zA-Z]:[\\/]/.test(src) || src.startsWith('/');
  if (!isAbsolute && !basePath) return src;
  const abs = isAbsolute ? src : `${basePath!.replace(/[\\/]+$/, '')}/${src}`;
  return encodeURI(`file:///${abs.replace(/\\/g, '/')}`).replace(/#/g, '%23');
}

/** First image file in a clipboard/drag file list, if any. */
function pickImageFile(files?: FileList | null): File | null {
  if (!files) return null;
  for (let i = 0; i < files.length; i++) {
    if (files[i].type.startsWith('image/')) return files[i];
  }
  return null;
}

/** Lazily load mermaid and render `code` as an SVG diagram into `el`. */
async function renderMermaidInto(el: HTMLElement, code: string): Promise<void> {
  try {
    const { default: mermaid } = await import('mermaid');
    // Re-initialize every time: the export pipeline may have switched theme.
    mermaid.initialize({
      startOnLoad: false,
      theme: 'dark',
      securityLevel: 'loose',
      fontFamily: 'inherit',
    });
    const id = `mmd-${Math.random().toString(36).slice(2, 10)}`;
    const { svg } = await mermaid.render(id, code);
    el.innerHTML = svg;
  } catch (e) {
    const pre = document.createElement('pre');
    pre.className = 'mermaid-error';
    pre.textContent = `Mermaid: ${e instanceof Error ? e.message : String(e)}`;
    el.replaceChildren(pre);
  }
}

let hljsPromise: Promise<any> | null = null;

/** Lazily load highlight.js (common languages bundle, ~40 langs). */
function loadHljs(): Promise<any> {
  if (!hljsPromise) {
    hljsPromise = import('highlight.js/lib/common').then((m) => m.default);
  }
  return hljsPromise;
}

/** Syntax-highlight `code` into `codeEl` (falls back to plain text on error). */
async function highlightInto(codeEl: HTMLElement, code: string, lang: string): Promise<void> {
  try {
    const hljs = await loadHljs();
    const result =
      lang && hljs.getLanguage(lang)
        ? hljs.highlight(code, { language: lang, ignoreIllegals: true })
        : hljs.highlightAuto(code);
    codeEl.innerHTML = result.value;
    codeEl.classList.add('hljs');
  } catch {
    // Keep the plain text content — highlighting is best-effort.
  }
}

/** Full-screen image viewer: wheel zoom, drag pan, double-click reset, Esc closes. */
function ImageLightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(
    null
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setScale((s) => Math.min(8, Math.max(0.2, s * factor)));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, baseX: offset.x, baseY: offset.y };
    const onMove = (ev: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      setOffset({ x: d.baseX + (ev.clientX - d.startX), y: d.baseY + (ev.clientY - d.startY) });
    };
    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/85 flex items-center justify-center select-none"
      onClick={onClose}
      onWheel={handleWheel}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={handleMouseDown}
        onDoubleClick={(e) => {
          e.stopPropagation();
          reset();
        }}
        className="max-w-[90vw] max-h-[90vh] shadow-2xl cursor-grab active:cursor-grabbing"
        style={{
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          transition: dragRef.current ? 'none' : 'transform 0.12s ease-out',
        }}
      />
      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 px-3 py-1.5 rounded-full bg-black/60 text-white text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="tabular-nums opacity-80">{Math.round(scale * 100)}%</span>
        <button onClick={reset} className="opacity-70 hover:opacity-100 transition-opacity">
          Reset
        </button>
        <button onClick={onClose} className="opacity-70 hover:opacity-100 transition-opacity">
          Close
        </button>
      </div>
      {alt && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 max-w-[70vw] truncate px-3 py-1 rounded-full bg-black/60 text-white/70 text-2xs">
          {alt}
        </div>
      )}
    </div>
  );
}

export const MilkdownEditor = forwardRef<MilkdownEditorHandle, MilkdownEditorProps>(
  (
    { value, onChange, onHeadingsChange, onCursorChange, readOnly = false, basePath, onPasteImage, onLinkClick, onTableActiveChange, focusMode = false, typewriterMode = false, hoverZoom = false, onSelectionChange },
    ref
  ) => {
    const rootRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<any>(null);
    const modulesRef = useRef<LoadedModules | null>(null);

    // Keep latest props in refs so the change-listener closure always sees fresh values.
    const onChangeRef = useRef(onChange);
    const onHeadingsChangeRef = useRef(onHeadingsChange);
    const onCursorChangeRef = useRef(onCursorChange);
    const valueRef = useRef(value);
    const readOnlyRef = useRef(readOnly);
    const basePathRef = useRef(basePath);
    const onPasteImageRef = useRef(onPasteImage);
    const onLinkClickRef = useRef(onLinkClick);
    const onTableActiveChangeRef = useRef(onTableActiveChange);
    const tableActiveRef = useRef(false);
    const focusModeRef = useRef(focusMode);
    const typewriterModeRef = useRef(typewriterMode);
    const onSelectionChangeRef = useRef(onSelectionChange);
    const lastSelectionTextRef = useRef('');
    const isSettingRef = useRef(false);
    const lastSetValueRef = useRef<string | null>(null);

    onChangeRef.current = onChange;
    onHeadingsChangeRef.current = onHeadingsChange;
    onCursorChangeRef.current = onCursorChange;
    valueRef.current = value;
    readOnlyRef.current = readOnly;
    basePathRef.current = basePath;
    onPasteImageRef.current = onPasteImage;
    onLinkClickRef.current = onLinkClick;
    onTableActiveChangeRef.current = onTableActiveChange;
    focusModeRef.current = focusMode;
    typewriterModeRef.current = typewriterMode;
    onSelectionChangeRef.current = onSelectionChange;

    const [loadError, setLoadError] = useState(false);
    const [isReady, setIsReady] = useState(false);
    // Image lightbox (opened by double-clicking an image in the document).
    const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

    // ---- Create the Milkdown editor on mount ----
    useEffect(() => {
      let destroyed = false;

      (async () => {
        let core: any;
        let commonmarkMod: any;
        let gfmMod: any;
        let clipboardMod: any;
        let historyMod: any;
        let nordMod: any;
        let utilsMod: any;
        let proseState: any;
        let proseTables: any;
        let proseView: any;
        try {
          [
            core,
            commonmarkMod,
            gfmMod,
            clipboardMod,
            historyMod,
            nordMod,
            utilsMod,
            proseState,
            proseTables,
            proseView,
          ] = await Promise.all([
            import('@milkdown/core'),
            import('@milkdown/preset-commonmark'),
            import('@milkdown/preset-gfm'),
            import('@milkdown/plugin-clipboard'),
            import('@milkdown/plugin-history'),
            import('@milkdown/theme-nord'),
            import('@milkdown/utils'),
            import('@milkdown/prose/state'),
            import('@milkdown/prose/tables'),
            import('@milkdown/prose/view'),
          ]);
        } catch (err) {
          console.error('[MilkdownEditor] Failed to load Milkdown packages:', err);
          setLoadError(true);
          return;
        }

        if (destroyed || !rootRef.current) return;

        const {
          Editor,
          rootCtx,
          defaultValueCtx,
          editorViewCtx,
          serializerCtx,
          editorViewOptionsCtx,
          remarkStringifyOptionsCtx,
        } = core;
        const { commonmark } = commonmarkMod;
        const { gfm } = gfmMod;
        const { clipboard } = clipboardMod;
        const { history } = historyMod;
        const { nord } = nordMod;
        const { $prose, $remark } = utilsMod;
        const { Plugin, PluginKey, TextSelection } = proseState;
        const { Decoration, DecorationSet } = proseView;

        // Typora-style line breaks: a single \n inside a paragraph renders as a
        // real line break (standard Markdown collapses it into a space, which
        // mangles files like lists of `git clone …` commands).
        // preset-commonmark's built-in remarkLineBreak plugin already turns
        // every \n into a break node but tags it `data.isInline`, which the
        // hardbreak schema renders as a plain space. Running after it, we strip
        // that flag so those breaks render as real <br> elements instead.
        const breaksPlugin = $remark('typoraSoftBreaks', () => () => (tree: any) => {
          const walk = (node: any) => {
            if (node.type === 'break' && node.data?.isInline) delete node.data.isInline;
            if (Array.isArray(node.children)) node.children.forEach(walk);
          };
          walk(tree);
        });

        modulesRef.current = { core, utils: utilsMod, proseState, commonmark: commonmarkMod, gfm: gfmMod, proseTables };

        const changeKey = new PluginKey('milkdown-change-listener');
        const cursorKey = new PluginKey('milkdown-cursor-listener');
        const imageKey = new PluginKey('milkdown-image-helper');
        const htmlStyleKey = new PluginKey('milkdown-inline-html-style');

        // Since @milkdown/plugin-listener is not installed, we inject a ProseMirror
        // plugin via $prose that observes doc updates and forwards them as markdown.
        const listenerPlugin = $prose((ctx: any) => {
          return new Plugin({
            key: changeKey,
            view: () => ({
              update: (view: any, prevState: any) => {
                if (isSettingRef.current) return;
                if (view.state.doc === prevState.doc) return;
                try {
                  const serializer = ctx.get(serializerCtx);
                  const markdown = serializer(view.state.doc);
                  onChangeRef.current(markdown);
                  if (onHeadingsChangeRef.current) {
                    onHeadingsChangeRef.current(extractHeadings(view.state.doc));
                  }
                } catch (e) {
                  console.error('[MilkdownEditor] change listener error:', e);
                }
              },
            }),
          });
        });

        // Plugin that tracks the cursor (selection) position and reports line:col.
        // It also detects whether the cursor sits inside a table so the host can
        // show/hide the table toolbar, keeps the focus-mode block marker fresh,
        // and re-centers the caret in typewriter mode.
        const cursorPlugin = $prose(() => {
          return new Plugin({
            key: cursorKey,
            view: () => ({
              update: (view: any, prevState: any) => {
                const { state } = view;
                if (!state) return;
                if (onCursorChangeRef.current) {
                  const head = state.selection.head;
                  const lc = posToLineCol(state.doc, head);
                  onCursorChangeRef.current(lc);
                }
                if (onTableActiveChangeRef.current) {
                  const $head = state.selection.$head;
                  let inTable = false;
                  for (let d = $head.depth; d > 0; d--) {
                    if ($head.node(d).type?.name === 'table') {
                      inTable = true;
                      break;
                    }
                  }
                  if (tableActiveRef.current !== inTable) {
                    tableActiveRef.current = inTable;
                    onTableActiveChangeRef.current(inTable);
                  }
                }
                // Report the selection's plain text (word count in the status bar).
                if (onSelectionChangeRef.current) {
                  const sel = state.selection;
                  const text = sel.empty
                    ? ''
                    : state.doc.textBetween(sel.from, sel.to, '\n');
                  if (text !== lastSelectionTextRef.current) {
                    lastSelectionTextRef.current = text;
                    onSelectionChangeRef.current(text);
                  }
                }
                // Typewriter mode: keep the caret line vertically centered.
                if (
                  typewriterModeRef.current &&
                  !readOnlyRef.current &&
                  prevState &&
                  !state.selection.eq(prevState.selection)
                ) {
                  try {
                    const coords = view.coordsAtPos(state.selection.head);
                    let sc: HTMLElement | null = view.dom as HTMLElement;
                    while (sc && sc !== document.body) {
                      const s = getComputedStyle(sc);
                      if (
                        /(auto|scroll)/.test(s.overflowY) &&
                        sc.scrollHeight > sc.clientHeight
                      ) {
                        break;
                      }
                      sc = sc.parentElement;
                    }
                    if (sc && sc !== document.body) {
                      const rect = sc.getBoundingClientRect();
                      const delta = coords.top - (rect.top + rect.height / 2);
                      if (Math.abs(delta) > 2) sc.scrollTop += delta;
                    }
                  } catch {
                    /* caret may be off-screen during large edits */
                  }
                }
              },
            }),
            // Mark the top-level block that holds the caret via a node
            // decoration (focus mode dims the rest through CSS). NB: never
            // toggle classes on PM-managed DOM from `update` — the mutation
            // observer would flag the node, PM would redraw it (dropping the
            // class), fire another update, and spin forever.
            props: {
              decorations: (state: any) => {
                if (readOnlyRef.current) return null;
                const $head = state.selection.$head;
                if ($head.depth < 1) return null;
                try {
                  return DecorationSet.create(state.doc, [
                    Decoration.node($head.before(1), $head.after(1), {
                      class: 'pm-active-block',
                    }),
                  ]);
                } catch {
                  return null;
                }
              },
            },
          });
        });

        // Save the pasted image via the host callback and insert an image node.
        const insertPastedImage = async (view: any, file: File) => {
          try {
            const src = await onPasteImageRef.current!(file);
            if (!src) return;
            const imageType = view.state.schema.nodes.image;
            if (!imageType) return;
            const node = imageType.create({ src, alt: file.name });
            view.dispatch(view.state.tr.replaceSelectionWith(node).scrollIntoView());
          } catch (e) {
            console.error('[MilkdownEditor] paste image failed:', e);
          }
        };

        // Image helper: resolve relative srcs against the document directory
        // and intercept pasted/dropped image files. In read-only (preview) mode
        // it also renders ```mermaid code blocks as SVG diagrams.
        const imagePlugin = $prose(() => {
          return new Plugin({
            key: imageKey,
            props: {
              nodeViews: {
                image: (node: any) => {
                  // NB: never replace/remove the nodeView root DOM from event
                  // handlers — ProseMirror would redraw the node, recreate the
                  // view, and loop forever. Swap content inside a wrapper instead.
                  const wrap = document.createElement('span');
                  wrap.className = 'md-image-wrap';
                  const img = document.createElement('img');
                  const resolved = resolveImageSrc(node.attrs.src, basePathRef.current);
                  img.src = resolved;
                  img.className = 'md-image';
                  if (node.attrs.alt) img.alt = node.attrs.alt;
                  if (node.attrs.title) img.title = node.attrs.title;
                  // Double-click opens the zoom/pan lightbox.
                  img.addEventListener('dblclick', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLightbox({ src: resolved, alt: node.attrs.alt || node.attrs.src || '' });
                  });
                  // Broken ref → inline placeholder instead of the browser icon.
                  img.addEventListener(
                    'error',
                    () => {
                      img.style.display = 'none';
                      const ph = document.createElement('span');
                      ph.className = 'md-image-broken';
                      ph.textContent = `⚠ Image not found: ${node.attrs.src || '(empty src)'}`;
                      wrap.appendChild(ph);
                    },
                    { once: true }
                  );
                  wrap.appendChild(img);
                  return { dom: wrap, ignoreMutation: () => true };
                },
                code_block: (node: any) => {
                  const lang = (node.attrs?.language || '').toLowerCase();
                  const text = node.textContent || '';
                  if (readOnlyRef.current && lang === 'mermaid') {
                    const dom = document.createElement('div');
                    dom.className = 'mermaid-block';
                    dom.textContent = 'Rendering diagram…';
                    void renderMermaidInto(dom, text);
                    return { dom };
                  }
                  if (readOnlyRef.current) {
                    // Preview mode: syntax-highlighted block with language badge + copy.
                    const wrap = document.createElement('div');
                    wrap.className = 'code-block-view';
                    const head = document.createElement('div');
                    head.className = 'code-block-head';
                    const label = document.createElement('span');
                    label.className = 'code-block-lang';
                    label.textContent = lang || 'text';
                    const copyBtn = document.createElement('button');
                    copyBtn.type = 'button';
                    copyBtn.className = 'code-block-copy';
                    copyBtn.textContent = 'Copy';
                    copyBtn.onclick = () => {
                      void navigator.clipboard.writeText(text);
                      copyBtn.textContent = 'Copied!';
                      setTimeout(() => (copyBtn.textContent = 'Copy'), 1200);
                    };
                    head.append(label, copyBtn);
                    const pre = document.createElement('pre');
                    const codeEl = document.createElement('code');
                    codeEl.textContent = text;
                    pre.appendChild(codeEl);
                    wrap.append(head, pre);
                    void highlightInto(codeEl, text, lang);
                    return { dom: wrap };
                  }
                  // Default-equivalent rendering while editing (keeps content editable).
                  const pre = document.createElement('pre');
                  if (lang) pre.setAttribute('data-language', lang);
                  const code = document.createElement('code');
                  pre.appendChild(code);
                  return { dom: pre, contentDOM: code };
                },
              },
              handlePaste: (view: any, event: ClipboardEvent) => {
                const file = pickImageFile(event.clipboardData?.files);
                if (!file || !onPasteImageRef.current || readOnlyRef.current) return false;
                event.preventDefault();
                void insertPastedImage(view, file);
                return true;
              },
              handleDrop: (view: any, event: DragEvent) => {
                const file = pickImageFile(event.dataTransfer?.files);
                if (!file || !onPasteImageRef.current || readOnlyRef.current) return false;
                event.preventDefault();
                void insertPastedImage(view, file);
                return true;
              },
            },
          });
        });

        // Renders the effect of raw inline HTML style spans — pairs
        // <span style="…"> … </span> html nodes and applies the style to the
        // text in between via inline decorations (works in edit + preview,
        // and never touches PM-managed DOM directly).
        const htmlStylePlugin = $prose(() => {
          return new Plugin({
            key: htmlStyleKey,
            props: {
              decorations: (state: any) => {
                const decos: any[] = [];
                const stack: { end: number; style: string }[] = [];
                state.doc.descendants((node: any, pos: number) => {
                  if (node.type?.name !== 'html') return;
                  const value = String(node.attrs?.value || '').trim();
                  const open = /^<span\s+style\s*=\s*["']([^"']*)["']\s*>$/i.exec(value);
                  if (open) {
                    stack.push({ end: pos + node.nodeSize, style: open[1] });
                  } else if (/^<\/span>$/i.test(value) && stack.length > 0) {
                    const o = stack.pop()!;
                    if (pos > o.end) {
                      decos.push(Decoration.inline(o.end, pos, { style: o.style }));
                    }
                  }
                });
                return decos.length > 0 ? DecorationSet.create(state.doc, decos) : null;
              },
            },
          });
        });

        try {
          const editor = await Editor.make()
            .config((ctx: any) => {
              ctx.set(rootCtx, rootRef.current);
              ctx.set(defaultValueCtx, valueRef.current);
              nord(ctx);
              ctx.update(editorViewOptionsCtx, (prev: any) => ({
                ...prev,
                editable: () => !readOnlyRef.current,
              }));
              // Serialize hard breaks as a bare newline (not "\\\n") so files
              // round-trip byte-stable with the remark-breaks parsing above.
              ctx.update(remarkStringifyOptionsCtx, (prev: any) => ({
                ...prev,
                handlers: { ...(prev?.handlers ?? {}), break: () => '\n' },
              }));
            })
            .use(commonmark)
            .use(gfm)
            .use(breaksPlugin)
            .use(clipboard)
            .use(history)
            .use(listenerPlugin)
            .use(cursorPlugin)
            .use(imagePlugin)
            .use(htmlStylePlugin)
            .create();

          if (destroyed) {
            await editor.destroy();
            return;
          }

          editorRef.current = editor;
          lastSetValueRef.current = valueRef.current;
          setIsReady(true);

          // Emit initial headings once the editor is live.
          try {
            const headings = editor.action((ctx: any) => {
              const view = ctx.get(editorViewCtx);
              return extractHeadings(view.state.doc);
            });
            onHeadingsChangeRef.current?.(headings);
          } catch {
            /* ignore */
          }
        } catch (err) {
          console.error('[MilkdownEditor] Failed to create editor:', err);
          setLoadError(true);
        }
      })();

      return () => {
        destroyed = true;
        const editor = editorRef.current;
        if (editor) {
          editor.destroy().catch(() => {});
        }
        editorRef.current = null;
        modulesRef.current = null;
        setIsReady(false);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ---- Sync external `value` changes into the editor ----
    useEffect(() => {
      if (!isReady) return;
      const editor = editorRef.current;
      const mods = modulesRef.current;
      if (!editor || !mods) return;
      const { editorViewCtx, serializerCtx } = mods.core;
      const { replaceAll } = mods.utils;

      // This value was just applied programmatically — skip the round-trip.
      if (lastSetValueRef.current === value) return;

      let current = '';
      try {
        current = editor.action((ctx: any) => {
          const view = ctx.get(editorViewCtx);
          return ctx.get(serializerCtx)(view.state.doc);
        });
      } catch {
        /* ignore */
      }

      // Already in sync (e.g. user typed and parent echoed it back).
      if (value === current) return;

      lastSetValueRef.current = value;
      isSettingRef.current = true;
      try {
        editor.action(replaceAll(value));
      } catch (e) {
        console.error('[MilkdownEditor] Failed to sync value:', e);
      }
      isSettingRef.current = false;
    }, [value, isReady]);

    // ---- Sync `readOnly` changes ----
    useEffect(() => {
      readOnlyRef.current = readOnly;
      if (!isReady) return;
      const editor = editorRef.current;
      const mods = modulesRef.current;
      if (!editor || !mods) return;
      try {
        editor.action((ctx: any) => {
          const view = ctx.get(mods.core.editorViewCtx);
          view.setProps({ editable: () => !readOnly });
        });
      } catch {
        /* ignore */
      }
    }, [readOnly, isReady]);

    // ---- Imperative handle ----
    useImperativeHandle(
      ref,
      (): MilkdownEditorHandle => ({
        getMarkdown: () => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return valueRef.current;
          try {
            return editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const serializer = ctx.get(mods.core.serializerCtx);
              return serializer(view.state.doc);
            });
          } catch {
            return valueRef.current;
          }
        },
        setMarkdown: (md: string) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return;
          lastSetValueRef.current = md;
          isSettingRef.current = true;
          try {
            editor.action(mods.utils.replaceAll(md));
          } catch (e) {
            console.error('[MilkdownEditor] setMarkdown failed:', e);
          }
          isSettingRef.current = false;
        },
        getHeadings: () => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return [];
          try {
            return editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              return extractHeadings(view.state.doc);
            });
          } catch {
            return [];
          }
        },
        scrollToPos: (pos: number) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return;
          try {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const { state } = view;
              const $pos = state.doc.resolve(pos);
              const sel = mods.proseState.TextSelection.near($pos);
              view.dispatch(state.tr.setSelection(sel).scrollIntoView());
              view.focus();
            });
          } catch (e) {
            console.error('[MilkdownEditor] scrollToPos failed:', e);
          }
        },
        moveSection: (fromPos: number, toPos: number, place: 'before' | 'after') => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods || readOnlyRef.current) return;
          try {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const { state } = view;
              const doc = state.doc;
              // Top-level block ranges; a section spans from its heading up to
              // (excluding) the next heading of the same or a higher level.
              const blocks: { pos: number; end: number; heading: number | null }[] = [];
              doc.forEach((node: any, offset: number) => {
                blocks.push({
                  pos: offset,
                  end: offset + node.nodeSize,
                  heading: node.type.name === 'heading' ? (node.attrs.level as number) : null,
                });
              });
              const findSection = (hPos: number) => {
                const idx = blocks.findIndex((b) => b.pos === hPos && b.heading != null);
                if (idx < 0) return null;
                const level = blocks[idx].heading!;
                let endIdx = blocks.length - 1;
                for (let i = idx + 1; i < blocks.length; i++) {
                  if (blocks[i].heading != null && blocks[i].heading! <= level) {
                    endIdx = i - 1;
                    break;
                  }
                }
                return { from: blocks[idx].pos, to: blocks[endIdx].end };
              };
              const src = findSection(fromPos);
              const dst = findSection(toPos);
              if (!src || !dst || src.from === dst.from) return;
              // Dropping a section into its own subtree is a no-op.
              if (dst.from >= src.from && dst.to <= src.to) return;
              const slice = doc.slice(src.from, src.to);
              let tr = state.tr.delete(src.from, src.to);
              const insertPos = tr.mapping.map(
                place === 'before' ? dst.from : dst.to,
                place === 'before' ? -1 : 1
              );
              tr = tr.insert(insertPos, slice.content).scrollIntoView();
              view.dispatch(tr);
              view.focus();
            });
          } catch (e) {
            console.error('[MilkdownEditor] moveSection failed:', e);
          }
        },
        findMatches: (term, options) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return [];
          try {
            return editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              return findMatchesInDoc(view.state.doc, term, options);
            });
          } catch {
            return [];
          }
        },
        selectRange: (from: number, to: number) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return;
          try {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const { state } = view;
              const sel = mods.proseState.TextSelection.create(state.doc, from, to);
              view.dispatch(state.tr.setSelection(sel).scrollIntoView());
              view.focus();
            });
          } catch (e) {
            console.error('[MilkdownEditor] selectRange failed:', e);
          }
        },
        replaceRange: (from: number, to: number, text: string) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return;
          // No isSetting flag: we want this user-initiated edit to flow through
          // onChange so the store/markdown stays in sync.
          try {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              view.dispatch(view.state.tr.insertText(text, from, to));
            });
          } catch (e) {
            console.error('[MilkdownEditor] replaceRange failed:', e);
          }
        },
        getSelectionRange: () => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return null;
          try {
            return editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const { from, to, empty } = view.state.selection;
              if (empty) return null;
              // Blocks and hardbreaks both become \n so callers see plain lines.
              const text = view.state.doc.textBetween(from, to, '\n', '\n');
              return text ? { from, to, text } : null;
            });
          } catch {
            return null;
          }
        },
        replaceRangeMultiline: (from: number, to: number, text: string) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return;
          // Like replaceRange, this flows through onChange to keep the store in
          // sync — but \n is materialized as hardbreak nodes so multi-line
          // results render as real line breaks instead of literal newlines.
          try {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const { state } = view;
              const { schema } = state;
              const nodes: any[] = [];
              text.split('\n').forEach((line: string, i: number) => {
                if (i > 0) nodes.push(schema.nodes.hardbreak.create());
                if (line) nodes.push(schema.text(line));
              });
              view.dispatch(state.tr.replaceWith(from, to, nodes).scrollIntoView());
            });
          } catch (e) {
            console.error('[MilkdownEditor] replaceRangeMultiline failed:', e);
          }
        },
        tableAction: (action: TableAction) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods) return;
          const { callCommand } = mods.utils;
          const g = mods.gfm;
          const t = mods.proseTables;
          // prosemirror-tables commands operate on the raw view directly.
          const rawCommand = (fn: (state: any, dispatch: any) => boolean) => {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              fn(view.state, view.dispatch);
              view.focus();
            });
          };
          // Compute the caret's row/col index and move it one step in `dir`.
          const moveRowCol = (axis: 'row' | 'col', dir: -1 | 1) => {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              let rect: any;
              try {
                rect = t.selectedRect(view.state);
              } catch {
                return; // caret not inside a table
              }
              const from = axis === 'row' ? rect.top : rect.left;
              const to = from + dir;
              // Row 0 is the header — data rows may only shuffle below it.
              const min = axis === 'row' ? 1 : 0;
              const max = (axis === 'row' ? rect.map.height : rect.map.width) - 1;
              if (from < min || to < min || to > max) return;
              const cmd = axis === 'row' ? g.moveRowCommand : g.moveColCommand;
              editor.action(callCommand(cmd.key, { from, to }));
              view.focus();
            });
          };
          try {
            switch (action) {
              case 'insertTable':
                editor.action(callCommand(g.insertTableCommand.key, { row: 3, col: 3 }));
                break;
              case 'addRowBefore':
                editor.action(callCommand(g.addRowBeforeCommand.key));
                break;
              case 'addRowAfter':
                editor.action(callCommand(g.addRowAfterCommand.key));
                break;
              case 'addColBefore':
                editor.action(callCommand(g.addColBeforeCommand.key));
                break;
              case 'addColAfter':
                editor.action(callCommand(g.addColAfterCommand.key));
                break;
              case 'moveRowUp':
                moveRowCol('row', -1);
                break;
              case 'moveRowDown':
                moveRowCol('row', 1);
                break;
              case 'moveColLeft':
                moveRowCol('col', -1);
                break;
              case 'moveColRight':
                moveRowCol('col', 1);
                break;
              case 'deleteRow':
                rawCommand(t.deleteRow);
                break;
              case 'deleteCol':
                rawCommand(t.deleteColumn);
                break;
              case 'deleteTable':
                rawCommand(t.deleteTable);
                break;
              case 'duplicateRow':
                editor.action((ctx: any) => {
                  const view = ctx.get(mods.core.editorViewCtx);
                  let rect: any;
                  try {
                    rect = t.selectedRect(view.state);
                  } catch {
                    return; // caret not inside a table
                  }
                  if (rect.top === 0) return; // the header row cannot be duplicated
                  const row = rect.table.child(rect.top);
                  let pos = rect.tableStart;
                  for (let i = 0; i <= rect.top; i++) pos += rect.table.child(i).nodeSize;
                  view.dispatch(view.state.tr.insert(pos, row.type.create(row.attrs, row.content, row.marks)));
                  view.focus();
                });
                break;
              case 'clearCell':
                editor.action((ctx: any) => {
                  const view = ctx.get(mods.core.editorViewCtx);
                  const { state } = view;
                  const $head = state.selection.$head;
                  for (let d = $head.depth; d > 0; d--) {
                    const node = $head.node(d);
                    const role = node.type.spec?.tableRole;
                    if (role === 'cell' || role === 'header_cell') {
                      const pos = $head.before(d);
                      const para = state.schema.nodes.paragraph.createAndFill();
                      view.dispatch(state.tr.replaceWith(pos + 1, pos + node.nodeSize - 1, para));
                      break;
                    }
                  }
                  view.focus();
                });
                break;
              case 'copyTableMarkdown':
                editor.action((ctx: any) => {
                  const view = ctx.get(mods.core.editorViewCtx);
                  const $head = view.state.selection.$head;
                  for (let d = $head.depth; d > 0; d--) {
                    const node = $head.node(d);
                    if (node.type.name === 'table' || node.type.spec?.tableRole === 'table') {
                      navigator.clipboard.writeText(tableNodeToMarkdown(node)).catch(() => {});
                      break;
                    }
                  }
                  view.focus();
                });
                break;
              case 'alignLeft':
                editor.action(callCommand(g.setAlignCommand.key, 'left'));
                break;
              case 'alignCenter':
                editor.action(callCommand(g.setAlignCommand.key, 'center'));
                break;
              case 'alignRight':
                editor.action(callCommand(g.setAlignCommand.key, 'right'));
                break;
            }
          } catch (e) {
            console.error('[MilkdownEditor] tableAction failed:', action, e);
          }
        },
        insertTable: (rows: number, cols: number) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods || readOnlyRef.current) return;
          try {
            editor.action(
              mods.utils.callCommand(mods.gfm.insertTableCommand.key, { row: rows, col: cols })
            );
            editor.action((ctx: any) => ctx.get(mods.core.editorViewCtx).focus());
          } catch (e) {
            console.error('[MilkdownEditor] insertTable failed:', e);
          }
        },
        toggleMark: (mark: InlineMark) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods || readOnlyRef.current) return;
          const c = mods.commonmark;
          const cmd =
            mark === 'strong'
              ? c.toggleStrongCommand
              : mark === 'emphasis'
                ? c.toggleEmphasisCommand
                : mark === 'inlineCode'
                  ? c.toggleInlineCodeCommand
                  : mods.gfm.toggleStrikethroughCommand;
          try {
            editor.action(mods.utils.callCommand(cmd.key));
            editor.action((ctx: any) => ctx.get(mods.core.editorViewCtx).focus());
          } catch (e) {
            console.error('[MilkdownEditor] toggleMark failed:', mark, e);
          }
        },
        wrapSelectionHtml: (openTag: string, closeTag: string) => {
          const editor = editorRef.current;
          const mods = modulesRef.current;
          if (!editor || !mods || readOnlyRef.current) return;
          try {
            editor.action((ctx: any) => {
              const view = ctx.get(mods.core.editorViewCtx);
              const { state } = view;
              const { from, to, empty } = state.selection;
              if (empty) return;
              const htmlType = state.schema.nodes.html;
              if (!htmlType) return;
              // Insert the closing tag first so `from` stays valid.
              let tr = state.tr.insert(to, htmlType.create({ value: closeTag }));
              tr = tr.insert(from, htmlType.create({ value: openTag }));
              view.dispatch(tr.scrollIntoView());
              view.focus();
            });
          } catch (e) {
            console.error('[MilkdownEditor] wrapSelectionHtml failed:', e);
          }
        },
      }),
      []
    );

    if (loadError) {
      // Graceful fallback when Milkdown packages are unavailable.
      return (
        <textarea
          className="w-full h-full resize-none border-0 outline-none bg-jb-bg text-jb-text p-4 font-code text-sm leading-relaxed"
          style={{ caretColor: 'var(--jb-accent)' }}
          value={value}
          onChange={(e) => onChangeRef.current(e.target.value)}
          readOnly={readOnly}
          spellCheck={false}
        />
      );
    }

    return (
      <>
        <div
          ref={rootRef}
          className={`milkdown-root h-full w-full bg-jb-bg text-jb-text${
            focusMode && !readOnly ? ' focus-mode' : ''
          }${hoverZoom ? ' hover-zoom' : ''}`}
          onClickCapture={(e) => {
            // Follow links: plain click in preview, Ctrl/Cmd+click while editing.
            const anchor = (e.target as HTMLElement).closest?.('a');
            if (!anchor || !onLinkClickRef.current) return;
            const href = anchor.getAttribute('href');
            if (!href) return;
            if (!readOnlyRef.current && !e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            e.stopPropagation();
            onLinkClickRef.current(href);
          }}
        />
        {lightbox && (
          <ImageLightbox
            src={lightbox.src}
            alt={lightbox.alt}
            onClose={() => setLightbox(null)}
          />
        )}
      </>
    );
  }
);

MilkdownEditor.displayName = 'MilkdownEditor';

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { FileWarning, Plus, RefreshCw, Save } from 'lucide-react';
import { toast } from 'sonner';
import type { OpenFile } from '../../../shared/types';
import { useEditorStore } from '../../stores/editorStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { extOf } from '../../lib/fileKind';

/**
 * Excel workbook viewer/editor (xlsx / xls / ods; xlsm opens read-only so
 * macros are never stripped by a save).
 *
 * The file is binary, so it bypasses the text-based tab.content pipeline:
 * bytes are loaded here via readFileBase64 and written back with
 * writeFileBase64. Ctrl+S is forwarded from App via the "supermd:excel-save"
 * custom event; auto-save follows the same setting as text files.
 *
 * Editing is value-based — cells are shown as formatted text and written
 * back as text/numbers. Formulas and styling are not preserved on save.
 */

export const EXCEL_SAVE_EVENT = 'supermd:excel-save';

const EXCEL_ROW_LIMIT = 500;

interface SheetData {
  name: string;
  rows: string[][];
}

/** 0-based column index → spreadsheet letters (A, B, …, Z, AA, …). */
function colLetter(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Restore plain numbers on save so Excel doesn't flag them as text. */
function cellValue(text: string): string | number {
  if (text !== '' && /^-?\d+(\.\d+)?$/.test(text) && text.length < 16) {
    return Number(text);
  }
  return text;
}

export default function ExcelView({ tab }: { tab: OpenFile }) {
  const markDirty = useEditorStore((s) => s.markDirty);
  const autoSave = useSettingsStore((s) => s.autoSave);

  const [sheets, setSheets] = useState<SheetData[] | null>(null);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ r: number; c: number } | null>(null);

  const ext = extOf(tab.name);
  // Saving an .xlsm through SheetJS would silently drop its macros.
  const canEdit = ext !== 'xlsm';

  // ---- Load workbook bytes and flatten every sheet to a string grid ----
  useEffect(() => {
    let alive = true;
    setSheets(null);
    setError(null);
    setActive(0);
    setEditing(null);
    window.api.fs
      .readFileBase64(tab.path)
      .then((b64) => {
        if (!alive) return;
        const wb = XLSX.read(b64, { type: 'base64' });
        const parsed: SheetData[] = wb.SheetNames.map((name) => {
          const raw = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
            header: 1,
            raw: false,
            defval: '',
          });
          return {
            name,
            rows: raw.map((r) => r.map((c) => (c == null ? '' : String(c)))),
          };
        });
        setSheets(parsed.length > 0 ? parsed : [{ name: 'Sheet1', rows: [['']] }]);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [tab.path]);

  const sheet = sheets?.[active] ?? null;
  const maxCols = useMemo(
    () => (sheet ? Math.max(1, ...sheet.rows.map((r) => r.length), 1) : 1),
    [sheet]
  );
  const shownRows = sheet ? sheet.rows.slice(0, EXCEL_ROW_LIMIT) : [];
  const truncated = sheet ? sheet.rows.length > EXCEL_ROW_LIMIT : false;

  // ---- Cell / row / column edits ----
  const commitCell = useCallback(
    (r: number, c: number, value: string) => {
      setSheets((prev) => {
        if (!prev) return prev;
        const cur = prev[active];
        if ((cur.rows[r]?.[c] ?? '') === value) return prev;
        const rows = cur.rows.map((row, ri) => {
          if (ri !== r) return row;
          const next = [...row];
          while (next.length <= c) next.push('');
          next[c] = value;
          return next;
        });
        markDirty(tab.path, true);
        return prev.map((s, i) => (i === active ? { ...s, rows } : s));
      });
    },
    [active, markDirty, tab.path]
  );

  const addRow = useCallback(() => {
    setSheets((prev) => {
      if (!prev) return prev;
      const cur = prev[active];
      const cols = Math.max(1, ...cur.rows.map((r) => r.length), 1);
      markDirty(tab.path, true);
      return prev.map((s, i) =>
        i === active ? { ...s, rows: [...s.rows, Array(cols).fill('')] } : s
      );
    });
  }, [active, markDirty, tab.path]);

  const addCol = useCallback(() => {
    setSheets((prev) => {
      if (!prev) return prev;
      markDirty(tab.path, true);
      return prev.map((s, i) =>
        i === active ? { ...s, rows: s.rows.map((r) => [...r, '']) } : s
      );
    });
  }, [active, markDirty, tab.path]);

  // ---- Save: rebuild the workbook from the edited grids ----
  const handleSave = useCallback(async () => {
    if (!sheets || !canEdit || saving) return;
    setSaving(true);
    try {
      const wb = XLSX.utils.book_new();
      for (const s of sheets) {
        const aoa = s.rows.map((row) => row.map(cellValue));
        XLSX.utils.book_append_sheet(
          wb,
          XLSX.utils.aoa_to_sheet(aoa.length > 0 ? aoa : [['']]),
          s.name
        );
      }
      const bookType = ext === 'xls' ? 'biff8' : ext === 'ods' ? 'ods' : 'xlsx';
      const b64 = XLSX.write(wb, { type: 'base64', bookType });
      await window.api.fs.writeFileBase64(tab.path, b64);
      markDirty(tab.path, false);
      toast.success(`"${tab.name}" saved`);
    } catch (err) {
      toast.error('Failed to save workbook', {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  }, [sheets, canEdit, saving, ext, tab.path, tab.name, markDirty]);

  // Ctrl+S is intercepted in App for excel tabs and forwarded as this event.
  useEffect(() => {
    const handler = (e: Event) => {
      if ((e as CustomEvent).detail === tab.path) void handleSave();
    };
    window.addEventListener(EXCEL_SAVE_EVENT, handler);
    return () => window.removeEventListener(EXCEL_SAVE_EVENT, handler);
  }, [tab.path, handleSave]);

  // Auto-save after the same idle delay text tabs use.
  useEffect(() => {
    if (!autoSave || !tab.isDirty || !canEdit || !sheets) return;
    const timer = window.setTimeout(() => void handleSave(), 1500);
    return () => window.clearTimeout(timer);
  }, [autoSave, tab.isDirty, canEdit, sheets, handleSave]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2 text-jb-text-dim">
        <FileWarning size={24} className="text-jb-red opacity-60" />
        <span className="text-xs">Failed to open workbook</span>
        <span className="text-2xs font-code">{error}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center gap-1 px-2 h-7 border-b border-jb-border bg-jb-bg-dark flex-shrink-0 select-none">
        <span className="text-2xs text-jb-text-dim mr-1 uppercase font-semibold tracking-wider">
          {ext || 'excel'}
        </span>
        {canEdit ? (
          <>
            <button
              onClick={() => void handleSave()}
              disabled={!tab.isDirty || saving}
              title="Save workbook (Ctrl+S) — values only, formulas/styles are not kept"
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs transition-colors ${
                tab.isDirty
                  ? 'bg-jb-accent/20 text-jb-accent hover:bg-jb-accent/30'
                  : 'text-jb-text-dim'
              }`}
            >
              {saving ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />}
              {tab.isDirty ? 'Save' : 'Saved'}
            </button>
            <div className="w-px h-3.5 bg-jb-border mx-0.5" />
            <button
              onClick={addRow}
              title="Append an empty row"
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
            >
              <Plus size={11} />Row
            </button>
            <button
              onClick={addCol}
              title="Append an empty column"
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
            >
              <Plus size={11} />Col
            </button>
          </>
        ) : (
          <span className="text-2xs text-jb-orange">read-only (macro workbook)</span>
        )}
        <div className="flex-1" />
        {sheet && (
          <span className="text-2xs text-jb-text-dim">
            {sheet.rows.length} rows × {maxCols} cols
          </span>
        )}
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-auto">
        {!sheets ? (
          <div className="flex items-center justify-center h-full gap-2 text-xs text-jb-text-dim">
            <RefreshCw size={13} className="animate-spin" />Loading…
          </div>
        ) : (
          <>
            <table className="border-collapse text-xs font-code">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="bg-jb-bg-dark border border-jb-border px-2 py-1 text-jb-text-dim font-normal text-2xs" />
                  {Array.from({ length: maxCols }, (_, c) => (
                    <th
                      key={c}
                      className="bg-jb-bg-dark border border-jb-border px-2 py-1 text-jb-text-dim font-semibold text-center min-w-[64px]"
                    >
                      {colLetter(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row, r) => (
                  <tr key={r} className="hover:bg-jb-bg-light">
                    <td className="border border-jb-border px-2 py-0.5 text-jb-text-dim text-2xs text-right select-none bg-jb-bg-dark">
                      {r + 1}
                    </td>
                    {Array.from({ length: maxCols }, (_, c) => {
                      const isEditing = editing?.r === r && editing?.c === c;
                      return (
                        <td
                          key={c}
                          onDoubleClick={canEdit ? () => setEditing({ r, c }) : undefined}
                          className={`border border-jb-border text-jb-text whitespace-nowrap max-w-[400px] overflow-hidden text-ellipsis ${
                            isEditing ? 'p-0' : 'px-2 py-0.5'
                          } ${canEdit ? 'cursor-cell' : ''}`}
                          title={canEdit && !isEditing ? 'Double-click to edit' : undefined}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              defaultValue={row[c] ?? ''}
                              spellCheck={false}
                              className="w-full min-w-[64px] px-2 py-0.5 bg-jb-bg-light text-jb-text outline outline-1 outline-jb-accent text-xs font-code"
                              onFocus={(e) => e.currentTarget.select()}
                              onBlur={(e) => {
                                commitCell(r, c, e.currentTarget.value);
                                setEditing(null);
                              }}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === 'Enter') {
                                  commitCell(r, c, e.currentTarget.value);
                                  setEditing(r + 1 < shownRows.length ? { r: r + 1, c } : null);
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  commitCell(r, c, e.currentTarget.value);
                                  setEditing(c + 1 < maxCols ? { r, c: c + 1 } : null);
                                } else if (e.key === 'Escape') {
                                  setEditing(null);
                                }
                              }}
                            />
                          ) : (
                            row[c] ?? ''
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {truncated && (
              <div className="p-2 text-2xs text-jb-text-dim">
                Showing first {EXCEL_ROW_LIMIT} of {sheet?.rows.length} rows — the rest is kept
                intact when saving.
              </div>
            )}
          </>
        )}
      </div>

      {/* Sheet tabs */}
      {sheets && sheets.length > 0 && (
        <div className="flex items-center gap-0.5 px-2 h-7 border-t border-jb-border bg-jb-bg-dark flex-shrink-0 overflow-x-auto select-none">
          {sheets.map((s, i) => (
            <button
              key={`${s.name}-${i}`}
              onClick={() => {
                setActive(i);
                setEditing(null);
              }}
              className={`px-2 py-0.5 rounded-t text-2xs whitespace-nowrap transition-colors ${
                i === active
                  ? 'bg-jb-accent/20 text-jb-accent font-semibold'
                  : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

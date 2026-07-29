import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  GitMerge,
  Loader2,
  AlertTriangle,
  FileText,
  Check,
  ArrowLeft,
  Pencil,
} from 'lucide-react';
import type { ConflictFile, MergeConflictState } from '../../../shared/types';

interface MergeConflictModalProps {
  repoPath: string;
  /** Conflict state captured when the merge failed (list is refreshed live afterwards). */
  initialState: MergeConflictState;
  /** `completed` is true when the merge commit was created (or all conflicts resolved). */
  onClose: (completed: boolean) => void;
}

/** Badge colours per conflict kind — content conflicts are the "normal" case. */
function kindBadge(kind: string) {
  const cls =
    kind === 'content'
      ? 'bg-jb-yellow/20 text-jb-yellow'
      : kind === 'add/add'
        ? 'bg-jb-purple/20 text-jb-purple'
        : 'bg-jb-red/20 text-jb-red';
  return (
    <span className={`px-1.5 py-0.5 rounded text-2xs whitespace-nowrap flex-shrink-0 ${cls}`}>
      {kind}
    </span>
  );
}

// ---------- Conflict-marker parsing ----------

type Segment =
  | { type: 'context'; lines: string[] }
  | { type: 'conflict'; ours: string[]; theirs: string[]; base: string[] | null };

type Choice = 'none' | 'ours' | 'theirs' | 'both' | 'custom';

interface BlockResolution {
  choice: Choice;
  /** Lines this block contributes to the final file (valid when choice !== 'none'). */
  text: string[];
}

/**
 * Split working-tree content with git conflict markers into context and
 * conflict segments. Returns null when the file contains no markers (delete
 * conflicts, binary files …) — the caller falls back to plain text editing.
 */
function parseConflictText(text: string): { segments: Segment[]; endsWithNewline: boolean } | null {
  const endsWithNewline = text.endsWith('\n');
  const lines = (endsWithNewline ? text.slice(0, -1) : text).split('\n');
  const segments: Segment[] = [];
  let ctx: string[] = [];
  let found = false;
  let i = 0;
  while (i < lines.length) {
    if (lines[i].startsWith('<<<<<<<')) {
      const ours: string[] = [];
      const theirs: string[] = [];
      let base: string[] | null = null;
      let mode: 'ours' | 'base' | 'theirs' = 'ours';
      let closed = false;
      let j = i + 1;
      for (; j < lines.length; j++) {
        const l = lines[j];
        if (mode === 'ours' && l.startsWith('|||||||')) {
          base = [];
          mode = 'base';
        } else if (mode !== 'theirs' && l === '=======') {
          mode = 'theirs';
        } else if (mode === 'theirs' && l.startsWith('>>>>>>>')) {
          closed = true;
          break;
        } else if (mode === 'ours') ours.push(l);
        else if (mode === 'base') base!.push(l);
        else theirs.push(l);
      }
      if (closed) {
        if (ctx.length) {
          segments.push({ type: 'context', lines: ctx });
          ctx = [];
        }
        segments.push({ type: 'conflict', ours, theirs, base });
        found = true;
        i = j + 1;
        continue;
      }
    }
    ctx.push(lines[i]);
    i++;
  }
  if (ctx.length) segments.push({ type: 'context', lines: ctx });
  if (!found) return null;
  return { segments, endsWithNewline };
}

/** Rebuild the file: resolved blocks contribute their lines, unresolved ones their markers. */
function assembleText(
  segments: Segment[],
  resolutions: BlockResolution[],
  endsWithNewline: boolean,
  oursLabel: string,
  theirsLabel: string
): string {
  const out: string[] = [];
  let ci = 0;
  for (const seg of segments) {
    if (seg.type === 'context') {
      out.push(...seg.lines);
    } else {
      const r = resolutions[ci++];
      if (r && r.choice !== 'none') {
        out.push(...r.text);
      } else {
        // Keep the original markers so the text stays re-parseable.
        out.push(`<<<<<<< ${oursLabel}`, ...seg.ours, '=======', ...seg.theirs, `>>>>>>> ${theirsLabel}`);
      }
    }
  }
  return out.join('\n') + (endsWithNewline ? '\n' : '');
}

/**
 * JetBrains-style merge conflict resolver. Screen 1 lists every conflicted
 * file with Accept Yours / Accept Theirs / Merge… actions; screen 2 resolves
 * conflicts BLOCK BY BLOCK — each conflict hunk can take yours, theirs, both,
 * or hand-edited lines. The merge stays in progress until Complete Merge or
 * Abort Merge.
 */
export default function MergeConflictModal({
  repoPath,
  initialState,
  onClose,
}: MergeConflictModalProps) {
  const [state, setState] = useState<MergeConflictState>(initialState);
  const [busy, setBusy] = useState<string | null>(null); // relativePath or '@merge'
  const [error, setError] = useState<string | null>(null);
  // Merge editor screen (null = list screen)
  const [editing, setEditing] = useState<ConflictFile | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [resolutions, setResolutions] = useState<BlockResolution[]>([]);
  const [endsWithNewline, setEndsWithNewline] = useState(true);
  // 'blocks' = hunk-by-hunk resolver, 'text' = whole-file textarea fallback
  const [editorMode, setEditorMode] = useState<'blocks' | 'text'>('blocks');
  const [result, setResult] = useState('');
  // Index of the block currently being hand-edited (+ its draft)
  const [editingBlock, setEditingBlock] = useState<number | null>(null);
  const [blockDraft, setBlockDraft] = useState('');

  const refresh = useCallback(async () => {
    try {
      const next = await window.api.git.conflictState(repoPath);
      setState(next);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    }
  }, [repoPath]);

  // Esc goes back from the merge editor, or closes the dialog from the list.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (editingBlock !== null) setEditingBlock(null);
      else if (editing) setEditing(null);
      else onClose(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [busy, editing, editingBlock, onClose]);

  const acceptSide = async (file: ConflictFile, side: 'ours' | 'theirs') => {
    setBusy(file.relativePath);
    setError(null);
    try {
      await window.api.git.conflictResolve(repoPath, file.relativePath, side);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const openEditor = async (file: ConflictFile) => {
    setBusy(file.relativePath);
    setError(null);
    try {
      const v = await window.api.git.conflictVersions(repoPath, file.relativePath);
      const parsed = parseConflictText(v.merged);
      if (parsed) {
        setSegments(parsed.segments);
        setEndsWithNewline(parsed.endsWithNewline);
        setResolutions(
          parsed.segments
            .filter((s) => s.type === 'conflict')
            .map(() => ({ choice: 'none' as Choice, text: [] }))
        );
        setEditorMode('blocks');
      } else {
        // No markers (delete / add-add without common lines …) — plain text editing.
        setSegments([]);
        setResolutions([]);
        setEditorMode('text');
      }
      setResult(v.merged);
      setEditingBlock(null);
      setEditing(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  // ----- Block-level actions -----

  const resolveBlock = (idx: number, choice: Choice, seg: Extract<Segment, { type: 'conflict' }>) => {
    setResolutions((prev) => {
      const next = [...prev];
      if (choice === 'ours') next[idx] = { choice, text: [...seg.ours] };
      else if (choice === 'theirs') next[idx] = { choice, text: [...seg.theirs] };
      else if (choice === 'both') next[idx] = { choice, text: [...seg.ours, ...seg.theirs] };
      else if (choice === 'none') next[idx] = { choice, text: [] };
      return next;
    });
  };

  const startBlockEdit = (idx: number, seg: Extract<Segment, { type: 'conflict' }>) => {
    const current = resolutions[idx];
    const initial =
      current && current.choice !== 'none'
        ? current.text
        : [...seg.ours, ...seg.theirs];
    setBlockDraft(initial.join('\n'));
    setEditingBlock(idx);
  };

  const applyBlockEdit = () => {
    if (editingBlock === null) return;
    setResolutions((prev) => {
      const next = [...prev];
      next[editingBlock] = { choice: 'custom', text: blockDraft.split('\n') };
      return next;
    });
    setEditingBlock(null);
  };

  const conflictCount = resolutions.length;
  const resolvedCount = resolutions.filter((r) => r.choice !== 'none').length;
  const allBlocksResolved = conflictCount > 0 && resolvedCount === conflictCount;
  const textHasMarkers = /^<{7}/m.test(result);

  const switchEditorMode = (mode: 'blocks' | 'text') => {
    if (mode === editorMode || !editing) return;
    if (mode === 'text') {
      // Blocks → text: materialise current progress (unresolved keep markers).
      setResult(
        segments.length
          ? assembleText(segments, resolutions, endsWithNewline, state.oursLabel, state.theirsLabel)
          : result
      );
      setEditorMode('text');
    } else {
      // Text → blocks: re-parse whatever the user typed.
      const parsed = parseConflictText(result);
      if (!parsed) {
        setError('No conflict markers left in the text — save it, or keep editing as text.');
        return;
      }
      setSegments(parsed.segments);
      setEndsWithNewline(parsed.endsWithNewline);
      setResolutions(
        parsed.segments
          .filter((s) => s.type === 'conflict')
          .map(() => ({ choice: 'none' as Choice, text: [] }))
      );
      setEditorMode('blocks');
    }
    setEditingBlock(null);
  };

  const saveResolved = async () => {
    if (!editing) return;
    const content =
      editorMode === 'blocks'
        ? assembleText(segments, resolutions, endsWithNewline, state.oursLabel, state.theirsLabel)
        : result;
    setBusy(editing.relativePath);
    setError(null);
    try {
      await window.api.git.conflictSave(repoPath, editing.relativePath, content);
      setEditing(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const completeMerge = async () => {
    setBusy('@merge');
    setError(null);
    try {
      await window.api.git.mergeComplete(repoPath);
      onClose(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const abortMerge = async () => {
    const ok = await window.api.dialog.confirm({
      message: 'Abort the merge?',
      detail:
        'All conflict resolutions are discarded and the branch returns to its pre-merge state.',
      confirmLabel: 'Abort Merge',
      danger: true,
    });
    if (!ok) return;
    setBusy('@merge');
    setError(null);
    try {
      await window.api.git.mergeAbort(repoPath);
      onClose(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const allResolved = state.files.length === 0;
  const anyBusy = busy !== null;

  // ---------- Editor screen: block-by-block resolver ----------

  const codeLines = (lines: string[], cls: string) => (
    <pre className={`m-0 px-2 py-1 text-2xs leading-relaxed font-mono whitespace-pre-wrap break-all ${cls}`}>
      {lines.length ? lines.join('\n') : <span className="italic opacity-50">(no lines — this side is empty)</span>}
    </pre>
  );

  const blockBtn = (label: string, onClick: () => void, cls: string, title: string) => (
    <button
      onClick={onClick}
      disabled={anyBusy}
      title={title}
      className={`px-1.5 py-0.5 rounded border text-2xs transition-colors disabled:opacity-50 ${cls}`}
    >
      {label}
    </button>
  );

  const renderConflictBlock = (
    seg: Extract<Segment, { type: 'conflict' }>,
    conflictIdx: number
  ) => {
    const r = resolutions[conflictIdx];
    const resolved = r && r.choice !== 'none';

    if (editingBlock === conflictIdx) {
      return (
        <div key={`c${conflictIdx}`} className="border-y border-jb-accent/50 bg-jb-bg-light/30">
          <div className="flex items-center gap-2 px-2 py-1 text-2xs text-jb-text-dim">
            <Pencil size={10} />
            Editing conflict #{conflictIdx + 1} — combine the lines by hand
            <span className="flex-1" />
            <button
              onClick={applyBlockEdit}
              className="px-1.5 py-0.5 rounded bg-jb-accent text-white hover:bg-jb-accent/80 transition-colors"
            >
              Apply
            </button>
            <button
              onClick={() => setEditingBlock(null)}
              className="px-1.5 py-0.5 rounded border border-jb-border text-jb-text-dim hover:text-jb-text transition-colors"
            >
              Cancel
            </button>
          </div>
          <textarea
            value={blockDraft}
            onChange={(e) => setBlockDraft(e.target.value)}
            spellCheck={false}
            rows={Math.min(14, Math.max(3, blockDraft.split('\n').length + 1))}
            className="w-full resize-y p-2 text-2xs leading-relaxed font-mono bg-jb-bg text-jb-text outline-none border-t border-jb-border"
          />
        </div>
      );
    }

    if (resolved) {
      const label =
        r.choice === 'ours'
          ? `Yours (${state.oursLabel})`
          : r.choice === 'theirs'
            ? `Theirs (${state.theirsLabel})`
            : r.choice === 'both'
              ? 'Both sides'
              : 'Edited by hand';
      return (
        <div key={`c${conflictIdx}`} className="border-l-2 border-l-jb-green bg-jb-green/5">
          <div className="flex items-center gap-1.5 px-2 py-0.5 text-2xs text-jb-green">
            <Check size={10} />
            #{conflictIdx + 1} resolved — {label}
            <span className="flex-1" />
            {blockBtn(
              'Undo',
              () => resolveBlock(conflictIdx, 'none', seg),
              'border-jb-border text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light',
              'Unresolve this block and choose again'
            )}
          </div>
          {codeLines(r.text, 'text-jb-text bg-jb-bg/40')}
        </div>
      );
    }

    return (
      <div key={`c${conflictIdx}`} className="border-y border-jb-red/40">
        {/* Block toolbar */}
        <div className="flex items-center gap-1 px-2 py-1 bg-jb-red/10">
          <AlertTriangle size={10} className="text-jb-red flex-shrink-0" />
          <span className="text-2xs text-jb-red font-semibold mr-1">
            Conflict #{conflictIdx + 1}
          </span>
          {blockBtn(
            'Accept Yours',
            () => resolveBlock(conflictIdx, 'ours', seg),
            'border-jb-accent/40 text-jb-accent hover:bg-jb-accent/15',
            `Take only your lines (${state.oursLabel}) for this block`
          )}
          {blockBtn(
            'Accept Theirs',
            () => resolveBlock(conflictIdx, 'theirs', seg),
            'border-jb-green/40 text-jb-green hover:bg-jb-green/15',
            `Take only the incoming lines (${state.theirsLabel}) for this block`
          )}
          {blockBtn(
            'Both',
            () => resolveBlock(conflictIdx, 'both', seg),
            'border-jb-purple/40 text-jb-purple hover:bg-jb-purple/15',
            'Keep both: your lines first, then theirs'
          )}
          {blockBtn(
            'Edit…',
            () => startBlockEdit(conflictIdx, seg),
            'border-jb-border text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light',
            'Combine the lines of this block by hand'
          )}
        </div>
        {/* Yours */}
        <div className="border-l-2 border-l-jb-accent">
          <div className="px-2 pt-0.5 text-2xs text-jb-accent/90 font-semibold">
            Yours · {state.oursLabel}
          </div>
          {codeLines(seg.ours, 'text-jb-text bg-jb-accent/10')}
        </div>
        {/* Theirs */}
        <div className="border-l-2 border-l-jb-green">
          <div className="px-2 pt-0.5 text-2xs text-jb-green/90 font-semibold">
            Theirs · {state.theirsLabel}
          </div>
          {codeLines(seg.theirs, 'text-jb-text bg-jb-green/10')}
        </div>
      </div>
    );
  };

  const renderSegments = () => {
    let conflictIdx = -1;
    return segments.map((seg) => {
      if (seg.type === 'context') {
        return codeLines(seg.lines, 'text-jb-text-dim bg-transparent');
      }
      conflictIdx++;
      return renderConflictBlock(seg, conflictIdx);
    }).map((node, i) => <React.Fragment key={i}>{node}</React.Fragment>);
  };

  const editorScreen = editing && (
    <>
      {/* Editor header */}
      <div className="flex items-center gap-2 px-3 h-9 border-b border-jb-border flex-shrink-0">
        <button
          onClick={() => setEditing(null)}
          disabled={anyBusy}
          className="flex items-center gap-1 text-xs text-jb-text-dim hover:text-jb-text transition-colors disabled:opacity-50"
        >
          <ArrowLeft size={13} /> Back
        </button>
        <FileText size={13} className="text-jb-text-dim flex-shrink-0 ml-1" />
        <span className="text-xs font-semibold text-jb-text truncate flex-1">
          {editing.relativePath}
        </span>
        {kindBadge(editing.kind)}
        {/* Blocks / Text mode toggle */}
        <div className="flex rounded border border-jb-border overflow-hidden flex-shrink-0">
          {(['blocks', 'text'] as const).map((m) => (
            <button
              key={m}
              onClick={() => switchEditorMode(m)}
              disabled={anyBusy}
              className={`px-2 py-0.5 text-2xs transition-colors disabled:opacity-50 ${
                editorMode === m
                  ? 'bg-jb-accent text-white'
                  : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
              }`}
            >
              {m === 'blocks' ? 'Conflicts' : 'Text'}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      {editorMode === 'blocks' ? (
        <div className="flex-1 min-h-0 overflow-auto bg-jb-bg/40">{renderSegments()}</div>
      ) : (
        <textarea
          value={result}
          onChange={(e) => setResult(e.target.value)}
          spellCheck={false}
          className="flex-1 min-h-0 resize-none p-2 text-2xs leading-relaxed font-mono bg-jb-bg text-jb-text outline-none"
        />
      )}

      {/* Editor footer */}
      <div className="flex items-center gap-2 px-3 py-2 border-t border-jb-border flex-shrink-0">
        {editorMode === 'blocks' ? (
          <span
            className={`text-2xs ${allBlocksResolved ? 'text-jb-green' : 'text-jb-text-dim'}`}
          >
            {resolvedCount} / {conflictCount} conflict{conflictCount === 1 ? '' : 's'} resolved
          </span>
        ) : (
          textHasMarkers && (
            <span className="flex items-center gap-1 text-2xs text-jb-yellow">
              <AlertTriangle size={10} /> Conflict markers still present in the text
            </span>
          )
        )}
        <span className="flex-1" />
        <button
          onClick={saveResolved}
          disabled={
            anyBusy ||
            (editorMode === 'blocks' ? !allBlocksResolved : textHasMarkers)
          }
          title={
            editorMode === 'blocks' && !allBlocksResolved
              ? 'Resolve every conflict block first'
              : editorMode === 'text' && textHasMarkers
                ? 'Remove the <<<<<<< / ======= / >>>>>>> markers first'
                : 'Write the merged file and mark it resolved'
          }
          className="flex items-center gap-1.5 px-3 py-1 rounded bg-jb-accent text-white text-xs hover:bg-jb-accent/80 transition-colors disabled:opacity-40"
        >
          {busy === editing.relativePath ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Check size={12} />
          )}
          Save &amp; Mark Resolved
        </button>
      </div>
    </>
  );

  // ---------- Conflict list screen ----------

  const listScreen = !editing && (
    <>
      <div className="px-3 pt-2.5 flex-shrink-0">
        {allResolved ? (
          <p className="text-xs text-jb-green flex items-center gap-1.5">
            <Check size={13} /> All conflicts resolved — complete the merge to
            create the merge commit.
          </p>
        ) : (
          <p className="text-xs text-jb-text">
            {state.files.length} file{state.files.length === 1 ? '' : 's'} with
            conflicts. Accept one side, or open the merge view to resolve each
            conflict block.
          </p>
        )}
      </div>

      <div className="mx-3 mt-2 mb-1 flex-1 min-h-0 overflow-y-auto rounded border border-jb-border bg-jb-bg/60">
        {state.files.map((f) => (
          <div
            key={f.relativePath}
            className="flex items-center gap-2 px-2 py-1.5 border-b border-jb-border/40 last:border-b-0 hover:bg-jb-bg-light/50 transition-colors"
          >
            <FileText size={12} className="flex-shrink-0 text-jb-text-dim opacity-70" />
            <span className="flex-1 min-w-0 truncate text-xs text-jb-text" title={f.relativePath}>
              {f.relativePath}
            </span>
            {kindBadge(f.kind)}
            {busy === f.relativePath ? (
              <Loader2 size={13} className="animate-spin text-jb-accent flex-shrink-0" />
            ) : (
              <span className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={() => acceptSide(f, 'ours')}
                  disabled={anyBusy}
                  className="px-1.5 py-0.5 rounded border border-jb-accent/40 text-2xs text-jb-accent hover:bg-jb-accent/15 transition-colors disabled:opacity-50"
                  title={
                    f.hasOurs
                      ? `Keep your version (${state.oursLabel}) for the WHOLE file`
                      : 'Your side deleted this file — accepting removes it'
                  }
                >
                  Accept Yours
                </button>
                <button
                  onClick={() => acceptSide(f, 'theirs')}
                  disabled={anyBusy}
                  className="px-1.5 py-0.5 rounded border border-jb-green/40 text-2xs text-jb-green hover:bg-jb-green/15 transition-colors disabled:opacity-50"
                  title={
                    f.hasTheirs
                      ? `Take the incoming version (${state.theirsLabel}) for the WHOLE file`
                      : 'Their side deleted this file — accepting removes it'
                  }
                >
                  Accept Theirs
                </button>
                <button
                  onClick={() => openEditor(f)}
                  disabled={anyBusy}
                  className="px-1.5 py-0.5 rounded border border-jb-border text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors disabled:opacity-50"
                  title="Resolve the conflicts inside this file block by block"
                >
                  Merge…
                </button>
              </span>
            )}
          </div>
        ))}
        {allResolved && (
          <div className="flex items-center justify-center py-6 text-2xs text-jb-text-dim">
            Nothing left to resolve.
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center gap-2 px-3 py-2 border-t border-jb-border flex-shrink-0">
        <button
          onClick={abortMerge}
          disabled={anyBusy || !state.inMerge}
          className="px-2.5 py-1 rounded border border-jb-red/40 text-2xs text-jb-red hover:bg-jb-red/10 transition-colors disabled:opacity-50"
          title="Cancel the merge entirely and return to the pre-merge state"
        >
          Abort Merge
        </button>
        <span className="flex-1" />
        <button
          onClick={() => onClose(false)}
          disabled={anyBusy}
          className="px-2.5 py-1 rounded border border-jb-border text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors disabled:opacity-50"
          title="Close this dialog — the merge stays in progress and can be resumed from the Git panel"
        >
          Resolve Later
        </button>
        <button
          onClick={completeMerge}
          disabled={anyBusy || !allResolved}
          className="flex items-center gap-1.5 px-3 py-1 rounded bg-jb-green text-white text-xs hover:bg-jb-green/80 transition-colors disabled:opacity-40"
          title={allResolved ? 'Create the merge commit' : 'Resolve every conflict first'}
        >
          {busy === '@merge' ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Check size={12} />
          )}
          Complete Merge
        </button>
      </div>
    </>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={() => !anyBusy && !editing && onClose(false)}
    >
      <div
        className={`bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl flex flex-col overflow-hidden max-h-[88vh] ${
          editing ? 'w-[900px] max-w-[96vw] h-[82vh]' : 'w-[640px] max-w-[94vw]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Shared header (list screen only — editor has its own) */}
        {!editing && (
          <div className="flex items-center justify-between px-3 h-9 border-b border-jb-border flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <GitMerge size={14} className="text-jb-red flex-shrink-0" />
              <span className="text-xs font-semibold text-jb-text truncate">
                Resolve Conflicts
              </span>
              <span className="text-2xs text-jb-text-dim truncate">
                merging <span className="text-jb-green">{state.theirsLabel}</span> into{' '}
                <span className="text-jb-accent">{state.oursLabel}</span>
              </span>
            </div>
            <button
              onClick={() => onClose(false)}
              disabled={anyBusy}
              className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors disabled:opacity-50"
              title="Resolve later (Esc)"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {editorScreen}
        {listScreen}

        {error && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 border-t border-jb-red/30 bg-jb-red/10 text-2xs text-jb-red flex-shrink-0">
            <AlertTriangle size={11} className="flex-shrink-0" />
            <span className="truncate" title={error}>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}

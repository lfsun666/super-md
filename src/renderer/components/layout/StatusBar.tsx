import React, { useMemo, useState, useRef, useEffect } from 'react';
import { GitBranch, ArrowUp, ArrowDown, FolderOpen, Clock } from 'lucide-react';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useGitStore } from '../../stores/gitStore';
import { useEditorStore } from '../../stores/editorStore';
import NotificationCenter from './NotificationCenter';

const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/g;

interface TextStats {
  words: number;
  cjkChars: number;
  latinWords: number;
  chars: number;
  charsWithSpaces: number;
  lines: number;
  paragraphs: number;
  /** Estimated reading time in minutes (CJK 300 chars/min, latin 200 words/min). */
  readingMin: number;
}

/** Count words: CJK characters count 1 each, latin/number runs count 1 per run. */
function countStats(text: string): TextStats {
  const cjkChars = text.match(CJK_RE)?.length ?? 0;
  const latinWords = text.replace(CJK_RE, ' ').match(/[A-Za-z0-9_'-]+/g)?.length ?? 0;
  const lines = text ? text.split('\n').length : 0;
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
  return {
    words: cjkChars + latinWords,
    cjkChars,
    latinWords,
    chars: text.replace(/\s/g, '').length,
    charsWithSpaces: text.length,
    lines,
    paragraphs,
    readingMin: cjkChars / 300 + latinWords / 200,
  };
}

function formatReadingTime(min: number): string {
  if (min < 1) return '< 1 min';
  return `~ ${Math.round(min)} min`;
}

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-6 px-3 py-1">
      <span className="text-jb-text-dim">{label}</span>
      <span className="tabular-nums text-jb-text">{value}</span>
    </div>
  );
}

/** Word count segment with a click-to-open detail popover. */
function WordCountStat() {
  const activeContent = useEditorStore(
    (s) => s.openTabs.find((t) => t.path === s.activePath)?.content ?? ''
  );
  const selectionText = useEditorStore((s) => s.selectionText);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => countStats(activeContent), [activeContent]);
  const selStats = useMemo(
    () => (selectionText ? countStats(selectionText) : null),
    [selectionText]
  );

  // Close the popover on any outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 tabular-nums opacity-80 hover:opacity-100 transition-opacity"
        title="Click for detailed statistics"
      >
        {selStats ? (
          <span className="px-1.5 rounded bg-white/20">
            {selStats.words} words selected
          </span>
        ) : (
          <span>
            {stats.words} words · {stats.chars} chars
          </span>
        )}
        <span className="flex items-center gap-0.5 opacity-80">
          <Clock size={9} />
          {formatReadingTime(stats.readingMin)}
        </span>
      </button>

      {open && (
        <div className="absolute bottom-full right-0 mb-1.5 w-60 py-1.5 rounded-md border border-jb-border bg-jb-bg-dark text-jb-text text-2xs shadow-xl jb-pop z-50">
          {selStats && (
            <>
              <div className="px-3 pb-1 pt-0.5 text-jb-text-dim font-semibold uppercase tracking-wider text-[10px]">
                Selection
              </div>
              <StatRow label="Words" value={selStats.words} />
              <StatRow label="Characters" value={selStats.chars} />
              <StatRow label="CJK characters" value={selStats.cjkChars} />
              <StatRow label="Latin words" value={selStats.latinWords} />
              <div className="my-1 border-t border-jb-border" />
            </>
          )}
          <div className="px-3 pb-1 pt-0.5 text-jb-text-dim font-semibold uppercase tracking-wider text-[10px]">
            Document
          </div>
          <StatRow label="Words" value={stats.words} />
          <StatRow label="Characters" value={stats.chars} />
          <StatRow label="Characters (with spaces)" value={stats.charsWithSpaces} />
          <StatRow label="CJK characters" value={stats.cjkChars} />
          <StatRow label="Latin words" value={stats.latinWords} />
          <StatRow label="Lines" value={stats.lines} />
          <StatRow label="Paragraphs" value={stats.paragraphs} />
          <StatRow label="Reading time" value={formatReadingTime(stats.readingMin)} />
        </div>
      )}
    </div>
  );
}

export default function StatusBar() {
  const { repoPath, repoName, isRepo } = useWorkspaceStore();
  const currentBranch = useGitStore((s) => s.currentBranch);
  const aheadBehind = useGitStore((s) => s.aheadBehind);
  const cursorPos = useEditorStore((s) => s.cursorPos);
  const activePath = useEditorStore((s) => s.activePath);

  return (
    <div className="flex items-center justify-between h-6 px-3 bg-jb-accent text-white text-2xs font-ui select-none">
      {/* Left section */}
      <div className="flex items-center gap-3">
        {repoPath ? (
          <>
            <FolderOpen size={11} className="opacity-70" />
            <span className="opacity-90">{repoName}</span>
            {isRepo && (
              <span className="flex items-center gap-0.5 opacity-70">
                <GitBranch size={10} />
                <span>{currentBranch}</span>
              </span>
            )}
          </>
        ) : (
          <span className="opacity-70">No folder opened</span>
        )}
      </div>

      {/* Right section */}
      <div className="flex items-center gap-3">
        {isRepo && (
          <>
            {aheadBehind.ahead > 0 && (
              <span className="flex items-center gap-0.5 opacity-80">
                <ArrowUp size={10} />
                <span>{aheadBehind.ahead}</span>
              </span>
            )}
            {aheadBehind.behind > 0 && (
              <span className="flex items-center gap-0.5 opacity-80">
                <ArrowDown size={10} />
                <span>{aheadBehind.behind}</span>
              </span>
            )}
            {aheadBehind.ahead === 0 && aheadBehind.behind === 0 && (
              <span className="opacity-60">Up to date</span>
            )}
          </>
        )}
        {activePath && (
          <>
            <WordCountStat />
            <span className="opacity-80 tabular-nums">
              {cursorPos.line}:{cursorPos.col}
            </span>
          </>
        )}
        <NotificationCenter />
      </div>
    </div>
  );
}

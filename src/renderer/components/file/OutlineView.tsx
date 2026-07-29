import React, { useState } from 'react';
import { ChevronRight, GripVertical } from 'lucide-react';
import type { HeadingItem } from '../editor/MilkdownEditor';

export interface OutlineViewProps {
  headings: HeadingItem[];
  onHeadingClick: (pos: number) => void;
  /** When provided, headings can be dragged to reorder document sections. */
  onReorder?: (fromPos: number, toPos: number, place: 'before' | 'after') => void;
}

export function OutlineView({ headings, onHeadingClick, onReorder }: OutlineViewProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    index: number;
    place: 'before' | 'after';
  } | null>(null);

  if (headings.length === 0) {
    return (
      <div className="p-3 text-xs text-jb-text-dim text-center select-none">
        No headings found
      </div>
    );
  }

  const clearDrag = () => {
    setDragIndex(null);
    setDropTarget(null);
  };

  return (
    <nav className="p-1.5 select-none">
      {headings.map((h, i) => {
        const indent = Math.min(Math.max(h.level, 1) - 1, 5) * 14;
        const isH1 = h.level === 1;
        const isDragging = dragIndex === i;
        const indicator =
          dropTarget?.index === i && dragIndex !== null && dragIndex !== i
            ? dropTarget.place
            : null;
        return (
          <button
            key={`${h.pos}-${i}`}
            onClick={() => onHeadingClick(h.pos)}
            title={h.text || `Heading ${h.level}`}
            draggable={!!onReorder}
            onDragStart={(e) => {
              if (!onReorder) return;
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(i));
              setDragIndex(i);
            }}
            onDragOver={(e) => {
              if (!onReorder || dragIndex === null || dragIndex === i) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              const rect = e.currentTarget.getBoundingClientRect();
              const place = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
              setDropTarget((cur) =>
                cur?.index === i && cur.place === place ? cur : { index: i, place }
              );
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (onReorder && dragIndex !== null && dropTarget && dragIndex !== i) {
                onReorder(headings[dragIndex].pos, headings[i].pos, dropTarget.place);
              }
              clearDrag();
            }}
            onDragEnd={clearDrag}
            className={`group relative flex items-start gap-1 w-full text-left py-1 px-1 rounded hover:bg-jb-bg transition-colors ${
              isDragging ? 'opacity-40' : ''
            }`}
            style={{ paddingLeft: indent + 4 }}
          >
            {indicator && (
              <span
                className={`pointer-events-none absolute left-1 right-1 h-0.5 rounded bg-jb-accent ${
                  indicator === 'before' ? 'top-0' : 'bottom-0'
                }`}
              />
            )}
            {onReorder ? (
              <GripVertical
                size={12}
                className="mt-0.5 flex-shrink-0 text-jb-text-dim opacity-0 group-hover:opacity-60 cursor-grab"
              />
            ) : (
              <ChevronRight
                size={12}
                className="mt-0.5 flex-shrink-0 text-jb-text-dim opacity-0 group-hover:opacity-100"
              />
            )}
            <span
              className={`truncate text-xs ${
                isH1
                  ? 'font-semibold text-jb-text'
                  : 'text-jb-text-dim group-hover:text-jb-text'
              }`}
            >
              {h.text || `H${h.level}`}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export default OutlineView;

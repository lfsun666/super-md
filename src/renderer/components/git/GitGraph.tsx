import React, { useMemo } from 'react';
import { RefreshCw, GitCommit } from 'lucide-react';
import type { CommitNode } from '../../../shared/types';

interface GitGraphProps {
  commits: CommitNode[];
  loading: boolean;
}

const LANE_WIDTH = 14;
const ROW_HEIGHT = 36;
const DOT_RADIUS = 3.5;
const PADDING_X = 8;

const LANE_COLORS = [
  '#4a88c7',
  '#629755',
  '#cc7832',
  '#9876aa',
  '#50a9a3',
  '#a5c25c',
];

function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length];
}

interface GraphRow {
  commit: CommitNode;
  lane: number;
  lanesAfter: (string | null)[];
  parentLanes: number[];
  convergeLanes: number[];
}

function computeGraph(commits: CommitNode[]): { rows: GraphRow[]; maxLane: number } {
  const rows: GraphRow[] = [];
  let lanes: (string | null)[] = [];
  let maxLane = 0;

  for (const commit of commits) {
    // Find all lanes that expect this commit
    const matchingLanes: number[] = [];
    for (let i = 0; i < lanes.length; i++) {
      if (lanes[i] === commit.sha) {
        matchingLanes.push(i);
      }
    }

    // Assign this commit to a lane
    let lane: number;
    if (matchingLanes.length > 0) {
      lane = matchingLanes[0];
    } else {
      lane = lanes.indexOf(null);
      if (lane === -1) {
        lane = lanes.length;
        lanes.push(null);
      }
    }
    maxLane = Math.max(maxLane, lane);

    // Other matching lanes will converge into this commit
    const convergeLanes = matchingLanes.slice(1);

    // Remove this commit from all lanes
    for (let i = 0; i < lanes.length; i++) {
      if (lanes[i] === commit.sha) {
        lanes[i] = null;
      }
    }

    // Assign parents to lanes
    const parentLanes: number[] = [];
    if (commit.parents.length > 0) {
      // First parent continues in the same lane
      lanes[lane] = commit.parents[0];
      parentLanes.push(lane);

      // Additional parents go to free or new lanes (merge lines)
      for (let p = 1; p < commit.parents.length; p++) {
        let parentLane = lanes.indexOf(commit.parents[p]);
        if (parentLane === -1) {
          parentLane = lanes.indexOf(null);
          if (parentLane === -1) {
            parentLane = lanes.length;
            lanes.push(null);
          }
        }
        lanes[parentLane] = commit.parents[p];
        parentLanes.push(parentLane);
        maxLane = Math.max(maxLane, parentLane);
      }
    }

    rows.push({
      commit,
      lane,
      lanesAfter: [...lanes],
      parentLanes,
      convergeLanes,
    });
  }

  return { rows, maxLane };
}

function isBranchTip(refs: string[]): boolean {
  return refs.some((ref) => {
    if (ref.startsWith('HEAD')) return false;
    if (ref.startsWith('tag: ')) return false;
    if (ref.includes('/')) return false;
    return true;
  });
}

function isMerge(commit: CommitNode): boolean {
  return commit.parents.length > 1;
}

function laneX(lane: number): number {
  return lane * LANE_WIDTH + PADDING_X + LANE_WIDTH / 2;
}

export default function GitGraph({ commits, loading }: GitGraphProps) {
  const { rows, maxLane } = useMemo(() => computeGraph(commits), [commits]);

  if (loading && commits.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-jb-text-dim">
        <RefreshCw size={14} className="animate-spin" />
      </div>
    );
  }

  if (commits.length === 0) {
    return (
      <div className="flex items-center justify-center h-32">
        <GitCommit size={20} className="opacity-20 text-jb-text-dim" />
      </div>
    );
  }

  const width = (maxLane + 1) * LANE_WIDTH + PADDING_X * 2;
  const height = rows.length * ROW_HEIGHT;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="flex-shrink-0 block"
    >
      {/* Connection lines */}
      {rows.map((row, i) => {
        const rowTop = i * ROW_HEIGHT;
        const rowCenter = rowTop + ROW_HEIGHT / 2;
        const commitX = laneX(row.lane);
        const elements: React.ReactNode[] = [];

        // Vertical lines for active lanes going down to next row
        if (i < rows.length - 1) {
          for (let l = 0; l < row.lanesAfter.length; l++) {
            if (row.lanesAfter[l] !== null) {
              const x = laneX(l);
              elements.push(
                <line
                  key={`v-${i}-${l}`}
                  x1={x}
                  y1={rowCenter}
                  x2={x}
                  y2={rowCenter + ROW_HEIGHT}
                  stroke={laneColor(l)}
                  strokeWidth={1.5}
                />
              );
            }
          }
        }

        // Convergence lines: other lanes merging into this commit
        for (const convLane of row.convergeLanes) {
          const fromX = laneX(convLane);
          const toX = commitX;
          elements.push(
            <path
              key={`conv-${i}-${convLane}`}
              d={`M ${fromX} ${rowTop} Q ${fromX} ${rowCenter} ${toX} ${rowCenter}`}
              fill="none"
              stroke={laneColor(convLane)}
              strokeWidth={1.5}
            />
          );
        }

        // Merge lines: additional parents branching out
        for (let p = 1; p < row.parentLanes.length; p++) {
          const parentLane = row.parentLanes[p];
          const fromX = commitX;
          const toX = laneX(parentLane);
          elements.push(
            <path
              key={`merge-${i}-${p}`}
              d={`M ${fromX} ${rowCenter} Q ${fromX} ${rowCenter + ROW_HEIGHT / 2} ${toX} ${rowCenter + ROW_HEIGHT}`}
              fill="none"
              stroke={laneColor(parentLane)}
              strokeWidth={1.5}
            />
          );
        }

        return <React.Fragment key={`lines-${i}`}>{elements}</React.Fragment>;
      })}

      {/* Commit dots drawn on top */}
      {rows.map((row, i) => {
        const cx = laneX(row.lane);
        const cy = i * ROW_HEIGHT + ROW_HEIGHT / 2;
        const merge = isMerge(row.commit);
        const branchTip = isBranchTip(row.commit.refs);

        let color = '#4a88c7'; // normal = blue
        if (merge) color = '#629755'; // merge = green
        if (branchTip) color = '#a5c25c'; // branch tip = yellow

        return (
          <circle
            key={`dot-${i}`}
            cx={cx}
            cy={cy}
            r={DOT_RADIUS}
            fill={color}
            stroke="var(--jb-bg)"
            strokeWidth={1.5}
          />
        );
      })}
    </svg>
  );
}

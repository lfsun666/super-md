export interface GraphCommit {
  sha: string;
  shortSha: string;
  message: string;
  refs: string[];
  lane: number;
  parents: string[];
}

export interface GitGraph {
  commits: GraphCommit[];
  lanes: number;
}

export function parseGitGraph(raw: string): GitGraph {
  const lines = raw.split('\n');
  const commits: GraphCommit[] = [];
  let maxLane = 0;

  for (const line of lines) {
    const trimmed = line.trimEnd();
    if (!trimmed) continue;

    // Find the commit hash — first sequence of hex chars (7-40 chars)
    const hashMatch = trimmed.match(/[0-9a-f]{7,40}/);
    if (!hashMatch || hashMatch.index === undefined) {
      // Graph-only line (e.g. "|\\  ", "|/  ", "| |") — no commit info
      continue;
    }

    const hashStart = hashMatch.index;
    const graphPart = trimmed.substring(0, hashStart);
    const commitPart = trimmed.substring(hashStart);

    // Parse commit part: "sha (refs) message"
    // refs may be absent (no parentheses)
    const shaMatch = commitPart.match(/^([0-9a-f]+)\s*/);
    if (!shaMatch) continue;

    const sha = shaMatch[1];
    const afterSha = commitPart.substring(shaMatch[0].length).trim();

    let refs: string[] = [];
    let message = afterSha;

    // Check for decorated refs in parentheses
    if (afterSha.startsWith('(')) {
      let depth = 0;
      let refEnd = -1;
      for (let i = 0; i < afterSha.length; i++) {
        if (afterSha[i] === '(') depth++;
        if (afterSha[i] === ')') {
          depth--;
          if (depth === 0) {
            refEnd = i;
            break;
          }
        }
      }

      if (refEnd !== -1) {
        const refStr = afterSha.substring(1, refEnd);
        // Split by comma, handle "tag: v1.0" or "HEAD -> main"
        refs = refStr
          .split(',')
          .map((r) => r.trim())
          .filter((r) => r.length > 0);
        message = afterSha.substring(refEnd + 1).trim();
      }
    }

    // Determine lane from position of '*' in the graph prefix
    let lane = 0;
    for (let i = 0; i < graphPart.length; i++) {
      if (graphPart[i] === '*') {
        lane = i;
        break;
      }
    }

    // Git graph columns alternate: graph char at even positions (0,2,4...)
    // Lane = position / 2
    lane = Math.floor(lane / 2);
    maxLane = Math.max(maxLane, lane);

    commits.push({
      sha,
      shortSha: sha.substring(0, 7),
      message,
      refs,
      lane,
      parents: [],
    });
  }

  return {
    commits,
    lanes: maxLane > 0 ? maxLane + 1 : 1,
  };
}

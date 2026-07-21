import type { Direction, Edge, GameState, PieceColor, Position } from '@shared/types';
import { getValidMoves, getDeflectedJumps } from './getValidMoves';
import { applyMove } from './applyMove';
import { applyWall } from './applyWall';
import { checkWinner } from './checkWinner';
import { isWallPlacementValid } from './isWallPlacementValid';
import { normalizeEdge } from './normalizeEdge';
import { getCompanionEdge } from './getCompanionEdge';
import { getAdjacentSquare } from './getAdjacentSquare';
import { isWallBlocking } from './isWallBlocking';

export type ComputerAction =
  | { type: 'move'; direction: Direction; landingOverride?: Position }
  | { type: 'wall'; edge: Edge };

export type AiDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

// ─── Shared BFS helpers ──────────────────────────────────────────────────────

const DIRS = ['up', 'down', 'left', 'right'] as const;

function bfsDistance(walls: Edge[], from: Position, targetRow: number): number {
  if (from.row === targetRow) return 0;
  const visited = new Uint8Array(81);
  visited[from.row * 9 + from.col] = 1;
  const queue: Array<{ pos: Position; dist: number }> = [{ pos: from, dist: 0 }];
  // Index-pointer queue instead of shift(): this runs at every search leaf,
  // so O(1) dequeue matters.
  let head = 0;
  while (head < queue.length) {
    const { pos, dist } = queue[head++];
    for (const dir of DIRS) {
      const next = getAdjacentSquare(pos, dir);
      if (!next) continue;
      if (isWallBlocking(walls, pos, next)) continue;
      const key = next.row * 9 + next.col;
      if (visited[key]) continue;
      if (next.row === targetRow) return dist + 1;
      visited[key] = 1;
      queue.push({ pos: next, dist: dist + 1 });
    }
  }
  return Infinity;
}

// Returns the full BFS path from `from` to the closest square in `targetRow`,
// or null if unreachable.
function bfsPath(walls: Edge[], from: Position, targetRow: number): Position[] | null {
  if (from.row === targetRow) return [from];
  const parent = new Map<number, number | null>();
  const posMap = new Map<number, Position>();
  const fromKey = from.row * 9 + from.col;
  parent.set(fromKey, null);
  posMap.set(fromKey, from);
  const queue: Position[] = [from];
  let goalKey: number | null = null;
  let head = 0;

  outer:
  while (head < queue.length) {
    const pos = queue[head++];
    const posKey = pos.row * 9 + pos.col;
    for (const dir of DIRS) {
      const next = getAdjacentSquare(pos, dir);
      if (!next) continue;
      if (isWallBlocking(walls, pos, next)) continue;
      const key = next.row * 9 + next.col;
      if (parent.has(key)) continue;
      parent.set(key, posKey);
      posMap.set(key, next);
      if (next.row === targetRow) { goalKey = key; break outer; }
      queue.push(next);
    }
  }

  if (goalKey === null) return null;
  const path: Position[] = [];
  let cur: number | null = goalKey;
  while (cur !== null) {
    path.unshift(posMap.get(cur)!);
    cur = parent.get(cur) ?? null;
  }
  return path;
}

// ─── Wall helpers ────────────────────────────────────────────────────────────

function edgesEqual(a: Edge, b: Edge): boolean {
  return (
    a.from.row === b.from.row && a.from.col === b.from.col &&
    a.to.row === b.to.row && a.to.col === b.to.col
  );
}

function wallBlocksPath(edge: Edge, companion: Edge, path: Position[]): boolean {
  for (let i = 0; i < path.length - 1; i++) {
    const norm = normalizeEdge({ from: path[i], to: path[i + 1] });
    if (edgesEqual(norm, edge) || edgesEqual(norm, companion)) return true;
  }
  return false;
}

// Like wallBlocksPath, but returns WHERE along the path the cut lands (how
// many steps of the opponent's current route precede it), or null if the
// edge doesn't block this path at all. Used to bias wall selection toward
// cutting deeper into a committed route rather than right at the fork.
function pathBlockIndex(edge: Edge, companion: Edge, path: Position[]): number | null {
  for (let i = 0; i < path.length - 1; i++) {
    const norm = normalizeEdge({ from: path[i], to: path[i + 1] });
    if (edgesEqual(norm, edge) || edgesEqual(norm, companion)) return i;
  }
  return null;
}

function allWallCandidates(): Edge[] {
  const candidates: Edge[] = [];
  for (let row = 0; row <= 7; row++) {
    for (let col = 0; col <= 7; col++) {
      candidates.push(normalizeEdge({ from: { row, col }, to: { row, col: col + 1 } }));
      candidates.push(normalizeEdge({ from: { row, col }, to: { row: row + 1, col } }));
    }
  }
  return candidates;
}

// Fix #10: proper Fisher-Yates shuffle instead of biased Array.sort random comparator.
function shuffled<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function randomValidWall(state: GameState): Edge | null {
  for (const edge of shuffled(allWallCandidates())) {
    if (isWallPlacementValid(state, edge)) return edge;
  }
  return null;
}

// ─── Easy: greedy BFS toward own goal; places path-blocking walls ────────────

// Returns the first valid wall that cuts the opponent's current shortest path.
function blockingWall(state: GameState): Edge | null {
  const current = state.currentTurn;
  const oppPos = current === 'red' ? state.bluePosition : state.redPosition;
  const oppGoalRow = current === 'red' ? 0 : 8;

  const oppPath = bfsPath(state.placedWalls, oppPos, oppGoalRow);
  if (!oppPath) return null;

  for (const edge of allWallCandidates()) {
    const companion = getCompanionEdge(edge);
    if (!companion) continue;
    if (!wallBlocksPath(edge, companion, oppPath)) continue;
    if (isWallPlacementValid(state, edge)) return edge;
  }
  return null;
}

function easyMove(state: GameState): ComputerAction {
  const computer = state.currentTurn;
  const myGoalRow = computer === 'red' ? 8 : 0;
  const wallsRemaining = computer === 'red' ? state.redWallsRemaining : state.blueWallsRemaining;
  const oppPos = computer === 'red' ? state.bluePosition : state.redPosition;
  const oppGoalRow = computer === 'red' ? 0 : 8;

  if (wallsRemaining > 0) {
    const oppDist = bfsDistance(state.placedWalls, oppPos, oppGoalRow);
    // Fix #6: use last wall for emergency blocking — removed `wallsRemaining > 1` guard
    // so the AI always blocks when opponent is about to win, even with 1 wall left.
    const mustBlock = oppDist <= 2;
    // Only spend walls opportunistically when we still have plenty left (>3),
    // and only 20% of the time so walls last through the game.
    const spendOpportunistically = wallsRemaining > 3 && Math.random() < 0.20;
    if (mustBlock || spendOpportunistically) {
      const wall = blockingWall(state) ?? randomValidWall(state);
      if (wall) return { type: 'wall', edge: wall };
    }
  }

  const myPos = computer === 'red' ? state.redPosition : state.bluePosition;
  const validDirs = getValidMoves(state);
  let bestDir = validDirs[0];

  // Follow the actual BFS shortest path step-by-step to prevent oscillation.
  // Greedy distance-minimisation can bounce between two squares when walls
  // create a dead-end entrance; path-following never revisits a position.
  const path = bfsPath(state.placedWalls, myPos, myGoalRow);
  if (path && path.length > 1) {
    const nextPos = path[1];
    let foundDir = false;
    for (const dir of validDirs) {
      try {
        const next = applyMove(state, dir);
        const newMyPos = computer === 'red' ? next.redPosition : next.bluePosition;
        // Accept path[1] (normal move) or path[2] (jump clears an extra square).
        const onPath =
          (newMyPos.row === nextPos.row && newMyPos.col === nextPos.col) ||
          (path.length > 2 &&
            newMyPos.row === path[2].row &&
            newMyPos.col === path[2].col);
        if (onPath) { bestDir = dir; foundDir = true; break; }
      } catch { /* skip */ }
    }
    // Fallback: path step is blocked by opponent piece.
    // Fix #8: complete the deflected-jump loop and return the best landing,
    // not just the first one found.
    if (!foundDir) {
      const deflected = getDeflectedJumps(state);
      if (deflected.length > 0) {
        let bestDist = Infinity;
        let bestDj: typeof deflected[0] | null = null;
        for (const dj of deflected) {
          const dist = bfsDistance(state.placedWalls, dj.landPos, myGoalRow);
          if (dist < bestDist) {
            bestDist = dist;
            bestDj = dj;
            foundDir = true;
          }
        }
        if (bestDj) return { type: 'move', direction: bestDj.jumpDir, landingOverride: bestDj.landPos };
      }
      if (!foundDir) {
        let bestDist = Infinity;
        for (const dir of validDirs) {
          try {
            const next = applyMove(state, dir);
            const newMyPos = computer === 'red' ? next.redPosition : next.bluePosition;
            const dist = bfsDistance(state.placedWalls, newMyPos, myGoalRow);
            if (dist < bestDist) { bestDist = dist; bestDir = dir; }
          } catch { /* skip */ }
        }
      }
    }
  }

  return { type: 'move', direction: bestDir };
}

// ─── Medium (formerly Hard): minimax with alpha-beta pruning ─────────────────

const SEARCH_DEPTH = 4;
const MAX_WALL_CANDIDATES = 8;

// Small tie-break bonus (much smaller than a typical 1+ point tactical score
// swing) that only matters when candidate walls are otherwise near-equal.
// Prefers cutting the opponent's path further into their CURRENT committed
// route over cutting right at the fork — the AI still always takes a
// necessary block immediately (this never delays or withholds a clearly
// better block), it just makes the opponent walk further into a route before
// the door closes, when several blocks are tactically equivalent.
const PATH_DEPTH_BIAS_WEIGHT = 0.15;

// Evaluation from `aiColor`'s perspective — higher is better.
// Blocking the opponent (2×) is weighted more than advancing yourself (1×).
// A small wall-count bonus discourages burning walls wastefully early.
function evaluate(state: GameState, aiColor: PieceColor): number {
  const myPos  = aiColor === 'red' ? state.redPosition  : state.bluePosition;
  const oppPos = aiColor === 'red' ? state.bluePosition : state.redPosition;
  const myGoalRow  = aiColor === 'red' ? 8 : 0;
  const oppGoalRow = aiColor === 'red' ? 0 : 8;
  const myDist  = bfsDistance(state.placedWalls, myPos,  myGoalRow);
  const oppDist = bfsDistance(state.placedWalls, oppPos, oppGoalRow);
  const myWalls  = aiColor === 'red' ? state.redWallsRemaining  : state.blueWallsRemaining;
  const oppWalls = aiColor === 'red' ? state.blueWallsRemaining : state.redWallsRemaining;
  // Both terms now weighted at 2×: advancing self is as valuable as blocking opponent.
  // Higher myDist weight creates a strong gradient toward the goal, preventing the AI
  // from treating backward moves as strategically neutral (was 1× before, causing oscillation).
  const rowProgress = aiColor === 'red' ? myPos.row / 8 : (8 - myPos.row) / 8;
  return 2 * oppDist - 2 * myDist + 0.3 * (myWalls - oppWalls) + 0.1 * rowProgress;
}

// Returns up to MAX_WALL_CANDIDATES walls for the current player.
// Pre-filters cheaply via wallBlocksPath before running the expensive
// isWallPlacementValid BFS, keeping the search branching factor small.
function searchWallCandidates(state: GameState): Edge[] {
  const current = state.currentTurn;
  const myPos  = current === 'red' ? state.redPosition  : state.bluePosition;
  const oppPos = current === 'red' ? state.bluePosition : state.redPosition;
  const myGoalRow  = current === 'red' ? 8 : 0;
  const oppGoalRow = current === 'red' ? 0 : 8;
  const wallsLeft  = current === 'red' ? state.redWallsRemaining : state.blueWallsRemaining;
  if (wallsLeft === 0) return [];

  const oppPath = bfsPath(state.placedWalls, oppPos, oppGoalRow);
  if (!oppPath) return [];

  const curOppDist = oppPath.length - 1;
  const curMyDist  = bfsDistance(state.placedWalls, myPos, myGoalRow);

  const scored: Array<{ edge: Edge; score: number }> = [];

  for (const edge of allWallCandidates()) {
    const companion = getCompanionEdge(edge);
    if (!companion) continue;
    // Cheap filter: ignore walls that don't cut the opponent's current path.
    const blockIndex = pathBlockIndex(edge, companion, oppPath);
    if (blockIndex === null) continue;
    // Full validity check (overlap + intersection + path existence).
    if (!isWallPlacementValid(state, edge)) continue;

    const hypo = [...state.placedWalls, edge, companion];
    const newOppDist = bfsDistance(hypo, oppPos, oppGoalRow);
    const newMyDist  = bfsDistance(hypo, myPos,  myGoalRow);
    const tacticalScore = 2 * (newOppDist - curOppDist) - (newMyDist - curMyDist);
    if (tacticalScore <= 0) continue;
    const routeCommitmentBias = PATH_DEPTH_BIAS_WEIGHT * (blockIndex / oppPath.length);
    scored.push({ edge, score: tacticalScore + routeCommitmentBias });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_WALL_CANDIDATES).map(s => s.edge);
}

// Thrown (as a pre-allocated sentinel — no per-throw stack capture) when the
// search deadline expires mid-tree. The caller must discard the ENTIRE
// in-flight depth round: a partially-searched tree yields scores from mixed
// depths, which are not comparable with each other. Silently truncating
// instead of throwing was the root cause of the "hard AI shuffles backwards
// and never places walls on slow phones" bug — on a slow device the budget
// expired inside the first root action's subtree, so only that action (the
// first getValidMoves direction, 'up' = backwards for red) ever got scored.
const SEARCH_TIMEOUT = new Error('search deadline exceeded');

function minimax(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  aiColor: PieceColor,
  deadline: number,
): number {
  const winner = checkWinner(state);
  if (winner !== null) {
    // Add depth bonus so the AI prefers winning sooner and losing later.
    return winner === aiColor ? 10000 + depth : -(10000 + depth);
  }
  if (depth === 0) return evaluate(state, aiColor);
  if (Date.now() >= deadline) throw SEARCH_TIMEOUT;

  const isMax = state.currentTurn === aiColor;
  let best = isMax ? -Infinity : Infinity;

  // ── Evaluate move actions (including deflected jumps) ───────────────────
  for (const dir of getValidMoves(state)) {
    let next: GameState;
    try { next = applyMove(state, dir); } catch { continue; }
    const score = minimax(next, depth - 1, alpha, beta, aiColor, deadline);
    if (isMax) {
      if (score > best) best = score;
      if (best > alpha) alpha = best;
    } else {
      if (score < best) best = score;
      if (best < beta) beta = best;
    }
    if (beta <= alpha) break;
  }
  for (const dj of getDeflectedJumps(state)) {
    let next: GameState;
    try { next = applyMove(state, dj.jumpDir, dj.landPos); } catch { continue; }
    const score = minimax(next, depth - 1, alpha, beta, aiColor, deadline);
    if (isMax) {
      if (score > best) best = score;
      if (best > alpha) alpha = best;
    } else {
      if (score < best) best = score;
      if (best < beta) beta = best;
    }
    if (beta <= alpha) break;
  }

  // ── Evaluate wall actions (skip if already cut off by alpha-beta) ────────
  if (beta > alpha) {
    for (const edge of searchWallCandidates(state)) {
      let next: GameState;
      try { next = applyWall(state, edge); } catch { continue; }
      const score = minimax(next, depth - 1, alpha, beta, aiColor, deadline);
      if (isMax) {
        if (score > best) best = score;
        if (best > alpha) alpha = best;
      } else {
        if (score < best) best = score;
        if (best < beta) beta = best;
      }
      if (beta <= alpha) break;
    }
  }

  // Fallback if no actions were found (shouldn't occur in a valid game state).
  return best === (isMax ? -Infinity : Infinity) ? evaluate(state, aiColor) : best;
}

// How many wall candidates to consider, based on walls already spent. Shared
// by medium and hard — the emergency-reserve tier (8-9 used) is the important
// one: it guarantees the AI ALWAYS keeps its last 1-2 walls in hand unless the
// opponent is genuinely close to winning, rather than trusting a depth-limited
// search to independently discover that reserving walls matters. A real game
// showed hard (which previously had no rationing at all) burn all 10 walls by
// the midgame without ever cutting the opponent's actual route, then have
// nothing left when the opponent found a clear path — this is the fix.
// 0–4 used  → up to `limits.earlyMax` candidates: walls are available, but moves still compete evenly.
// 5–7 used  → up to `limits.midMax` candidates, only when opponent is close or meaningfully ahead.
// 8–9 used  → emergency only: 1 candidate when opponent is ≤3 squares from winning.
interface WallTierLimits { earlyMax: number; midMax: number }

function tieredWallCandidates(state: GameState, computer: PieceColor, limits: WallTierLimits): Edge[] {
  const wallsRemaining = computer === 'red' ? state.redWallsRemaining : state.blueWallsRemaining;
  const wallsUsed = 10 - wallsRemaining;
  if (wallsRemaining === 0) return [];

  const oppPos      = computer === 'red' ? state.bluePosition : state.redPosition;
  const oppGoalRow  = computer === 'red' ? 0 : 8;
  const myPos       = computer === 'red' ? state.redPosition  : state.bluePosition;
  const myGoalRow   = computer === 'red' ? 8 : 0;

  if (wallsUsed >= 8) {
    // Emergency: save last 1-2 walls for when opponent is almost at the goal.
    const oppDist = bfsDistance(state.placedWalls, oppPos, oppGoalRow);
    return oppDist <= 3 ? searchWallCandidates(state).slice(0, 1) : [];
  }

  if (wallsUsed >= 5) {
    const oppDist = bfsDistance(state.placedWalls, oppPos, oppGoalRow);
    const myDist  = bfsDistance(state.placedWalls, myPos,  myGoalRow);
    // Fix #1: also block when opponent is ≤2 steps from winning (even if distances
    // are equal), to prevent losing in a parity race with walls in hand.
    return (oppDist < myDist - 1 || oppDist <= 2)
      ? searchWallCandidates(state).slice(0, limits.midMax)
      : [];
  }

  // Early game: allow more candidates so moves still compete.
  return searchWallCandidates(state).slice(0, limits.earlyMax);
}

const MEDIUM_WALL_TIER_LIMITS: WallTierLimits = { earlyMax: 3, midMax: 1 };
// Hard keeps the same emergency-reserve guarantee but gets a wider net in the
// earlier tiers, matching its deeper search's ability to use more candidates well.
const HARD_WALL_TIER_LIMITS: WallTierLimits = { earlyMax: 5, midMax: 2 };

// Resolves the BFS committed path into a concrete move action.
// BFS is deterministic for a given board state, so when multiple equal-length
// paths exist it always picks the same first step — eliminating oscillation.
// Falls back to best greedy distance if the path step is blocked by the opponent.
function resolvePathMove(
  state: GameState,
  computer: PieceColor,
  myPath: Position[] | null,
  myGoalRow: number,
): ComputerAction | null {
  const validDirs = getValidMoves(state);

  if (myPath && myPath.length > 1) {
    const nextPos = myPath[1];

    // Regular move or straight jump that lands on path[1] or path[2] (jump skips a square).
    for (const dir of validDirs) {
      try {
        const next = applyMove(state, dir);
        const newPos = computer === 'red' ? next.redPosition : next.bluePosition;
        const onPath =
          (newPos.row === nextPos.row && newPos.col === nextPos.col) ||
          (myPath.length > 2 && newPos.row === myPath[2].row && newPos.col === myPath[2].col);
        if (onPath) return { type: 'move', direction: dir };
      } catch { /* skip */ }
    }

    // Deflected jump that reaches path[1].
    for (const dj of getDeflectedJumps(state)) {
      if (dj.landPos.row === nextPos.row && dj.landPos.col === nextPos.col) {
        return { type: 'move', direction: dj.jumpDir, landingOverride: dj.landPos };
      }
    }

    // Path step is blocked (opponent piece in the way, no clear jump).
    // Fall back: pick the valid move / deflected jump that minimises BFS distance.
    let bestDist = Infinity;
    let bestFallback: ComputerAction | null = null;
    for (const dir of validDirs) {
      try {
        const next = applyMove(state, dir);
        const newPos = computer === 'red' ? next.redPosition : next.bluePosition;
        const dist = bfsDistance(state.placedWalls, newPos, myGoalRow);
        if (dist < bestDist) { bestDist = dist; bestFallback = { type: 'move', direction: dir }; }
      } catch { /* skip */ }
    }
    for (const dj of getDeflectedJumps(state)) {
      const dist = bfsDistance(state.placedWalls, dj.landPos, myGoalRow);
      if (dist < bestDist) {
        bestDist = dist;
        bestFallback = { type: 'move', direction: dj.jumpDir, landingOverride: dj.landPos };
      }
    }
    if (bestFallback) return bestFallback;
  }

  // No path computed (shouldn't happen in a valid non-terminal state).
  return validDirs.length > 0 ? { type: 'move', direction: validDirs[0] } : null;
}

const MEDIUM_BUDGET_MS = 700; // UI adds ~300ms delay = ~1s total

function mediumMove(state: GameState, budgetMs: number = MEDIUM_BUDGET_MS): ComputerAction {
  const computer = state.currentTurn;
  const deadline = Date.now() + budgetMs;

  // Seize any immediate win first — both regular and deflected jumps.
  for (const dir of getValidMoves(state)) {
    try {
      const next = applyMove(state, dir);
      if (checkWinner(next) === computer) return { type: 'move', direction: dir };
    } catch { /* skip */ }
  }
  for (const dj of getDeflectedJumps(state)) {
    try {
      const next = applyMove(state, dj.jumpDir, dj.landPos);
      if (checkWinner(next) === computer) return { type: 'move', direction: dj.jumpDir, landingOverride: dj.landPos };
    } catch { /* skip */ }
  }

  const myPos     = computer === 'red' ? state.redPosition : state.bluePosition;
  const myGoalRow = computer === 'red' ? 8 : 0;

  // Commit to BFS shortest path. When multiple equal-length paths exist, BFS always
  // returns the same one for the same board state — the AI never oscillates between them.
  const myPath = bfsPath(state.placedWalls, myPos, myGoalRow);
  const committedMove = resolvePathMove(state, computer, myPath, myGoalRow);

  // Strategic wall decision: compare the committed path move against each wall
  // candidate, all scored together via iterative deepening so the scores are
  // always from the same search depth (comparable on any device speed). Place
  // a wall only when it scores strictly better than committing to the path.
  const wallEdges = tieredWallCandidates(state, computer, MEDIUM_WALL_TIER_LIMITS);

  if (wallEdges.length > 0 && committedMove) {
    const rootActions: RootAction[] = [];
    if (committedMove.type === 'move') {
      try {
        rootActions.push({
          action: committedMove,
          next: applyMove(state, committedMove.direction, committedMove.landingOverride),
        });
      } catch { /* skip */ }
    }
    for (const edge of wallEdges) {
      try { rootActions.push({ action: { type: 'wall', edge }, next: applyWall(state, edge) }); }
      catch { /* skip */ }
    }

    if (rootActions.length > 1) {
      const scored = scoreActionsIteratively(rootActions, computer, SEARCH_DEPTH, deadline);
      const committedScore =
        scored.find((s) => actionsEqual(s.action, committedMove))?.score ?? -Infinity;

      // A wall wins only if it scores strictly higher than committing to the path.
      let bestWall: ComputerAction | null = null;
      let bestWallScore = committedScore;
      for (const s of scored) {
        if (s.action.type === 'wall' && s.score > bestWallScore) {
          bestWallScore = s.score;
          bestWall = s.action;
        }
      }
      if (bestWall) return bestWall;
    }
  }

  return committedMove ?? { type: 'move', direction: getValidMoves(state)[0] ?? 'up' };
}

// ─── Hard: deeper, full-root minimax ─────────────────────────────────────────
//
// Differences from medium that make it much stronger:
// - Depth 5 search (vs 4) with a 1500ms compute budget (vs 700ms), reached via
//   iterative deepening — on a slow device it plays the deepest depth that
//   fully completed within budget rather than a corrupted partial search.
// - EVERY root action — all moves, all deflected jumps, and the top wall
//   candidates — is scored by minimax uniformly. Medium only compares walls
//   against the single committed-path move, so it never notices when a
//   non-path move (a sidestep, a defensive retreat) leads to a better line.
// - Tiered wall reservation (HARD_WALL_TIER_LIMITS): always keeps 1-2 walls
//   in hand once spending gets deep, unless the opponent is genuinely close
//   to winning — a depth-5 search still can't see 20+ moves ahead to notice
//   "I'll need this wall later," so the reserve is enforced explicitly rather
//   than trusted to emerge from the evaluate() wall-count term alone.
// - Small tie-break bonus keeps the committed BFS path step preferred among
//   equal scores, and an anti-repetition penalty (below) breaks multi-turn
//   oscillation loops the search can't see turn-by-turn.

const HARD_SEARCH_DEPTH = 5;
const HARD_BUDGET_MS = 1500;
const HARD_MAX_ROOT_WALLS = 6;
const PATH_TIEBREAK_BONUS = 0.05;

// ─── Anti-oscillation memory (hard only, for now) ────────────────────────────
//
// getComputerMove is called fresh every turn with no history, so a 2-cycle
// (bounce between the same two squares) looks locally fine every single
// turn — each step is scored from scratch with no memory of "I was just
// here". This showed up in real play as hard shuffling e8<->d8 for 15+ turns
// after spending all its walls: with no wall candidates left and a cramped
// position, two adjacent squares can score equally by the depth-limited
// heuristic, and nothing stops the AI bouncing between them forever. This
// tracks each color's own last few squares and penalizes (not forbids — a
// genuine dead end still needs an escape) landing back on one of them.
const REPETITION_WINDOW = 6;
const REPETITION_PENALTY = 3; // per visit — >> a typical eval delta, << the 10000 win/loss score
const recentOwnPositions: Record<PieceColor, Position[]> = { red: [], blue: [] };
const lastSeenTotalWalls: Record<PieceColor, number> = { red: 20, blue: 20 };

function samePosition(a: Position, b: Position): boolean {
  return a.row === b.row && a.col === b.col;
}

// Records the position we're moving FROM this turn, resetting history first
// if a new game has clearly started (walls only ever decrease within a game,
// so seeing MORE total walls than last observed means this must be a fresh
// game/rematch rather than a continuation).
function updateRepetitionMemory(color: PieceColor, state: GameState, myPos: Position): void {
  const totalWalls = state.redWallsRemaining + state.blueWallsRemaining;
  if (totalWalls > lastSeenTotalWalls[color]) recentOwnPositions[color] = [];
  lastSeenTotalWalls[color] = totalWalls;

  const history = recentOwnPositions[color];
  history.push(myPos);
  if (history.length > REPETITION_WINDOW) history.shift();
}

// Frequency-weighted: each repeat visit compounds the penalty. A flat "was I
// here recently" penalty proved insufficient against symmetric 2-cycles — once
// BOTH bounce squares are in the window they carry the same flat penalty, it
// cancels out of the comparison, and a modest eval preference for the pocket
// (e.g. both bounce squares sit 2 steps closer to goal than the escape square)
// keeps the bounce going forever. Scaling by visit count means the bounce
// squares get ever more expensive on each cycle while an escape square stays
// at 0, so the AI is guaranteed to break out after a bounce or two.
function repetitionPenalty(color: PieceColor, candidatePos: Position): number {
  const visits = recentOwnPositions[color].filter((p) => samePosition(p, candidatePos)).length;
  return visits * REPETITION_PENALTY;
}

// Structural equality for two actions — same move direction + landing square,
// or the same wall edge (order-independent, since edges are always normalized
// before being placed on the board).
function actionsEqual(a: ComputerAction, b: ComputerAction): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'move' && b.type === 'move') {
    return (
      a.direction === b.direction &&
      (a.landingOverride?.row ?? -1) === (b.landingOverride?.row ?? -1) &&
      (a.landingOverride?.col ?? -1) === (b.landingOverride?.col ?? -1)
    );
  }
  if (a.type === 'wall' && b.type === 'wall') return edgesEqual(a.edge, b.edge);
  return false;
}

type RootAction = { action: ComputerAction; next: GameState };
// `next` carries the resulting state alongside each score — hardMove needs
// the resulting piece position to apply the anti-repetition penalty without
// re-simulating the action.
type ScoredAction = { action: ComputerAction; score: number; next: GameState };

// Enumerates every root action: all moves, all deflected jumps, and wall
// candidates. Shared by hardMove and evaluateMove (analysis). `wallCandidates`
// defaults to the raw top-`maxRootWalls` search candidates (what analysis
// wants — the full, un-rationed set for fair grading); hardMove passes its
// own tiered/rationed candidate list explicitly instead.
function enumerateRootActions(
  state: GameState,
  maxRootWalls: number,
  wallCandidates?: Edge[],
): RootAction[] {
  const rootActions: RootAction[] = [];

  for (const dir of getValidMoves(state)) {
    try { rootActions.push({ action: { type: 'move', direction: dir }, next: applyMove(state, dir) }); }
    catch { /* skip */ }
  }
  for (const dj of getDeflectedJumps(state)) {
    try {
      rootActions.push({
        action: { type: 'move', direction: dj.jumpDir, landingOverride: dj.landPos },
        next: applyMove(state, dj.jumpDir, dj.landPos),
      });
    } catch { /* skip */ }
  }
  const walls = wallCandidates ?? searchWallCandidates(state).slice(0, maxRootWalls);
  for (const edge of walls) {
    try { rootActions.push({ action: { type: 'wall', edge }, next: applyWall(state, edge) }); }
    catch { /* skip */ }
  }

  return rootActions;
}

// Terminal-aware static score of a resulting position — the depth-1 baseline.
// Runs without a deadline, so every root action ALWAYS has at least one score
// and all baseline scores are mutually comparable.
function staticScore(next: GameState, aiColor: PieceColor): number {
  const winner = checkWinner(next);
  if (winner !== null) return winner === aiColor ? 10000 : -10000;
  return evaluate(next, aiColor);
}

// Iterative deepening: score EVERY root action at depth 2, then 3, … up to
// maxDepth, keeping only the deepest round that finished for all actions
// before the deadline. This is the fix for the truncated-search bug: scores
// within a round are always from the same depth (comparable), and a round the
// deadline interrupts is discarded wholesale rather than half-trusted. On a
// fast device the AI reaches full depth; on a slow phone it gracefully plays
// the deepest complete search instead of degenerating to its first legal move.
function scoreActionsIteratively(
  rootActions: RootAction[],
  aiColor: PieceColor,
  maxDepth: number,
  deadline: number,
): ScoredAction[] {
  let completed: ScoredAction[] = rootActions.map(({ action, next }) => ({
    action,
    next,
    score: staticScore(next, aiColor),
  }));

  for (let d = 2; d <= maxDepth; d++) {
    const round: ScoredAction[] = [];
    try {
      for (const { action, next } of rootActions) {
        round.push({ action, next, score: minimax(next, d - 1, -Infinity, Infinity, aiColor, deadline) });
      }
    } catch (err) {
      if (err === SEARCH_TIMEOUT) return completed;
      throw err;
    }
    completed = round;
  }
  return completed;
}

// Enumerate + iteratively score all root actions from aiColor's perspective.
// Shared by hardMove (which keeps the best) and evaluateMove (analysis, which
// needs the full ranked list to grade a specific action).
function computeRootScores(
  state: GameState,
  aiColor: PieceColor,
  depth: number,
  deadline: number,
  maxRootWalls: number,
  wallCandidates?: Edge[],
): ScoredAction[] {
  return scoreActionsIteratively(enumerateRootActions(state, maxRootWalls, wallCandidates), aiColor, depth, deadline);
}

// Full-root minimax shared by hard and expert: every root action (moves,
// deflected jumps, and the given wall candidates) is scored uniformly via
// iterative deepening. Difficulties differ only in depth, budget, and how
// wall candidates are rationed.
function fullRootMove(
  state: GameState,
  budgetMs: number,
  searchDepth: number,
  wallCandidates: Edge[],
): ComputerAction {
  const computer = state.currentTurn;
  const deadline = Date.now() + budgetMs;

  // Seize any immediate win first — both regular and deflected jumps.
  for (const dir of getValidMoves(state)) {
    try {
      const next = applyMove(state, dir);
      if (checkWinner(next) === computer) return { type: 'move', direction: dir };
    } catch { /* skip */ }
  }
  for (const dj of getDeflectedJumps(state)) {
    try {
      const next = applyMove(state, dj.jumpDir, dj.landPos);
      if (checkWinner(next) === computer) return { type: 'move', direction: dj.jumpDir, landingOverride: dj.landPos };
    } catch { /* skip */ }
  }

  const myPos     = computer === 'red' ? state.redPosition : state.bluePosition;
  const myGoalRow = computer === 'red' ? 8 : 0;
  const myPath    = bfsPath(state.placedWalls, myPos, myGoalRow);
  const committedMove = resolvePathMove(state, computer, myPath, myGoalRow);

  updateRepetitionMemory(computer, state, myPos);

  const scored = computeRootScores(state, computer, searchDepth, deadline, wallCandidates.length, wallCandidates);

  // Committed-path tie-break bonus keeps the AI from oscillating between
  // equal-scoring lines at a SINGLE decision point; the repetition penalty
  // (below) catches the multi-turn cycles the tie-break alone can't, since
  // each turn is scored fresh with no memory of prior turns. Also acts as
  // the fallback if the deadline is hit before any root action finishes.
  let best: ComputerAction | null = null;
  let bestScore = -Infinity;
  for (const { action, score: rawScore, next } of scored) {
    let score = rawScore;
    if (committedMove && actionsEqual(action, committedMove)) score += PATH_TIEBREAK_BONUS;
    if (action.type === 'move') {
      const landedPos = computer === 'red' ? next.redPosition : next.bluePosition;
      score -= repetitionPenalty(computer, landedPos);
    }
    if (score > bestScore) { bestScore = score; best = action; }
  }

  return best ?? committedMove ?? { type: 'move', direction: getValidMoves(state)[0] ?? 'up' };
}

function hardMove(state: GameState, budgetMs: number = HARD_BUDGET_MS): ComputerAction {
  const wallCandidates = tieredWallCandidates(state, state.currentTurn, HARD_WALL_TIER_LIMITS)
    .slice(0, HARD_MAX_ROOT_WALLS);
  return fullRootMove(state, budgetMs, HARD_SEARCH_DEPTH, wallCandidates);
}

// ─── Expert: hard tuned up — deeper, longer budget, un-rationed walls ────────
//
// Same full-root machinery as hard, three levers turned:
// - Depth 6 (vs 5) with a 3000ms budget (vs 1500ms). Iterative deepening
//   still guarantees a slow device plays the deepest COMPLETE round rather
//   than a corrupted partial search — expert degrades to "hard-strength",
//   never below.
// - No wall rationing: hard's early/mid spending tiers exist as a crutch
//   because depth 5 can't see far enough to value saving walls. Expert
//   trusts the deeper search with the full scored candidate set
//   (MAX_WALL_CANDIDATES), keeping ONLY the emergency-reserve tier — the
//   "always keep the last 1-2 walls unless the opponent is about to win"
//   guarantee still can't emerge from any feasible search depth, so it
//   stays explicit.
const EXPERT_SEARCH_DEPTH = 6;
const EXPERT_BUDGET_MS = 3000;

function expertWallCandidates(state: GameState, computer: PieceColor): Edge[] {
  const wallsRemaining = computer === 'red' ? state.redWallsRemaining : state.blueWallsRemaining;
  if (wallsRemaining === 0) return [];

  if (wallsRemaining <= 2) {
    // Emergency reserve — same guarantee as hard's 8-9-used tier.
    const oppPos     = computer === 'red' ? state.bluePosition : state.redPosition;
    const oppGoalRow = computer === 'red' ? 0 : 8;
    const oppDist = bfsDistance(state.placedWalls, oppPos, oppGoalRow);
    return oppDist <= 3 ? searchWallCandidates(state).slice(0, 1) : [];
  }

  return searchWallCandidates(state);
}

function expertMove(state: GameState, budgetMs: number = EXPERT_BUDGET_MS): ComputerAction {
  const wallCandidates = expertWallCandidates(state, state.currentTurn);
  return fullRootMove(state, budgetMs, EXPERT_SEARCH_DEPTH, wallCandidates);
}

// opts.budgetMs overrides the difficulty's default compute budget — used by
// tests to simulate slow devices (a starved budget must degrade the search
// depth gracefully, never the move quality floor).
export function getComputerMove(
  state: GameState,
  difficulty: AiDifficulty,
  opts?: { budgetMs?: number },
): ComputerAction {
  if (difficulty === 'expert') return expertMove(state, opts?.budgetMs ?? EXPERT_BUDGET_MS);
  if (difficulty === 'hard') return hardMove(state, opts?.budgetMs ?? HARD_BUDGET_MS);
  if (difficulty === 'medium') return mediumMove(state, opts?.budgetMs ?? MEDIUM_BUDGET_MS);
  return easyMove(state);
}

// ─── Analysis support (post-game, chess.com-style move grading) ─────────────
//
// Not part of live AI play — used by shared/game/analyzeGame.ts to grade a
// finished game move-by-move. Reuses the same minimax/evaluate machinery so
// "how good was this move" is judged by the same yardstick the AI itself uses.

export interface PositionEvaluation {
  bestAction: ComputerAction | null;
  bestScore: number;
  actualScore: number;
}

// Analysis isn't time-boxed, so it considers the full scored wall candidate set
// (searchWallCandidates caps at MAX_WALL_CANDIDATES) rather than the trimmed 6
// the live hard AI uses.
const ANALYSIS_MAX_ROOT_WALLS = MAX_WALL_CANDIDATES;

// Scores every candidate root action for the player to move in `state`, then
// reports the best of them alongside the score of the action actually played
// (`actualAction`) — even if that action wasn't among the enumerated
// candidates (e.g. a wall outside the top-K), in which case it's scored
// directly so a genuinely bad wall still gets graded accurately.
export function evaluateMove(
  state: GameState,
  actualAction: ComputerAction,
  depth: number,
  budgetMs: number,
): PositionEvaluation {
  const aiColor = state.currentTurn;
  const deadline = Date.now() + budgetMs;

  // Append the played action to the candidate set if it isn't already in it
  // (e.g. a wall outside the top-K), so it gets scored inside the SAME
  // iterative-deepening rounds — its grade is always depth-consistent with
  // the candidates it's compared against.
  const rootActions = enumerateRootActions(state, ANALYSIS_MAX_ROOT_WALLS);
  if (!rootActions.some((ra) => actionsEqual(ra.action, actualAction))) {
    try {
      const next = actualAction.type === 'move'
        ? applyMove(state, actualAction.direction, actualAction.landingOverride)
        : applyWall(state, actualAction.edge);
      rootActions.push({ action: actualAction, next });
    } catch { /* illegal log entry — graded as bestScore below */ }
  }

  const scored = scoreActionsIteratively(rootActions, aiColor, depth, deadline);

  let bestScore = -Infinity;
  let bestAction: ComputerAction | null = null;
  for (const { action, score } of scored) {
    if (score > bestScore) { bestScore = score; bestAction = action; }
  }

  const actualScore = scored.find((s) => actionsEqual(s.action, actualAction))?.score ?? bestScore;
  if (bestAction === null) { bestAction = actualAction; bestScore = actualScore; }

  return { bestAction, bestScore, actualScore };
}

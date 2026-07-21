import type { Edge, GameState, PieceColor, Position } from '@shared/types';
import type { ComputerAction } from './getComputerMove';
import { getAdjacentSquare } from './getAdjacentSquare';
import { getDeflectedJumps } from './getValidMoves';

// Client-only, like analyzeGame.ts — reconstructs "what action was taken" from
// two consecutive GameState snapshots. Online games have no server-exposed
// move history (the server only ever broadcasts full state), so this is how
// the analysis log gets built for online play: diff the previous broadcast
// against the new one. Not mirrored to server/src/game/ for the same reason
// analyzeGame.ts isn't — it's a client-side reconstruction, never authoritative.

const DIRECTIONS: Array<'up' | 'down' | 'left' | 'right'> = ['up', 'down', 'left', 'right'];

function samePosition(a: Position, b: Position): boolean {
  return a.row === b.row && a.col === b.col;
}

function sameEdge(a: Edge, b: Edge): boolean {
  return samePosition(a.from, b.from) && samePosition(a.to, b.to);
}

export interface InferredMove {
  color: PieceColor;
  action: ComputerAction;
}

// Returns null when no discernible move/wall happened (e.g. a timer_tick or
// game_over flag update reusing setGameState) or when the transition doesn't
// match any legal single-step, straight-jump, or deflected-jump pattern from
// `prev` — a desync/reconnect resync, not a real action worth logging.
export function inferMoveFromTransition(prev: GameState, next: GameState): InferredMove | null {
  if (prev.phase === 'game_over') return null;

  const color = prev.currentTurn;
  const before = color === 'red' ? prev.redPosition : prev.bluePosition;
  const after = color === 'red' ? next.redPosition : next.bluePosition;

  if (samePosition(before, after)) {
    // A single wall placement always adds exactly 2 edges (primary +
    // companion, per applyWall). On reconnect the server resends the room's
    // CURRENT state directly to the rejoining socket (handlers.ts), so `prev`
    // can be several actions stale — a gap of more than 2 means turns were
    // skipped, and guessing which single wall to attribute to `color` would
    // silently misattribute a real move to the wrong player. Bail instead;
    // a gap in the log is an acceptable, precedented failure mode here (see
    // analyzeGame.ts's own "stop safely" handling) — a wrong entry is not.
    if (next.placedWalls.length !== prev.placedWalls.length + 2) return null;
    const newEdge = next.placedWalls.find((e) => !prev.placedWalls.some((p) => sameEdge(p, e)));
    if (!newEdge) return null;
    return { color, action: { type: 'wall', edge: newEdge } };
  }

  for (const dir of DIRECTIONS) {
    const oneStep = getAdjacentSquare(before, dir);
    if (oneStep && samePosition(oneStep, after)) {
      return { color, action: { type: 'move', direction: dir } };
    }
    const twoStep = oneStep ? getAdjacentSquare(oneStep, dir) : null;
    if (twoStep && samePosition(twoStep, after)) {
      return { color, action: { type: 'move', direction: dir } };
    }
  }

  const deflected = getDeflectedJumps(prev).find((dj) => samePosition(dj.landPos, after));
  if (deflected) {
    return { color, action: { type: 'move', direction: deflected.jumpDir, landingOverride: deflected.landPos } };
  }

  return null;
}

import type { GameState, PieceColor, Position, TimerOption } from '@shared/types';
import { createInitialState } from './createInitialState';
import { applyMove } from './applyMove';
import { applyWall } from './applyWall';
import { checkWinner } from './checkWinner';
import { evaluateMove, type ComputerAction } from './getComputerMove';
import { moveName, wallName } from './notation';

// Client-only post-game analysis (local & VS Computer games) — not part of
// live AI play or the server's authoritative game logic, so this file is not
// mirrored to server/src/game/.

export type MoveClassification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveLogEntry {
  ply: number;
  color: PieceColor;
  action: ComputerAction;
}

export interface AnalyzedMove {
  ply: number;
  color: PieceColor;
  action: ComputerAction;
  bestAction: ComputerAction | null;
  notation: string; // chess-style notation of the move played, e.g. "e1→e2" or "e5v"
  bestNotation: string | null; // notation of the engine's preferred action, if different
  delta: number; // how far below the engine's best this move scored, >= 0
  classification: MoveClassification;
  redPerspectiveEval: number; // running position eval after this move, +red / -blue
}

// Builds the chess-style notation for an action taken by `color` from
// `beforeState`. Piece moves need the resulting position, so the caller passes
// the already-applied `afterState` for the played move; for the engine's best
// action (which is only hypothetical) it's applied here to derive the landing.
function notateAction(
  action: ComputerAction,
  color: PieceColor,
  beforeState: GameState,
  afterState: GameState,
): string {
  if (action.type === 'wall') return wallName(action.edge);
  const from = color === 'red' ? beforeState.redPosition : beforeState.bluePosition;
  const to = color === 'red' ? afterState.redPosition : afterState.bluePosition;
  return moveName(from, to);
}

function notateBest(action: ComputerAction, color: PieceColor, beforeState: GameState): string | null {
  try {
    if (action.type === 'wall') return wallName(action.edge);
    const after = applyMove(beforeState, action.direction, action.landingOverride);
    return notateAction(action, color, beforeState, after);
  } catch {
    return null;
  }
}

export interface GameAnalysis {
  moves: AnalyzedMove[];
  accuracy: { red: number; blue: number };
  blunderCount: { red: number; blue: number };
}

// Analysis isn't time-boxed the way live play is, so it searches a full ply
// deeper than the old grader (3→4) and considers the widened wall set — a real
// fidelity gain. We stop at depth 4 rather than the live "hard" depth 5 on
// purpose: measured on-device, depth 5 both takes ~1min for a full game AND
// routinely blows the per-move budget (truncating to inconsistent partial-depth
// scores). Depth 4 completes cleanly under budget on a phone (~15-25s total),
// so every ply gets a consistent full-depth grade. The budget is a safety cap
// for pathological positions, not the common case.
const ANALYSIS_DEPTH = 4;
const ANALYSIS_BUDGET_MS = 1200;

// Terminal (win/loss) positions score ±10000 in the engine, so a single move
// that walks into a forced loss produces a raw delta of ~10000 — enough to
// nuke the accuracy average to 0% on its own. Cap the delta at a value that
// is still unambiguously a blunder (>2× the blunder threshold) but stays on
// the same scale as ordinary positional deltas.
const DELTA_CAP = 10;

// Oscillation grading: the raw engine delta can't see repetition — when a
// position's eval is flat (most extremely: one side is already lost and every
// action scores the same), bouncing between two squares ties with the "best"
// action every single ply and grades as Best, rewarding pointless shuffling
// with a high accuracy figure. So analysis keeps a short history of each
// color's occupied squares and adds a per-revisit penalty to the played
// move's delta: the first return to a recent square grades at least an
// inaccuracy, and repeated bouncing escalates through mistake to blunder.
const REPEAT_WINDOW = 6;
const REPEAT_DELTA_PER_VISIT = 1.5;

// The eval sparkline shows relative advantage; mate-scale scores (±10000)
// would flatten every other bar to invisibility, so clamp for display.
const EVAL_DISPLAY_CLAMP = 12;

// Thresholds are in the same units as getComputerMove's evaluate() score
// (roughly: 2 points per square of BFS-distance swing). Empirically chosen,
// not derived from a calibrated model — tune here if grading feels off.
function classify(delta: number): MoveClassification {
  if (delta <= 0.15) return 'best';
  if (delta <= 0.75) return 'good';
  if (delta <= 2) return 'inaccuracy';
  if (delta <= 4.5) return 'mistake';
  return 'blunder';
}

// Converts average score loss into a 0-100 "accuracy" figure, chess.com-style.
// The scale factor is a heuristic (not a statistical fit) — matches classify()'s
// bands roughly enough that an all-"best" game reads ~100 and a blunder-heavy
// game reads well under 50.
function accuracyFromAvgDelta(avgDelta: number): number {
  return Math.max(0, Math.min(100, 100 - avgDelta * 8));
}

export interface AnalysisProgress {
  move: AnalyzedMove;
  // Running accuracy over the moves graded so far, so the UI can fill the tiles live.
  accuracy: { red: number; blue: number };
  done: number;
  total: number;
}

export interface AnalyzeCallbacks {
  // Fired after each ply is graded, enabling progressive rendering.
  onMove?: (progress: AnalysisProgress) => void;
  // Return false to abort early (e.g. the analysis screen unmounted) so a long
  // game doesn't keep burning CPU after the user has navigated away.
  shouldContinue?: () => boolean;
}

// Analyzes a full game move-by-move, yielding to the JS event loop between
// plies so a long game never freezes the UI thread. Emits each graded move via
// onMove so the screen can render results as they arrive instead of waiting for
// the whole game to finish.
export async function analyzeGameAsync(
  timerConfig: TimerOption,
  log: MoveLogEntry[],
  callbacks: AnalyzeCallbacks = {},
): Promise<GameAnalysis> {
  const { onMove, shouldContinue } = callbacks;
  let state: GameState = createInitialState(timerConfig || 5);
  const moves: AnalyzedMove[] = [];
  const deltaSum = { red: 0, blue: 0 };
  const counted = { red: 0, blue: 0 };
  const blunderCount = { red: 0, blue: 0 };
  // Squares each color occupied over its last REPEAT_WINDOW plies, for the
  // oscillation penalty. Seeded with the starting squares so an immediate
  // return to the start also counts as a revisit.
  const recentSquares: Record<PieceColor, Position[]> = {
    red: [state.redPosition],
    blue: [state.bluePosition],
  };

  const runningAccuracy = () => ({
    red: counted.red > 0 ? accuracyFromAvgDelta(deltaSum.red / counted.red) : 100,
    blue: counted.blue > 0 ? accuracyFromAvgDelta(deltaSum.blue / counted.blue) : 100,
  });

  for (let i = 0; i < log.length; i++) {
    if (shouldContinue && !shouldContinue()) break;
    const entry = log[i];
    if (checkWinner(state)) break; // log ran past the game's actual end — stop safely
    const { action, color } = entry;

    let next: GameState;
    try {
      next = action.type === 'move'
        ? applyMove(state, action.direction, action.landingOverride)
        : applyWall(state, action.edge);
    } catch {
      break; // corrupted/out-of-sync log entry — stop rather than throw
    }

    const evalResult = evaluateMove(state, action, ANALYSIS_DEPTH, ANALYSIS_BUDGET_MS);
    const engineDelta = Math.max(0, evalResult.bestScore - evalResult.actualScore);

    // Oscillation penalty: landing back on a recently-occupied square is
    // graded down even when the engine scores it as tied-best (see the
    // REPEAT_WINDOW comment above). Winning moves are exempt — stepping back
    // onto a recent square to reach the goal row is not shuffling.
    let repeatVisits = 0;
    if (action.type === 'move' && checkWinner(next) === null) {
      const landed = color === 'red' ? next.redPosition : next.bluePosition;
      repeatVisits = recentSquares[color]
        .filter((p) => p.row === landed.row && p.col === landed.col).length;
    }

    const delta = Math.min(DELTA_CAP, engineDelta + repeatVisits * REPEAT_DELTA_PER_VISIT);
    const classification = classify(delta);

    deltaSum[color] += delta;
    counted[color] += 1;
    if (classification === 'blunder') blunderCount[color] += 1;

    if (action.type === 'move') {
      const landed = color === 'red' ? next.redPosition : next.bluePosition;
      recentSquares[color].push(landed);
      if (recentSquares[color].length > REPEAT_WINDOW) recentSquares[color].shift();
    }

    const notation = notateAction(action, color, state, next);
    // When the grade dropped purely because of repetition, the engine's "best"
    // can be the very move that was played — suppress the suggestion then.
    let bestNotation =
      evalResult.bestAction && classification !== 'best'
        ? notateBest(evalResult.bestAction, color, state)
        : null;
    if (bestNotation === notation) bestNotation = null;

    state = next;

    const analyzed: AnalyzedMove = {
      ply: entry.ply,
      color,
      action,
      bestAction: evalResult.bestAction,
      notation,
      bestNotation,
      delta,
      classification,
      redPerspectiveEval: Math.max(
        -EVAL_DISPLAY_CLAMP,
        Math.min(EVAL_DISPLAY_CLAMP, color === 'red' ? evalResult.actualScore : -evalResult.actualScore),
      ),
    };
    moves.push(analyzed);

    onMove?.({ move: analyzed, accuracy: runningAccuracy(), done: i + 1, total: log.length });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return { moves, accuracy: runningAccuracy(), blunderCount };
}

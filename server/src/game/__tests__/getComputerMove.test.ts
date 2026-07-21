import { getComputerMove } from '../getComputerMove';
import type { AiDifficulty } from '../getComputerMove';
import { createInitialState } from '../createInitialState';
import { applyMove } from '../applyMove';
import { applyWall } from '../applyWall';
import { checkWinner } from '../checkWinner';
import type { GameState } from '@shared/types';

const DIFFICULTIES: AiDifficulty[] = ['easy', 'medium', 'hard', 'expert'];

describe('getComputerMove', () => {
  it.each(DIFFICULTIES)('%s returns an applicable action from the initial state', (difficulty) => {
    const state = createInitialState(5);
    const action = getComputerMove(state, difficulty);
    if (action.type === 'move') {
      expect(() => applyMove(state, action.direction, action.landingOverride)).not.toThrow();
    } else {
      expect(() => applyWall(state, action.edge)).not.toThrow();
    }
  });

  // Easy is excluded: it can randomly spend a wall instead of taking the win.
  it.each(['medium', 'hard', 'expert'] as AiDifficulty[])('%s seizes an immediate win', (difficulty) => {
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 7, col: 4 },
      bluePosition: { row: 4, col: 0 },
      currentTurn: 'red',
    };
    const action = getComputerMove(state, difficulty);
    expect(action.type).toBe('move');
    if (action.type === 'move') {
      const next = applyMove(state, action.direction, action.landingOverride);
      expect(checkWinner(next)).toBe('red');
    }
  });

  it('hard stops the opponent from winning next turn when a blocking wall exists', () => {
    // Blue (goal row 0) is one step from winning; red (AI) is far from its goal.
    // The only way hard avoids losing on the next turn is a wall in front of blue.
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 1, col: 8 },
      bluePosition: { row: 1, col: 0 },
      currentTurn: 'red',
    };
    const action = getComputerMove(state, 'hard');
    expect(action.type).toBe('wall');
    if (action.type === 'wall') {
      const next = applyWall(state, action.edge);
      // After the wall, blue must not be able to reach row 0 in one move.
      const blueUp = { row: 0, col: 0 };
      const blocked = next.placedWalls.some(
        (w) =>
          (w.from.row === blueUp.row && w.from.col === blueUp.col &&
           w.to.row === state.bluePosition.row && w.to.col === state.bluePosition.col),
      );
      expect(blocked).toBe(true);
    }
  });
});

// Regression tests for the truncated-search bug: on slow devices the old code
// let the time budget expire inside the first root action's subtree, scored
// ONLY that action (the first getValidMoves direction — 'up', i.e. backwards
// for red), and never reached the wall candidates. The fix (iterative
// deepening) must keep the AI sane at ANY budget, so these tests starve it.
describe('starved compute budget (slow device simulation)', () => {
  it.each(['medium', 'hard', 'expert'] as AiDifficulty[])(
    '%s never moves backwards from a midgame race with a 1ms budget',
    (difficulty) => {
      const state: GameState = {
        ...createInitialState(5),
        redPosition: { row: 2, col: 4 },
        bluePosition: { row: 6, col: 4 },
        currentTurn: 'red',
      };
      const action = getComputerMove(state, difficulty, { budgetMs: 1 });
      if (action.type === 'move') {
        const next = applyMove(state, action.direction, action.landingOverride);
        // Red's goal is row 8 — a sane engine never retreats toward row 0 here.
        expect(next.redPosition.row).toBeGreaterThanOrEqual(2);
      } else {
        expect(() => applyWall(state, action.edge)).not.toThrow();
      }
    },
  );

  it('hard with a 10ms budget plays a full game vs a forward-marching opponent without ever retreating', () => {
    const { getValidMoves } = require('../getValidMoves') as typeof import('../getValidMoves');
    let state = createInitialState(5);
    let backwardMoves = 0;
    let wallsPlaced = 0;

    for (let turn = 0; turn < 80 && !checkWinner(state); turn++) {
      if (state.currentTurn === 'red') {
        const action = getComputerMove(state, 'hard', { budgetMs: 10 });
        if (action.type === 'move') {
          const before = state.redPosition.row;
          state = applyMove(state, action.direction, action.landingOverride);
          if (state.redPosition.row < before) backwardMoves++;
        } else {
          state = applyWall(state, action.edge);
          wallsPlaced++;
        }
      } else {
        const valid = getValidMoves(state);
        const dir = valid.includes('up') ? 'up' : valid[0];
        state = applyMove(state, dir);
      }
    }

    // The exact outcome depends on jump parity, but a sane engine at ANY
    // budget must never shuffle backwards, and must fight with walls (or win
    // outright) rather than losing passively to a naive forward march.
    expect(backwardMoves).toBe(0);
    const winner = checkWinner(state);
    expect(winner === 'red' || wallsPlaced > 0).toBe(true);
    expect(winner).not.toBeNull(); // game must actually finish inside the cap
  }, 60000);
});

// Regression tests for the "burns all walls, then oscillates helplessly"
// failure seen in a real game: hard spent all 10 walls without ever cutting
// the opponent's actual route, then had nothing left when the opponent found
// a clear path and shuffled between the same two squares for 15+ turns while
// the opponent walked in unopposed.
describe('wall reservation (hard must always keep 1-2 walls unless forced)', () => {
  it('reserves its last wall when the opponent is not close to winning', () => {
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 4, col: 4 },
      bluePosition: { row: 8, col: 4 }, // blue at its own start — far from goal
      redWallsRemaining: 1,
      blueWallsRemaining: 3,
      currentTurn: 'red',
    };
    const action = getComputerMove(state, 'hard');
    expect(action.type).not.toBe('wall');
  });

  it('still spends its LAST wall when the opponent is genuinely about to win', () => {
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 4, col: 4 }, // too far to stop blue by moving
      bluePosition: { row: 1, col: 4 }, // one step from its goal (row 0)
      redWallsRemaining: 1,
      blueWallsRemaining: 3,
      currentTurn: 'red',
    };
    const action = getComputerMove(state, 'hard');
    expect(action.type).toBe('wall');
  });
});

// Expert drops hard's early/mid wall rationing (the deeper search decides
// freely) but MUST keep the explicit emergency reserve — no feasible search
// depth can discover "save the last wall for later" on its own.
describe('expert wall behavior (un-rationed, emergency reserve kept)', () => {
  it('reserves its last wall when the opponent is not close to winning', () => {
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 4, col: 4 },
      bluePosition: { row: 8, col: 4 }, // blue at its own start — far from goal
      redWallsRemaining: 1,
      blueWallsRemaining: 3,
      currentTurn: 'red',
    };
    const action = getComputerMove(state, 'expert', { budgetMs: 500 });
    expect(action.type).not.toBe('wall');
  });

  it('still spends its LAST wall when the opponent is genuinely about to win', () => {
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 4, col: 4 }, // too far to stop blue by moving
      bluePosition: { row: 1, col: 4 }, // one step from its goal (row 0)
      redWallsRemaining: 1,
      blueWallsRemaining: 3,
      currentTurn: 'red',
    };
    const action = getComputerMove(state, 'expert', { budgetMs: 500 });
    expect(action.type).toBe('wall');
  });

  it('stops the opponent from winning next turn when a blocking wall exists', () => {
    const state: GameState = {
      ...createInitialState(5),
      redPosition: { row: 1, col: 8 },
      bluePosition: { row: 1, col: 0 },
      currentTurn: 'red',
    };
    const action = getComputerMove(state, 'expert', { budgetMs: 500 });
    expect(action.type).toBe('wall');
  });
});

// Regression test for the multi-turn oscillation itself: getComputerMove has
// no memory across calls, so a 2-cycle (bounce between the same two squares)
// can look locally fine every single turn even though it makes zero progress
// across many turns. Runs a long simulated game and checks that hard's own
// position never repeats excessively within a short recent window — a loose
// but effective regression guard against the AI getting stuck shuffling.
describe('anti-oscillation (hard/expert must not get stuck bouncing between squares)', () => {
  // Expert runs with a reduced budget so the full-game simulation stays fast;
  // the repetition penalty is applied outside the search, so it is exercised
  // identically at any budget.
  it.each([
    ['hard', undefined],
    ['expert', 300],
  ] as Array<[AiDifficulty, number | undefined]>)(
    '%s never revisits the same square more than 3 times within its last 6 moves, over a full game',
    (difficulty, budgetMs) => {
    const { getValidMoves } = require('../getValidMoves') as typeof import('../getValidMoves');
    let state = createInitialState(5);
    const redPositions: Array<{ row: number; col: number }> = [];

    for (let turn = 0; turn < 100 && !checkWinner(state); turn++) {
      if (state.currentTurn === 'red') {
        const action = getComputerMove(state, difficulty, budgetMs ? { budgetMs } : undefined);
        state = action.type === 'move'
          ? applyMove(state, action.direction, action.landingOverride)
          : applyWall(state, action.edge);
        redPositions.push(state.redPosition);
      } else {
        const valid = getValidMoves(state);
        const dir = valid.includes('up') ? 'up' : valid[0];
        state = applyMove(state, dir);
      }
    }

    for (let i = 6; i <= redPositions.length; i++) {
      const window = redPositions.slice(i - 6, i);
      const counts = new Map<string, number>();
      for (const p of window) {
        const key = `${p.row},${p.col}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const maxRepeats = Math.max(...counts.values());
      expect(maxRepeats).toBeLessThanOrEqual(3);
    }
  }, 60000);
});

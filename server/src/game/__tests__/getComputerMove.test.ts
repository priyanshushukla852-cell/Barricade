import { getComputerMove } from '../getComputerMove';
import type { AiDifficulty } from '../getComputerMove';
import { createInitialState } from '../createInitialState';
import { applyMove } from '../applyMove';
import { applyWall } from '../applyWall';
import { checkWinner } from '../checkWinner';
import type { GameState } from '@shared/types';

const DIFFICULTIES: AiDifficulty[] = ['easy', 'medium', 'hard'];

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
  it.each(['medium', 'hard'] as AiDifficulty[])('%s seizes an immediate win', (difficulty) => {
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
  it.each(['medium', 'hard'] as AiDifficulty[])(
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

// notation.ts lives in shared/game (client-only analysis helper, not mirrored
// to server/src/game). Tested here to reuse the server's ts-jest + @shared setup.
import { squareName, wallName, moveName } from '@shared/game';
import { normalizeEdge } from '@shared/game';
import type { Edge } from '@shared/types';

describe('squareName', () => {
  it('maps the four corners with rank 1 at the bottom', () => {
    expect(squareName({ row: 8, col: 0 })).toBe('a1'); // bottom-left
    expect(squareName({ row: 8, col: 8 })).toBe('i1'); // bottom-right
    expect(squareName({ row: 0, col: 0 })).toBe('a9'); // top-left
    expect(squareName({ row: 0, col: 8 })).toBe('i9'); // top-right
  });

  it('names the starting squares e1 (blue) and e9 (red)', () => {
    expect(squareName({ row: 8, col: 4 })).toBe('e1'); // blue start
    expect(squareName({ row: 0, col: 4 })).toBe('e9'); // red start
  });
});

describe('moveName', () => {
  it('renders from→to, including a 2-square jump', () => {
    expect(moveName({ row: 8, col: 4 }, { row: 7, col: 4 })).toBe('e1→e2');
    expect(moveName({ row: 5, col: 4 }, { row: 3, col: 4 })).toBe('e4→e6'); // jump
  });
});

describe('wallName', () => {
  it('names a horizontal wall (blocks vertical movement) with H and the bottom-left anchor', () => {
    // Edge between (0,4) and (1,4): same column → horizontal bar. Anchor = (1,4) = e8.
    const edge: Edge = normalizeEdge({ from: { row: 0, col: 4 }, to: { row: 1, col: 4 } });
    expect(wallName(edge)).toBe('e8H');
  });

  it('names a vertical wall (blocks horizontal movement) with V and the bottom-left anchor', () => {
    // Edge between (3,4) and (3,5): same row → vertical bar. Anchor = (4,4) = e5.
    const edge: Edge = normalizeEdge({ from: { row: 3, col: 4 }, to: { row: 3, col: 5 } });
    expect(wallName(edge)).toBe('e5V');
  });

  it('is orientation-independent of edge direction (normalizes first)', () => {
    const forward: Edge = { from: { row: 3, col: 4 }, to: { row: 3, col: 5 } };
    const reversed: Edge = { from: { row: 3, col: 5 }, to: { row: 3, col: 4 } };
    expect(wallName(reversed)).toBe(wallName(forward));
  });
});

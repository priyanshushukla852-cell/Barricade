import type { Edge, Position } from '@shared/types';
import { normalizeEdge } from './normalizeEdge';

// Chess-style coordinate notation for the 9×9 board (Barricade ≈ Quoridor, so
// this follows the Quoridor convention). Absolute — fixed to the board, not the
// viewer — so a square name means the same thing for both players and in the
// saved game record.
//
//   Files a–i  = columns 0–8, left → right
//   Ranks 1–9  = rows 8–0,   bottom → top   (bottom-left square = a1)
//
// So Blue starts on e1 (goal: rank 9) and Red starts on e9 (goal: rank 1).

export function squareName(pos: Position): string {
  const file = String.fromCharCode(97 + pos.col); // 'a'..'i'
  const rank = 9 - pos.row; // row 8 → 1 (bottom), row 0 → 9 (top)
  return `${file}${rank}`;
}

// Names a wall by its 2-unit bar. The orientation flag is capitalized so it
// stands apart from the lowercase file letter (e5V reads clearer than e5v).
// Follows getCompanionEdge:
//   from.row === to.row → 'V' (vertical bar, blocks horizontal movement)
//   from.col === to.col → 'H' (horizontal bar, blocks vertical movement)
// The anchor is the bottom-left cell of the wall's 2×2 footprint — always the
// normalized edge's `from` cell shifted one row down — giving names like e5V / e8H.
export function wallName(edge: Edge): string {
  const norm = normalizeEdge(edge);
  const orientation = norm.from.row === norm.to.row ? 'V' : 'H';
  const anchor: Position = { row: norm.from.row + 1, col: norm.from.col };
  return `${squareName(anchor)}${orientation}`;
}

// "e1→e2" for a piece move (jumps read naturally as a 2-square delta, e.g. e4→e6).
export function moveName(from: Position, to: Position): string {
  return `${squareName(from)}→${squareName(to)}`;
}

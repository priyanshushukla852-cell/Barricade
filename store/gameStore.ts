import { create } from 'zustand';
import type { Direction, Edge, GameState, PieceColor, Position } from '@shared/types';
import { playMoveSound, playWallSound } from '../lib/gameSounds';

// A pristine createInitialState() output — used to recognize "a new game just
// started" so that transition isn't misread as a move/wall (positions and
// wall counts reset all at once, which would otherwise look like a giant
// diff against whatever the previous game ended on).
function isFreshGame(gs: GameState): boolean {
  return gs.placedWalls.length === 0 && gs.redWallsRemaining === 10 && gs.blueWallsRemaining === 10;
}

function samePosition(a: Position, b: Position): boolean {
  return a.row === b.row && a.col === b.col;
}

// Every mode (local/computer/online) funnels its post-action state through
// setGameState, so diffing here — rather than in per-mode handlers — is the
// one place that catches a move or wall placement regardless of source.
function playSoundForTransition(prev: GameState | null, next: GameState | null): void {
  if (!prev || !next || isFreshGame(next)) return;
  const moved = !samePosition(prev.redPosition, next.redPosition) || !samePosition(prev.bluePosition, next.bluePosition);
  if (moved) {
    playMoveSound();
  } else if (next.placedWalls.length > prev.placedWalls.length) {
    playWallSound();
  }
}

export interface DeflectedJumpEntry {
  jumpDir: Direction;
  landPos: Position;
}

interface GameStoreState {
  gameState: GameState | null;
  playerColor: PieceColor | null;
  roomCode: string | null;
  boardOrigin: { x: number; y: number } | null;
  highlightedSquares: Position[];
  deflectedJumps: DeflectedJumpEntry[];
  draggingWall: boolean;
  wallPreview: Edge | null;
  wallPreviewValid: boolean;
  reconnecting: boolean;
}

interface GameStoreActions {
  setGameState: (gs: GameState | null) => void;
  setPlayerColor: (color: PieceColor | null) => void;
  setRoomCode: (code: string | null) => void;
  setBoardOrigin: (origin: { x: number; y: number } | null) => void;
  setHighlightedSquares: (squares: Position[], deflected?: DeflectedJumpEntry[]) => void;
  setDraggingWall: (val: boolean) => void;
  setWallPreview: (edge: Edge | null, valid: boolean) => void;
  setReconnecting: (val: boolean) => void;
  clearSelection: () => void;
}

export const useGameStore = create<GameStoreState & GameStoreActions>()((set, get) => ({
  gameState: null,
  playerColor: null,
  roomCode: null,
  boardOrigin: null,
  highlightedSquares: [],
  deflectedJumps: [],
  draggingWall: false,
  wallPreview: null,
  wallPreviewValid: false,
  reconnecting: false,

  setGameState: (gs) => {
    playSoundForTransition(get().gameState, gs ?? null);
    set({ gameState: gs ?? null });
  },
  setPlayerColor: (color) => set({ playerColor: color }),
  setRoomCode: (code) => set({ roomCode: code }),
  setBoardOrigin: (origin) => set({ boardOrigin: origin }),
  setHighlightedSquares: (squares, deflected = []) =>
    set({ highlightedSquares: squares, deflectedJumps: deflected }),
  setDraggingWall: (val) => set({ draggingWall: val }),
  setWallPreview: (edge, valid) => set({ wallPreview: edge, wallPreviewValid: valid }),
  setReconnecting: (val) => set({ reconnecting: val }),
  clearSelection: () =>
    set({ highlightedSquares: [], deflectedJumps: [], draggingWall: false, wallPreview: null, wallPreviewValid: false }),
}));

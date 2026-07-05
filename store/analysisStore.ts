import { create } from 'zustand';
import type { PieceColor } from '@shared/types';
import type { ComputerAction, MoveLogEntry } from '@shared/game';

// Records the move-by-move history of the current local / VS Computer game so
// it can be replayed and graded on the Analysis screen after the game ends.
// Online games are never recorded here — the server is authoritative for
// those and doesn't currently expose a move history to the client.
interface AnalysisStoreState {
  moveLog: MoveLogEntry[];
}

interface AnalysisStoreActions {
  resetLog: () => void;
  recordMove: (color: PieceColor, action: ComputerAction) => void;
}

export const useAnalysisStore = create<AnalysisStoreState & AnalysisStoreActions>()((set, get) => ({
  moveLog: [],

  resetLog: () => set({ moveLog: [] }),
  recordMove: (color, action) =>
    set({ moveLog: [...get().moveLog, { ply: get().moveLog.length, color, action }] }),
}));

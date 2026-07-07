import type { MoveClassification } from '@shared/game';

export const CLASSIFICATION_LABEL: Record<MoveClassification, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

// Deliberately outside the red/blue player-identity hues so a tag is never
// mistaken for "whose move" — the tag always ships with its text label too.
export const CLASSIFICATION_COLOR: Record<MoveClassification, string> = {
  best: '#2E9E5B',
  good: '#3E9E8F',
  inaccuracy: '#D9A441',
  mistake: '#E0812F',
  blunder: '#B23A3A',
};

// Classifications worth flagging directly on the eval chart. "Best"/"Good"
// stay undotted so the chart stays quiet — only the moves that need a second
// look draw the eye, per the move list right below.
export const FLAGGED_CLASSIFICATIONS: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'blunder',
]);

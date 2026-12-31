export type LineupSlot = {
  readonly position: string;
  readonly eligiblePositions: readonly string[];
};

export type LineupInput = {
  playerId?: unknown;
  nhlPos?: unknown;
  dailyPos?: unknown;
  bestPos?: unknown;
  fullPos?: unknown;
  GP?: unknown;
  Rating?: unknown;
  posGroup?: unknown;
  lineupAccountingFinalized?: unknown;
};

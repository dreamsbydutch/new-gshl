export type LineupSlot = {
  position: string;
  eligiblePositions: readonly string[];
};
export type LineupMode = "full-reset" | "pin-slots" | "retain-starters";
export type RatedPlayer = {
  id: string;
  rating: number;
  positions: readonly string[];
  starter?: string;
  played?: boolean;
};

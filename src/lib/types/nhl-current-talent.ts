import type { NhlConditionalTalentPrediction } from "./nhl-conditional-talent";
import type { Doc } from "../../../convex/_generated/dataModel";

export type NhlTalentProfile = Pick<
  Doc<"players">,
  | "nhlApiId"
  | "fullName"
  | "posGroup"
  | "nhlTeam"
  | "overallRating"
  | "country"
  | "handedness"
  | "nhlPos"
> & { id: string };

export interface NhlCurrentTalentSnapshot {
  version: "nhl-current-talent-v1";
  units: "goals-above-replacement-per-60-minutes";
  prediction: NhlConditionalTalentPrediction;
  ratePer60: number | null;
  basis: "preseason-only" | "current-unrated" | "current-season-update";
  currentMinutes: number;
  currentSeasonWeight: number;
  sourceFetchedAt: number | null;
  /** The paired replay excluded players with no preseason estimate. */
  status: NhlConditionalTalentPrediction["status"] | "limited-history";
}

export interface NhlNightlySignals {
  games: number;
  through: string;
  players: Record<number, { pos: string; value: number }>;
}

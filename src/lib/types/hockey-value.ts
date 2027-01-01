import type { HockeyPosition } from "./hockey-ratings";

export interface PlayerTalent {
  position: HockeyPosition;
  /** Hockey Talent today. */
  rating: number;
}

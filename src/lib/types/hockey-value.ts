import type { HockeyPosition } from "./hockey-ratings";

export type HockeyContractSort = "salary" | "season" | "talent";

export interface HockeyContractSeason {
  seasonStartYear: number;
  /** Null when the season has no rating to show. */
  rating: number | null;
  state: "rated" | "no-games" | "in-progress" | "future" | "not-covered";
}

/** What a player has done, and is now, next to what the contract pays. */
export interface HockeyContractRatings {
  seasons: readonly HockeyContractSeason[];
  /** Mean season rating, only when every completed season is covered. */
  average: number | null;
  completed: number;
  covered: number;
  /** Talent today, while the contract still has seasons left. */
  talent: number | null;
}

export interface HockeyRate {
  position: HockeyPosition;
  /** Goals an hour above a fringe player at the same position. */
  goalsPer60: number;
}

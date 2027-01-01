/** Verified regular-season NHL cohorts, the input to the lineup usage forecast. */
export type NhlCohortPosition = "F" | "D" | "G";
export interface NhlCohortPlayer {
  nhlPlayerId: number;
  position: NhlCohortPosition;
  games: number;
  minutes: number;
  goalsAboveReplacement: number | null;
  age: number | null;
  /** Optional verified season club set; unordered and not a trade timeline. */
  teams?: readonly string[];
}
export interface NhlCohortSeason {
  /** Ending year: 2024 means 2023–24. */
  year: number;
  seasonComplete: boolean;
  officialCohortComplete: boolean;
  /** Actual league games × 2 / NHL teams, never the player's own games. */
  teamGames: number;
  modelVersion: string;
  /** Every official positive-GP player; unsupported model values remain null. */
  players: readonly NhlCohortPlayer[];
}
export interface NhlSeasonCohorts {
  seasons: readonly NhlCohortSeason[];
}

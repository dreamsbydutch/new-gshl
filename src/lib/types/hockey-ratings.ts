export type HockeyPosition = "F" | "D" | "G";

export interface HockeyRatingRow {
  nhlPlayerId: number;
  name: string;
  position: HockeyPosition;
  /** Clubs played for this season, in order. */
  teams: readonly string[];
  /** Places are only among players who have appeared this season. */
  talent: {
    rating: number;
    rank: number | null;
    positionRank: number | null;
  };
}

export interface HockeyRatings {
  /** The year the season ends. */
  season: number;
  through: string;
  rows: readonly HockeyRatingRow[];
  /** Players who have appeared this season, by position. */
  counts: Readonly<Record<HockeyPosition | "all", number>>;
}

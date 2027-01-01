export type HockeyPosition = "F" | "D" | "G";

/** One player's place among everyone rated on the same scale. */
export interface HockeyRatingPlace {
  rating: number;
  rank: number;
  positionRank: number;
}

export interface HockeyRatingRow {
  nhlPlayerId: number;
  name: string;
  position: HockeyPosition;
  /** Clubs played for that season, in order. */
  teams: readonly string[];
  /** Places are only among players who have appeared this season. */
  talent: {
    rating: number;
    rank: number | null;
    positionRank: number | null;
  } | null;
  season: HockeyRatingPlace | null;
  /** The published keeper grade, joined from the league's own players. */
  overall?: HockeyRatingPlace | null;
  contractValue?: HockeyRatingPlace | null;
  games: number;
  minutesPerGame: number | null;
  /** Today's goals an hour above a fringe player, in the nightly file. */
  goalsPer60?: number | null;
  /** Goals above a fringe player over a finished season of 82 games. */
  goals?: number;
}

export type HockeyOrdering = 
  | "talent"
  | "season"
  | "overall"
  | "contractValue";

export interface HockeyRatings {
  /** The year the season ends. */
  season: number;
  through: string;
  rows: readonly HockeyRatingRow[];
  /** Players who have appeared this season, by position. */
  counts: Readonly<Record<HockeyPosition | "all", number>>;
}

/** Finished seasons by the year they end, newest first. */
export type HockeySeasons = ReadonlyMap<number, readonly HockeyRatingRow[]>;

export interface HockeySeasonRating extends HockeyRatingPlace {
  season: number;
  games: number;
}

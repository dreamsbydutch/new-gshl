export type HockeyPosition = "F" | "D" | "G";

/** Each against regulars at the same position, on the Hockey Talent scale. Goalies have only defense and penalty kill. */
export interface HockeySides {
  offense: number | null;
  defense: number | null;
  /** Null for anyone under a fifth of the club's power-play time. */
  powerPlay: number | null;
  /** Null for anyone under a fifth of the club's penalty-kill time. */
  penaltyKill: number | null;
}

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
  /** Missing in files written before the sides existed, and for goalies in files before theirs did. */
  sides: HockeySides | null;
}

export interface HockeyRatings {
  /** The year the season ends. */
  season: number;
  through: string;
  rows: readonly HockeyRatingRow[];
  /** Players who have appeared this season, by position. */
  counts: Readonly<Record<HockeyPosition | "all", number>>;
}

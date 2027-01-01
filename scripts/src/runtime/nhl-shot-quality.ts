export type ShotTrainingRow = {
  gameId: number;
  date: string;
  eventId: number;
  goal: number;
  features: number[];
  /** Official four-digit manpower/goalie code, retained for diagnostics only. */
  situation?: string;
  /** Recorded shooting team relative to the official home team; diagnostic/experimental metadata. */
  shootingHome?: boolean;
  orientationSource?: "official-side" | "period-zone-consensus" | "event-zone";
};
export const SHOT_FEATURES = [
  "intercept",
  "distance/100",
  "distanceSquared/10000",
  "angle/90",
  "angleSquared/8100",
  "reboundWithin3s",
  "rushWithin5s",
  "emptyNet",
  "skaterAdvantage",
  "backhand",
  "slap",
  "tip",
  "deflected",
  "wraparound",
  "snap",
  "otherType",
] as const;

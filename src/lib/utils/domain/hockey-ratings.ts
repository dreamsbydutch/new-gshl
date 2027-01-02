import { z } from "zod";

import type {
  HockeyPosition,
  HockeyRatings,
  HockeySides,
} from "../../types/hockey-ratings";

/** Written by the nightly hockey job. See docs/operations/hockey-nightly.md. */
export const HOCKEY_RATINGS_URL =
  "https://raw.githubusercontent.com/dreamsbydutch/new-gshl/ratings-data/nhl-hockey-ratings.json";
export const HOCKEY_RATINGS_REFRESH_SECONDS = 3600;
/** Display rating of an average NHL regular on the v3.6 Softplus scale. */
export const AVERAGE_HOCKEY_RATING = 73;
/** Non-NHL fill-in baseline assigned to open spots on projected rosters. */
export const OPEN_ROSTER_SPOT_RATING = 30;

const id = z.number().int().positive();
const position = z.enum(["F", "D", "G"]);
const rating = z.number().finite();
const games = z.number().int().nonnegative();
const side = rating.nullable();
/** Offense, defense, power play and penalty kill. */
const sides = z.tuple([side, side, side, side]);
/** The app reads Talent, its sides and games played. The other columns are ignored. */
const feed = z.object({
  version: z.literal("hockey-ratings-v1"),
  season: z.number().int(),
  through: z.string().regex(/^\d{4}-\d\d-\d\d$/),
  players: z
    .array(
      z
        .tuple([
          id,
          z.string().min(1),
          position,
          z.string(),
          rating,
          z.unknown(),
          games,
          z.unknown(),
        ])
        .rest(sides),
    )
    .min(1),
});
function named(found: z.infer<typeof sides> | undefined): HockeySides | null {
  if (!found || found.every((value) => value == null)) return null;
  const [offense, defense, powerPlay, penaltyKill] = found;
  return { offense, defense, powerPlay, penaltyKill };
}
const clubs = (text: string) => (text ? text.split("/") : []);

/** Places from the best rating down. Equal ratings share a place. */
function places(
  rows: readonly { id: number; position: HockeyPosition; rating: number }[],
) {
  const found = new Map<number, { rank: number; positionRank: number }>();
  const last = new Map<
    string,
    { rating: number; rank: number; seen: number }
  >();
  const place = (group: string, value: number) => {
    const before = last.get(group);
    const seen = (before?.seen ?? 0) + 1;
    const rank = before?.rating === value ? before.rank : seen;
    last.set(group, { rating: value, rank, seen });
    return rank;
  };
  for (const row of [...rows].sort((a, b) => b.rating - a.rating))
    found.set(row.id, {
      rank: place("all", row.rating),
      positionRank: place(row.position, row.rating),
    });
  return found;
}

function count(rows: readonly { position: HockeyPosition }[]) {
  const counts = { all: rows.length, F: 0, D: 0, G: 0 };
  for (const row of rows) counts[row.position]++;
  return counts;
}

export const hockeyRatingsSchema = feed.transform((data): HockeyRatings => {
  const active = data.players.filter((row) => row[6] > 0);
  const talent = places(
    active.map((row) => ({ id: row[0], position: row[2], rating: row[4] })),
  );
  return {
    season: data.season,
    through: data.through,
    counts: count(active.map((row) => ({ position: row[2] }))),
    rows: data.players.map((row) => {
      const [nhlPlayerId, name, pos, teams, now] = row;
      return {
        nhlPlayerId,
        name,
        position: pos,
        teams: clubs(teams),
        talent: {
          rating: now,
          rank: talent.get(nhlPlayerId)?.rank ?? null,
          positionRank: talent.get(nhlPlayerId)?.positionRank ?? null,
        },
        sides: named(row[8]),
      };
    }),
  };
});

/** Team averages sit close together, so they keep one decimal. */
export function formatTeamHockeyRating(value: number | null | undefined) {
  return value == null ? "—" : value.toFixed(1);
}

/** Whole numbers: the usual error is several points, so decimals mislead. */
export function formatHockeyRating(value: number | null | undefined) {
  return value == null ? "—" : String(Math.round(value));
}

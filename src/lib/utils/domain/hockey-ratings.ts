import { z } from "zod";

import type {
  HockeyPosition,
  HockeyRatingRow,
  HockeyRatings,
  HockeySeasonRating,
  HockeySeasons,
} from "../../types/hockey-ratings";

/** Written by the nightly hockey job. See docs/operations/hockey-nightly.md. */
export const HOCKEY_RATINGS_URL =
  "https://raw.githubusercontent.com/dreamsbydutch/new-gshl/ratings-data/nhl-hockey-ratings.json";
export const HOCKEY_RATINGS_REFRESH_SECONDS = 3600;

const id = z.number().int().positive();
const position = z.enum(["F", "D", "G"]);
const rating = z.number().finite();
const games = z.number().int().nonnegative();
const minutes = z.number().nonnegative();
const feed = z.object({
  version: z.literal("hockey-ratings-v1"),
  season: z.number().int(),
  through: z.string().regex(/^\d{4}-\d\d-\d\d$/),
  players: z
    .array(
      z.tuple([
        id,
        z.string().min(1),
        position,
        z.string(),
        rating,
        rating.nullable(),
        games,
        minutes.nullable(),
      ]),
    )
    .min(1),
});
/** Finished seasons. Each lists its players from the best rating down. */
const finished = z.object({
  version: z.literal("hockey-season-ratings-v1"),
  names: z.record(z.string()),
  seasons: z.record(
    z.array(
      z.tuple([id, position, z.string(), rating, games, minutes, rating]),
    ),
  ),
});
export type HockeySeasonFile = z.input<typeof finished>;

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
  const active = data.players.filter((row) => row[5] !== null);
  const rated = (column: 4 | 5) =>
    places(
      active.map((row) => ({
        id: row[0],
        position: row[2],
        rating: row[column]!,
      })),
    );
  const talent = rated(4),
    season = rated(5);
  return {
    season: data.season,
    through: data.through,
    counts: count(active.map((row) => ({ position: row[2] }))),
    rows: data.players.map(
      ([nhlPlayerId, name, pos, teams, now, year, played]) => ({
        nhlPlayerId,
        name,
        position: pos,
        teams: clubs(teams),
        talent: {
          rating: now,
          rank: talent.get(nhlPlayerId)?.rank ?? null,
          positionRank: talent.get(nhlPlayerId)?.positionRank ?? null,
        },
        season:
          year === null ? null : { rating: year, ...season.get(nhlPlayerId)! },
        games: played,
      }),
    ),
  };
});

/** Finished seasons, newest first, each from the best rating down. */
export function parseSeasonRatings(input: unknown): HockeySeasons {
  const data = finished.parse(input);
  return new Map(
    Object.entries(data.seasons)
      .map(([year, rows]): [number, HockeyRatingRow[]] => {
        const seen = { F: 0, D: 0, G: 0 };
        return [
          Number(year),
          rows.map(([nhlPlayerId, pos, teams, value, played], i) => ({
            nhlPlayerId,
            name: data.names[nhlPlayerId] ?? "Unknown player",
            position: pos,
            teams: clubs(teams),
            talent: null,
            season: { rating: value, rank: i + 1, positionRank: ++seen[pos] },
            games: played,
          })),
        ];
      })
      .sort(([a], [b]) => b - a),
  );
}

/** One player's finished seasons, newest first. */
export function playerSeasonRatings(
  nhlPlayerId: number,
  seasons: HockeySeasons,
): HockeySeasonRating[] {
  return [...seasons].flatMap(([season, rows]) => {
    const row = rows.find((r) => r.nhlPlayerId === nhlPlayerId);
    return row?.season ? [{ season, games: row.games, ...row.season }] : [];
  });
}

/** Team averages sit close together, so they keep one decimal. */
export function formatTeamHockeyRating(value: number | null | undefined) {
  return value == null ? "—" : value.toFixed(1);
}

/** Whole numbers: the usual error is several points, so decimals mislead. */
export function formatHockeyRating(value: number | null | undefined) {
  return value == null ? "—" : String(Math.round(value));
}

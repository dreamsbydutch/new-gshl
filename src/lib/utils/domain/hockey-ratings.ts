import { z } from "zod";

import type {
  HockeyOrdering,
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

/** Seasons in src/lib/data/nhl-season-ratings.json, by the year they end. */
export const FINISHED_HOCKEY_SEASONS = [
  2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017,
] as const;

const id = z.number().int().positive();
const position = z.enum(["F", "D", "G"]);
const rating = z.number().finite();
const games = z.number().int().nonnegative();
const minutes = z.number().nonnegative();
const feedFields = z.object({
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
  /** In the order of the players. Files from before 2027 have none. */
  rates: z.array(rating).optional(),
});
const feed = feedFields.refine(
  (data) => !data.rates || data.rates.length === data.players.length,
  "Every player needs a rate",
);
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
      ([nhlPlayerId, name, pos, teams, now, year, played, perGame], i) => ({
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
        minutesPerGame: perGame,
        goalsPer60: data.rates?.[i] ?? null,
      }),
    ),
  };
});

/** Finished seasons, newest first, each ready for the same table. */
export function parseSeasonRatings(input: unknown): HockeySeasons {
  const data = finished.parse(input);
  return new Map(
    Object.entries(data.seasons)
      .map(([year, rows]): [number, HockeyRatingRow[]] => {
        const seen = { F: 0, D: 0, G: 0 };
        return [
          Number(year),
          rows.map(
            ([nhlPlayerId, pos, teams, value, played, perGame, goals], i) => ({
              nhlPlayerId,
              name: data.names[nhlPlayerId] ?? "Unknown player",
              position: pos,
              teams: clubs(teams),
              talent: null,
              season: { rating: value, rank: i + 1, positionRank: ++seen[pos] },
              games: played,
              minutesPerGame: perGame,
              goals,
            }),
          ),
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

type FantasyRatings = {
  nhlPlayerId: number | null;
  overall?: unknown;
  contractValue?: unknown;
};

function publishedPlaces(
  rows: readonly HockeyRatingRow[],
  players: readonly FantasyRatings[],
  key: "overall" | "contractValue",
) {
  const values = new Map<number, number>();
  for (const player of players) {
    const { nhlPlayerId, [key]: published } = player;
    if (nhlPlayerId === null || published == null) continue;
    if (typeof published === "string" && !published.trim()) continue;
    const value = Number(published);
    if (Number.isFinite(value)) values.set(nhlPlayerId, value);
  }
  const found = places(
    rows.flatMap(({ nhlPlayerId: id, position }) => {
      const rating = values.get(id);
      return rating === undefined ? [] : [{ id, position, rating }];
    }),
  );
  return (id: number) => {
    const place = found.get(id);
    return place ? { rating: values.get(id)!, ...place } : null;
  };
}

/** Adds published Overall and Contract Value by NHL player ID. Unpublished
 * ones stay empty. */
export function withFantasyRatings(
  rows: readonly HockeyRatingRow[],
  players: readonly FantasyRatings[],
): HockeyRatingRow[] {
  const overall = publishedPlaces(rows, players, "overall");
  const contractValue = publishedPlaces(rows, players, "contractValue");
  return rows.map((row) => ({
    ...row,
    overall: overall(row.nhlPlayerId),
    contractValue: contractValue(row.nhlPlayerId),
  }));
}

export function filterHockeyRatings(
  rows: readonly HockeyRatingRow[],
  {
    by,
    position: pos,
    search,
  }: { by: HockeyOrdering; position: string; search: string },
) {
  const wanted = search.trim().toLowerCase();
  return rows
    .filter(
      (row) =>
        row[by]?.rank != null &&
        (pos === "all" || row.position === pos) &&
        `${row.name} ${row.teams.join(" ")}`.toLowerCase().includes(wanted),
    )
    .sort(
      (a, b) => b[by]!.rating - a[by]!.rating || a.name.localeCompare(b.name),
    );
}

/** Whole numbers: the usual error is several points, so decimals mislead. */
export function formatHockeyRating(value: number | null | undefined) {
  return value == null ? "—" : String(Math.round(value));
}

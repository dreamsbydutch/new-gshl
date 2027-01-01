import assert from "node:assert/strict";
import test from "node:test";

import finishedSeasons from "../../data/nhl-season-ratings.json";
import {
  FINISHED_HOCKEY_SEASONS,
  filterHockeyRatings,
  formatHockeyRating,
  hockeyRatingsSchema,
  parseSeasonRatings,
  playerSeasonRatings,
  withFantasyRatings,
} from "./hockey-ratings";

const feed = {
  version: "hockey-ratings-v1",
  season: 2027,
  through: "2026-12-30",
  games: 641,
  players: [
    [1, "Ann Able", "F", "TOR", 110, 90, 40, 21.5],
    [2, "Bo Baker", "D", "", 95, null, 0, null],
    [3, "Cy Cole", "D", "VAN/MIN", 80, 95, 41, 25],
    [4, "Di Dunn", "F", "MIN", 80, 40, 12, 9.1],
    [5, "Ed Eve", "G", "BOS", -3, 20, 3, 58],
  ],
};
const data = hockeyRatingsSchema.parse(feed);
const row = (id: number) => data.rows.find((r) => r.nhlPlayerId === id)!;

void test("places count only players who have appeared this season", () => {
  assert.deepEqual(data.counts, { all: 4, F: 2, D: 1, G: 1 });
  assert.deepEqual(row(1).talent, { rating: 110, rank: 1, positionRank: 1 });
  assert.deepEqual(row(2).talent, {
    rating: 95,
    rank: null,
    positionRank: null,
  });
  assert.equal(row(2).season, null);
  // Equal ratings share a place and the next one is skipped.
  assert.deepEqual(row(3).talent, { rating: 80, rank: 2, positionRank: 1 });
  assert.deepEqual(row(4).talent, { rating: 80, rank: 2, positionRank: 2 });
  assert.equal(row(5).talent!.rank, 4);
  assert.deepEqual(row(3).season, { rating: 95, rank: 1, positionRank: 1 });
  assert.deepEqual(row(3).teams, ["VAN", "MIN"]);
});

void test("Overall and Contract Value join by NHL ID and rank only published grades", () => {
  const rows = withFantasyRatings(data.rows, [
    { nhlPlayerId: 1, overall: 70 },
    { nhlPlayerId: 2, overall: "88.5" },
    { nhlPlayerId: 3, overall: 0 },
    { nhlPlayerId: 4, overall: null },
    { nhlPlayerId: 5, overall: " " },
    { nhlPlayerId: null, overall: 99 },
    { nhlPlayerId: 6, overall: 95 },
  ]);
  const listed = filterHockeyRatings(rows, {
    by: "overall",
    position: "all",
    search: "",
  });
  assert.deepEqual(
    listed.map((r) => [r.nhlPlayerId, r.overall?.rating, r.overall?.rank]),
    [
      [2, 88.5, 1],
      [1, 70, 2],
      [3, 0, 3],
    ],
  );
  assert.equal(rows[3]!.overall, null);
  assert.equal(data.rows[0]!.overall, undefined);
});

void test("a damaged file is refused", () => {
  const change = (patch: object) =>
    hockeyRatingsSchema.safeParse({ ...feed, ...patch }).success;
  assert.equal(change({}), true);
  assert.equal(change({ version: "hockey-ratings-v2" }), false);
  assert.equal(change({ players: [] }), false);
  assert.equal(change({ rates: [1, 0.5, 0.4, 0.1, -0.2] }), true);
  assert.equal(change({ rates: [1] }), false);
  assert.equal(change({ through: "soon" }), false);
  assert.equal(
    change({ players: [[1, "Ann Able", "C", "TOR", 110, 90, 40, 21.5]] }),
    false,
  );
});

void test("the table ranks by either rating and filters without re-ranking", () => {
  const ids = (options: Parameters<typeof filterHockeyRatings>[1]) =>
    filterHockeyRatings(data.rows, options).map((r) => r.nhlPlayerId);
  const all = { position: "all", search: "" };
  assert.deepEqual(ids({ ...all, by: "talent" }), [1, 3, 4, 5]);
  assert.deepEqual(ids({ ...all, by: "season" }), [3, 1, 4, 5]);
  assert.deepEqual(ids({ ...all, by: "season", search: " min" }), [3, 4]);
  const [only] = filterHockeyRatings(data.rows, {
    by: "season",
    position: "F",
    search: "dunn",
  });
  assert.equal(only!.season!.rank, 3);
});

void test("finished seasons make one history, newest first", () => {
  const past = parseSeasonRatings({
    version: "hockey-season-ratings-v1",
    names: { 3: "Cy Cole", 9: "Flo Fox" },
    seasons: {
      2025: [[3, "D", "VAN", 70.5, 82, 24, 12.5]],
      2026: [
        [9, "F", "TOR", 99, 82, 20, 25],
        [3, "D", "VAN", 88, 80, 25.1, 18],
      ],
    },
  });
  assert.deepEqual([...past.keys()], [2026, 2025]);
  assert.deepEqual(playerSeasonRatings(3, past), [
    { season: 2026, games: 80, rating: 88, rank: 2, positionRank: 1 },
    { season: 2025, games: 82, rating: 70.5, rank: 1, positionRank: 1 },
  ]);
  assert.deepEqual(playerSeasonRatings(2, past), []);
});

void test("the finished seasons in the app are complete and in order", () => {
  const past = parseSeasonRatings(finishedSeasons);
  assert.deepEqual([...past.keys()], [...FINISHED_HOCKEY_SEASONS]);
  for (const rows of past.values()) {
    assert.ok(rows.length > 900);
    assert.equal(new Set(rows.map((r) => r.nhlPlayerId)).size, rows.length);
    assert.ok(
      rows.every(
        (r, i) => !i || rows[i - 1]!.season!.rating >= r.season!.rating,
      ),
    );
    assert.ok(rows.every((r) => r.name !== "Unknown player" && r.teams.length));
  }
  assert.equal(past.get(2026)![0]!.name, "Connor McDavid");
});

void test("ratings read as whole numbers", () => {
  assert.equal(formatHockeyRating(114.29), "114");
  assert.equal(formatHockeyRating(-0.4), "0");
  assert.equal(formatHockeyRating(null), "—");
});

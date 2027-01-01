import assert from "node:assert/strict";
import test from "node:test";

import { formatHockeyRating, hockeyRatingsSchema } from "./hockey-ratings";

const feed = {
  version: "hockey-ratings-v1",
  season: 2027,
  through: "2026-12-30",
  games: 641,
  players: [
    [1, "Ann Able", "F", "TOR", 110, 90, 40, 21.5, [90, 40.5, 101, null]],
    [2, "Bo Baker", "D", "", 95, null, 0, null],
    [3, "Cy Cole", "D", "VAN/MIN", 80, 95, 41, 25],
    [4, "Di Dunn", "F", "MIN", 80, 40, 12, 9.1],
    [5, "Ed Eve", "G", "BOS", -3, 20, 3, 58, [null, null, null, null]],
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
  // Equal ratings share a place and the next one is skipped.
  assert.deepEqual(row(3).talent, { rating: 80, rank: 2, positionRank: 1 });
  assert.deepEqual(row(4).talent, { rating: 80, rank: 2, positionRank: 2 });
  assert.equal(row(5).talent.rank, 4);
  assert.deepEqual(row(3).teams, ["VAN", "MIN"]);
});

void test("sides are read when the file has them", () => {
  assert.deepEqual(row(1).sides, {
    offense: 90,
    defense: 40.5,
    powerPlay: 101,
    penaltyKill: null,
  });
  assert.equal(row(3).sides, null);
  assert.equal(row(5).sides, null);
});

void test("a damaged file is refused", () => {
  const change = (patch: object) =>
    hockeyRatingsSchema.safeParse({ ...feed, ...patch }).success;
  assert.equal(change({}), true);
  assert.equal(change({ version: "hockey-ratings-v2" }), false);
  assert.equal(change({ players: [] }), false);
  assert.equal(
    change({ players: [[1, "Ann Able", "F", "TOR", 1, 90, 40, 21.5, [90]]] }),
    false,
  );
  assert.equal(change({ through: "soon" }), false);
  assert.equal(
    change({ players: [[1, "Ann Able", "C", "TOR", 110, 90, 40, 21.5]] }),
    false,
  );
});

void test("ratings read as whole numbers", () => {
  assert.equal(formatHockeyRating(114.29), "114");
  assert.equal(formatHockeyRating(-0.4), "0");
  assert.equal(formatHockeyRating(null), "—");
});

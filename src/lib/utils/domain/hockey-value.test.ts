import assert from "node:assert/strict";
import test from "node:test";

import type { HockeyRatings } from "../../types/hockey-ratings";
import { talentRatings } from "./hockey-value";

void test("talent is listed by NHL player ID and skips the unrated", () => {
  const row = { name: "Ann Able", teams: [], season: null, games: 0 };
  const data: HockeyRatings = {
    season: 2027,
    through: "2026-12-30",
    counts: { all: 0, F: 0, D: 0, G: 0 },
    rows: [
      {
        ...row,
        nhlPlayerId: 1,
        position: "F",
        talent: { rating: 80, rank: null, positionRank: null },
      },
      { ...row, nhlPlayerId: 2, position: "G", talent: null },
    ],
  };
  assert.deepEqual(
    [...talentRatings(data)],
    [[1, { position: "F", rating: 80 }]],
  );
  assert.equal(talentRatings(undefined).size, 0);
});

import assert from "node:assert/strict";
import test from "node:test";

import { talentRatings } from "./hockey-value";

void test("talent is listed by NHL player ID", () => {
  const talents = talentRatings({
    season: 2027,
    through: "2026-12-30",
    counts: { all: 0, F: 0, D: 0, G: 0 },
    rows: [
      {
        nhlPlayerId: 1,
        name: "Ann Able",
        position: "F",
        teams: [],
        talent: { rating: 80, rank: null, positionRank: null },
        sides: null,
      },
    ],
  });
  assert.deepEqual([...talents], [[1, { position: "F", rating: 80 }]]);
  assert.equal(talentRatings(undefined).size, 0);
});

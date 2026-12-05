import assert from "node:assert/strict";
import test from "node:test";
import { periodRating } from "./nhl-period-ranks";

test("weekly goalie rating rewards lower GAA, preserves ties and excludes incomplete lines", () => {
  const peers = [2, 2, 3, null].map((GAA, id) => ({
    id,
    stats: { W: 1, SV: 30, SVP: 0.9, GAA },
  }));
  assert.deepEqual(periodRating(peers, 0, "G"), {
    value: 56.3,
    rank: 1,
    count: 3,
  });
  assert.deepEqual(periodRating(peers, 2, "G"), {
    value: 37.5,
    rank: 3,
    count: 3,
  });
  assert.equal(periodRating(peers, 3, "G"), null);
});

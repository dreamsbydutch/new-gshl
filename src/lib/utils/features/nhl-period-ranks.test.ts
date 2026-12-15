import assert from "node:assert/strict";
import test from "node:test";
import { periodRating, seasonRatingWeeks } from "./nhl-period-ranks";

void test("season weeks stay anchored and stop at today or the season end", () => {
  const weeks = (date: string) =>
    seasonRatingWeeks("2026-10-01", "2026-11-02", date).map(({ end, days }) => [
      end,
      days,
    ]);
  assert.deepEqual(weeks("2026-09-30"), []);
  assert.deepEqual(weeks("2026-10-09"), [
    ["2026-10-07", 7],
    ["2026-10-09", 2],
  ]);
  assert.deepEqual(weeks("2027-01-01"), [
    ["2026-10-07", 7],
    ["2026-10-14", 7],
    ["2026-10-21", 7],
    ["2026-10-28", 7],
    ["2026-11-02", 5],
  ]);
});

void test("weekly goalie rating rewards lower GAA, preserves ties and excludes incomplete lines", () => {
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

import assert from "node:assert/strict";
import test from "node:test";
import { playerRatingTier } from "./player-rating-tiers";

void test("rating tiers use rounded cumulative roster slots", () => {
  for (const [pool, limits] of [
    ["F", [8, 38, 99, 139]],
    ["D", [4, 14, 48, 66]],
    ["G", [2, 8, 14, 23]],
    ["overall", [14, 60, 161, 228]],
  ] as const) {
    const labels = ["Superstar", "Star", "Starter", "Bench", "Waivers"];
    limits.forEach((rank, i) => {
      assert.equal(playerRatingTier(rank, pool)?.range, labels[i]);
      assert.equal(playerRatingTier(rank + 1, pool)?.range, labels[i + 1]);
    });
  }
  assert.equal(playerRatingTier(6, "F", 10)?.range, "Superstar");
  assert.equal(playerRatingTier(null), undefined);
});

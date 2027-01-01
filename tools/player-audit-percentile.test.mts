import test from "node:test";
import assert from "node:assert/strict";
import { midrank } from "./player-audit-percentile.mts";
test("historical percentile splits ties without adding the held-out observation", () => {
  const scores = Object.freeze([2, 4, 4, 5]);
  assert.equal(midrank(scores, 1), 0);
  assert.equal(midrank(scores, 3), 0.25);
  assert.equal(midrank(scores, 4), 0.5);
  assert.equal(midrank(scores, 5), 0.875);
  assert.equal(midrank(scores, 6), 1);
  assert.throws(() => midrank([], 1), /Empty reference/);
});

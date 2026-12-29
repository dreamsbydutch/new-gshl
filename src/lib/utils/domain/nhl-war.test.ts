import assert from "node:assert/strict";
import { test } from "node:test";
import { formatNhlWar, nhlWar } from "./nhl-war";

void test("WAR preserves replacement, sign, ordering and missing ratings", () => {
  assert.deepEqual([null, undefined, NaN, -6.08, 0, 12.16].map(nhlWar), [
    null,
    null,
    null,
    -1,
    0,
    2,
  ]);
  assert.equal(formatNhlWar(null), "\u2014");
  assert.equal(formatNhlWar(-0.001), "0.00");
  assert.equal(formatNhlWar(0.0608, 4), "+0.0100");
  assert.equal(formatNhlWar(6.08), "+1.00");
});

void test("unrounded player wins sum to team wins across positions", () => {
  const players = [12, -3, 5.4];
  const sum = players.reduce((n, g) => n + nhlWar(g)!, 0);
  assert.ok(Math.abs(sum - nhlWar(14.4)!) < 1e-12);
});

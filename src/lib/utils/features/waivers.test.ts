import assert from "node:assert/strict";
import test from "node:test";
import type { WaiverPlayer } from "@gshl-lib/types/waivers";
import { filterWaiverPlayers, sortWaiverPlayers } from "./waivers";

const sample: WaiverPlayer[] = [
  {
    playerId: "p1",
    nhlApiId: "1",
    fullName: "John Zebra",
    posGroup: "F",
    nhlPos: ["C", "LW"],
    nhlTeam: ["TOR"],
    overallRating: 64.5,
    overallRank: 180,
    seasonRating: 78.2,
    seasonRank: 80,
  },
  {
    playerId: "p2",
    nhlApiId: "2",
    fullName: "Alex Adams",
    posGroup: "D",
    nhlPos: ["D"],
    nhlTeam: ["EDM"],
    overallRating: 71.0,
    overallRank: 120,
    seasonRating: 61.5,
    seasonRank: 210,
  },
];

void test("waiver helpers filter by position and query and sort by overall, season, or surname", () => {
  assert.deepEqual(
    filterWaiverPlayers(sample, { position: "D" }).map((p) => p.playerId),
    ["p2"],
  );
  assert.deepEqual(
    filterWaiverPlayers(sample, { query: "tor" }).map((p) => p.playerId),
    ["p1"],
  );
  assert.deepEqual(
    sortWaiverPlayers(sample, "overall").map((p) => p.playerId),
    ["p2", "p1"],
  );
  assert.deepEqual(
    sortWaiverPlayers(sample, "season").map((p) => p.playerId),
    ["p1", "p2"],
  );
  assert.deepEqual(
    sortWaiverPlayers(sample, "alpha").map((p) => p.playerId),
    ["p2", "p1"],
  );
});

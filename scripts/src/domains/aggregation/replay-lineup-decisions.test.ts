import assert from "node:assert/strict";
import test from "node:test";
import { getLineupBuilder } from "../lineup/lineup-builder";
import { refreshPlayerDayLineupContext } from "./player-day-lineup-context";
import { replayLineupDecisions } from "./replay-lineup-decisions";

function player(
  playerId: string,
  dailyPos: string,
  nhlPos: string[],
  Rating: number,
) {
  return {
    seasonId: "s",
    gshlTeamId: "team",
    date: "2015-01-01",
    playerId,
    dailyPos,
    nhlPos,
    Rating,
    GP: 1,
    GS: dailyPos === "BN" ? 0 : 1,
    posGroup: nhlPos.includes("G") ? "G" : "F",
  };
}

void test("historical replay preserves starters for coverage and reassigns flexible forwards for hindsight", async () => {
  const b = await getLineupBuilder();
  const slots = b.buildLineupStructureFromRosterSpots!([
    "C",
    "RW",
    "LW",
    "G",
    "BN",
    "BN",
  ]);
  const rows = [
    player("flex", "C", ["C", "RW"], 7),
    player("low", "RW", ["RW"], 1),
    player("upgrade", "BN", ["C"], 5),
    player("miss", "BN", ["LW"], 2),
    player("goalie", "G", ["G"], -2),
    player("equal", "BN", ["G"], -2),
    { ...player("inactive", "BN", ["G"], 10), GP: 0 },
  ];
  const r = replayLineupDecisions(
    rows,
    slots,
    b.internals!.isEligibleForPosition!,
  );
  assert.deepEqual(
    r.bad.map((t) => t.playerId),
    ["low"],
  );
  assert.deepEqual(
    r.missed.map((t) => t.playerId),
    ["miss"],
  );
  assert.equal(r.alternatives, 2);
  assert.equal(r.starts, 3);
  const optimized = refreshPlayerDayLineupContext(
    rows,
    b.optimizeLineup,
    slots,
  );
  assert.deepEqual(
    optimized.filter((t) => t.BS === "1").map((t) => t.playerId),
    ["low"],
  );
  assert.deepEqual(
    optimized.filter((t) => t.MS === "1").map((t) => t.playerId),
    ["miss"],
  );
});
void test("a goalie on an open bench is not a skater miss and incomplete evidence fails", () => {
  const g = player("g", "BN", ["G"], 0);
  const slots = [{ position: "G", eligiblePositions: ["G"] }];
  const replay = (rows: Parameters<typeof replayLineupDecisions>[0]) =>
    replayLineupDecisions(rows, slots, () => true);
  assert.equal(replay([g]).missed.length, 0);
  assert.equal(replay([g]).alternatives, 0);
  assert.throws(() => replay([g, g]));
  assert.throws(() => replay([{ ...g, Rating: "" }]));
  assert.throws(() => replay([{ ...g, lineupAccountingFinalized: false }]));
  assert.throws(() =>
    replay([player("one", "G", ["G"], 1), player("two", "G", ["G"], 2)]),
  );
});

void test("missing appearances cannot justify starts", () => {
  assert.throws(
    () =>
      replayLineupDecisions(
        [{ ...player("a", "C", ["C"], 2), GP: undefined }],
        [],
        () => true,
      ),
    /Invalid appearance/,
  );
});

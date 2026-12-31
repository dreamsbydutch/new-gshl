import assert from "node:assert/strict";
import test from "node:test";
import {
  assignLineup,
  buildLineupStructureFromRosterSpots,
  optimizeLineup,
} from "./lineup-optimizer";
import { computePlayerDayLineupFlags } from "./lineup-accounting";

function player(
  playerId: string,
  nhlPos: string[],
  Rating: number,
  GP = 1,
  dailyPos = "BN",
) {
  return { playerId, nhlPos, Rating, GP, dailyPos };
}
void test("Full jointly places flexible players and idle fillers without moving played starts", () => {
  const slots = buildLineupStructureFromRosterSpots(["LW", "C"]);
  const rows = [
    player("flex", ["LW", "C"], 100),
    player("wing", ["LW"], 90, 0),
    player("center", ["C"], 10, 0),
  ];
  const before = structuredClone(rows);
  const out = optimizeLineup(rows, slots);
  assert.deepEqual(
    out.map((r) => r.fullPos),
    ["C", "LW", "BN"],
  );
  assert.deepEqual(
    out.map((r) => r.bestPos),
    ["LW", "BN", "BN"],
  );
  assert.deepEqual(before, rows);
  rows[0]!.dailyPos = "LW";
  assert.deepEqual(
    optimizeLineup(rows, slots).map((r) => r.fullPos),
    ["LW", "BN", "C"],
  );
  assert.throws(
    () =>
      optimizeLineup([...rows, player("extra", ["LW"], 99, 1, "LW")], slots),
    /reserve/,
  );
  assert.throws(() => optimizeLineup([...rows, rows[0]!], slots), /duplicate/);
});
void test("recorded utility proves only utility eligibility and flags respect finality and goalies", () => {
  const rows = optimizeLineup(
    [player("u", [], 7, 1, "UTIL")],
    buildLineupStructureFromRosterSpots(["C", "Util"]),
  );
  assert.deepEqual(
    rows.map((r) => [r.fullPos, r.bestPos, r.BS]),
    [["Util", "Util", ""]],
  );
  const started = { GP: 1, dailyPos: "G", posGroup: "G", bestPos: "BN" };
  assert.deepEqual(computePlayerDayLineupFlags(started), { MS: "", BS: "1" });
  assert.deepEqual(
    computePlayerDayLineupFlags({
      ...started,
      lineupAccountingFinalized: false,
    }),
    { MS: "", BS: "" },
  );
  assert.deepEqual(
    computePlayerDayLineupFlags({ ...started, dailyPos: "BN", bestPos: "G" }),
    { MS: "", BS: "" },
  );
  assert.equal(
    computePlayerDayLineupFlags({ GP: 1, dailyPos: "IRplus", fullPos: "LW" })
      .MS,
    "1",
  );
});
void test("seeded small rosters match exhaustive player subsets for both daily objectives", () => {
  let seed = 17;
  const rand = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const options = [["C"], ["LW"], ["C", "LW"], ["D"], ["G"]];
  const slots = buildLineupStructureFromRosterSpots(["C", "LW", "Util", "G"]);
  for (let i = 0; i < 500; i++) {
    const rows = Array.from({ length: 1 + rand(7) }, (_, j) =>
      player(String(j), options[rand(options.length)]!, rand(11) - 5, rand(2)),
    );
    for (const mode of ["best", "full"] as const) {
      const score = (p: (typeof rows)[number]) => p.GP * 10000 + 100 + p.Rating;
      function best(index: number, available: typeof rows): number {
        const slot = slots[index];
        if (!slot) return 0;
        let value = best(index + 1, available);
        for (const p of available)
          if (p.nhlPos.some((v) => slot.eligiblePositions.includes(v)))
            value = Math.max(
              value,
              score(p) +
                best(
                  index + 1,
                  available.filter((a) => a !== p),
                ),
            );
        return value;
      }
      const output = assignLineup(rows, slots, mode);
      assert.equal(
        rows.reduce((sum, p) => sum + (output[p.playerId] ? score(p) : 0), 0),
        best(
          0,
          rows.filter((p) => mode === "full" || p.GP),
        ),
      );
    }
  }
});

void test("equivalent idle assignments remain stable and missing played ratings stay unresolved", () => {
  const slots = buildLineupStructureFromRosterSpots(["C", "LW"]);
  const rows = [
    { ...player("a", ["C", "LW"], 0, 0), fullPos: "LW" },
    { ...player("b", ["C"], 0, 0), fullPos: "BN" },
    { ...player("c", ["C"], 0, 0), fullPos: "C" },
  ];
  assert.deepEqual(
    optimizeLineup(rows, slots).map((r) => r.fullPos),
    ["LW", "BN", "C"],
  );
  assert.throws(
    () => optimizeLineup([{ ...rows[0], GP: 1, Rating: null }], slots),
    /finite rating/,
  );
});

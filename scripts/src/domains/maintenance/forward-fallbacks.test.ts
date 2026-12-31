import assert from "node:assert/strict";
import test from "node:test";
import { assessRoles } from "./forward-roles";
import { fallbackRole, selectNhlRole } from "./forward-fallbacks";

const season = 20262027;
function sample(id: string, positions: string, draws = 0) {
  return {
    nhlApiId: id,
    name: "Test",
    ...assessRoles(
      [...positions].map((role, i) => ({
        id: i,
        date: "2026-12-30",
        role:
          role === "C"
            ? ("C" as const)
            : role === "L"
              ? ("LW" as const)
              : ("RW" as const),
        draws: i < draws ? 4 : 0,
      })),
    ),
  };
}
test("current and supported historical seasons take priority without unioning them", () => {
  const last = sample("7", "L".repeat(26) + "R".repeat(14));
  const earlier = sample("7", "C".repeat(40), 35);
  const prior = new Map([
    [20252026, new Map([["7", last]])],
    [20242025, new Map([["7", earlier]])],
  ]);
  assert.deepEqual(
    selectNhlRole(season, "7", sample("7", "R".repeat(24)), prior).positions,
    ["RW"],
  );
  const result = selectNhlRole(season, "7", sample("7", "LLLLLL"), prior);
  assert.deepEqual(result.positions, ["LW", "RW"]);
  assert.equal(result.evidenceSeason, 20252026);
  assert.equal(result.currentGames, 6);
  prior.get(20252026)!.set("7", sample("7", "LL"));
  assert.equal(
    selectNhlRole(season, "7", undefined, prior).evidenceSeason,
    20242025,
  );
  assert.equal(selectNhlRole(20272028, "7", undefined, prior).source, "held");
});
test("a clear current role holds eligibility instead of accepting a conflicting past role", () => {
  const prior = new Map([
    [20252026, new Map([["7", sample("7", "R".repeat(40))]])],
    [20242025, new Map([["7", sample("7", "L".repeat(40))]])],
  ]);
  const pick = (s: string, n = 0) =>
    selectNhlRole(season, "7", sample("7", s, n), prior);
  const conflict = pick("L".repeat(17) + "RR");
  assert.equal(conflict.source, "held");
  assert.equal(conflict.reason, "season conflict");
  assert.deepEqual(conflict.positions, []);
  assert.equal(pick("LLLRRR").source, "history");
  assert.equal(pick("CCCCC").source, "history");
  assert.equal(pick("CCCCC", 5).source, "held");
  assert.equal(pick("LLLL").source, "history");
});
test("a provisional role needs coverage, five matches, a clear majority and center workload", () => {
  const pick = (s: string, n = 0) =>
    selectNhlRole(season, "7", sample("7", s, n), new Map());
  assert.deepEqual(pick("CLLLRRRRRR").positions, ["RW"]);
  assert.deepEqual(pick("LLLL").positions, []);
  assert.deepEqual(pick("LLLRRR").positions, []);
  assert.deepEqual(pick("CCCLL", 1).positions, []);
  assert.deepEqual(pick("CCCLL", 2).positions, ["C"]);
  assert.deepEqual(fallbackRole(pick("CCCLL"), "profile", "C").positions, []);
  assert.deepEqual(
    selectNhlRole(season, "7", { ...sample("7", "LLLLL"), games: 9 }, new Map())
      .positions,
    [],
  );
});
test("roster and profile fallbacks never stack or use generic positions", () => {
  const row = selectNhlRole(season, "7", undefined, new Map());
  const minor = fallbackRole(row, "AHL", "R");
  assert.deepEqual(fallbackRole(minor, "profile", "C").positions, ["RW"]);
  assert.equal(fallbackRole(row, "OHL", "F").source, "held");
  assert.deepEqual(fallbackRole(row, "puckpedia", "LW").positions, ["LW"]);
  assert.deepEqual(fallbackRole(row, "profile", "C/LW").positions, []);
});

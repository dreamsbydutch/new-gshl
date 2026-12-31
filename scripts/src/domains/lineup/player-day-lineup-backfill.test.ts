import { playerDayBatches } from "../../integrations/data/convex-store";
import test from "node:test";
import assert from "node:assert/strict";
import { lineupRanges, planLineupBackfill } from "./backfill-plan";
import { lineupSlots } from "../../../../src/lib/utils/domain/lineup";
const slots = lineupSlots(["C"]);
const row = {
  id: "row",
  playerId: "a",
  seasonId: "s",
  gshlTeamId: "t",
  weekId: "w",
  date: "2026-01-08",
  dailyPos: "BN",
  nhlPos: ["C"],
  GP: 1,
  Rating: 10,
  ADD: "1",
  updatedAt: new Date(100),
};
const lt = [{ homeTeamId: "t", weekId: "w", gameType: "LT" }];
void test("disconnected scopes include each preceding day and avoid unrelated weeks", () => {
  const weeks = Array.from({ length: 6 }, (_, i) => ({
    id: String(i + 1),
    startDate: "2026-01-0" + (i + 1),
    endDate: "2026-01-0" + (i + 1),
  }));
  assert.deepEqual(lineupRanges(weeks, new Set(["2", "5"])), [
    { from: "2026-01-01", to: "2026-01-02" },
    { from: "2026-01-04", to: "2026-01-05" },
  ]);
  assert.deepEqual(lineupRanges(weeks, null, "2026-01-04", "2026-01-05"), [
    { from: "2026-01-03", to: "2026-01-05" },
  ]);
});
void test("skip entire pending days, preserve unknown additions and patch only changed values", () => {
  const pending = {
    ...row,
    id: "two",
    playerId: "b",
    lineupAccountingFinalized: false,
  };
  const skip = planLineupBackfill([row, pending], [row, pending], slots, lt);
  assert.equal(skip.skippedPendingGroups, 1);
  assert.deepEqual(skip.patches, []);
  const planned = planLineupBackfill([row], [row], slots, lt).patches[0]!;
  assert.equal(planned.expectedUpdatedAt, 100);
  assert.equal(planned.patch.dailyPos, "C");
  assert.ok(!("ADD" in planned.patch));
  const saved = { ...row, ...planned.patch, GS: 1 };
  assert.deepEqual(planLineupBackfill([saved], [saved], slots, lt).patches, []);
  const prior = { ...row, id: "prior", date: "2026-01-07" };
  const unknown = planLineupBackfill(
    [row],
    [row, { ...prior, gshlTeamId: "other" }],
    slots,
    [],
  );
  assert.ok(!("ADD" in unknown.patches[0]!.patch));
  const regular = planLineupBackfill([row], [row, prior], slots, [])
    .patches[0]!;
  assert.equal(regular.patch.ADD, "");
  assert.ok(!("dailyPos" in regular.patch));
  assert.throws(
    () =>
      planLineupBackfill(
        [
          { ...row, dailyPos: "C" },
          { ...row, id: "two", playerId: "b", dailyPos: "C" },
        ],
        [],
        slots,
        [],
      ),
    /2026-01-08\|t/,
  );
});

void test("preserve historical starts and reject malformed stamps", () => {
  for (const invalid of [
    { GS: 1, dailyPos: "" },
    { GS: 1, dailyPos: "BN" },
    { GS: 1, GP: undefined, dailyPos: "C" },
    { updatedAt: "oops" },
  ]) {
    assert.throws(
      () => planLineupBackfill([{ ...row, ...invalid }], [], slots, []),
      /evidence|flags|timestamp/,
    );
  }
  const legacy = { ...row, updatedAt: "2026-01-08T00:00:00Z" };
  assert.equal(
    planLineupBackfill([legacy], [], slots, []).patches[0]?.expectedUpdatedAt,
    Date.parse(legacy.updatedAt),
  );
});
void test("tied LT assignments with incomplete eligibility settle in one apply", () => {
  const layout = lineupSlots(["C", "RW", "Util"]);
  for (let seed = 0; seed < 100; seed++) {
    const players = Array.from({ length: 6 }, (_, i) => ({
      ...row,
      id: String(i),
      playerId: String(i),
      nhlPos: [["C", "RW"], ["C"], ["RW"], ["D"], []][(seed + i) % 5],
      dailyPos: ["RW", "C", "BN", "BN", "BN", "BN"][i],
      Rating: (seed * i + i) % 3,
    }));
    const first = planLineupBackfill(players, players, layout, lt);
    const saved = players.map((p) => ({
      ...p,
      ...first.patches.find((change) => change.id === p.id)?.patch,
    }));
    assert.deepEqual(planLineupBackfill(saved, saved, layout, lt).patches, []);
  }
});

void test("guarded batches keep team-days whole across the 50-write boundary", () => {
  const originals = Array.from({ length: 51 }, (_, i) => ({
    ...row,
    id: String(i),
    playerId: String(i),
    gshlTeamId: String(Math.floor(i / 17)),
  }));
  const changes = originals.map((p) => ({ id: p.id, patch: { GS: 1 } }));
  const batches = playerDayBatches(changes, { source: "backfill", originals });
  assert.deepEqual(
    batches.map((b) => b.rows.length),
    [34, 17],
  );
  assert.deepEqual(
    batches.flatMap((b) => b.groups.map((g) => g.members.length)),
    [17, 17, 17],
  );
  assert.equal(
    playerDayBatches(changes.slice(0, 1), { source: "backfill", originals })[0]
      ?.groups[0]?.members.length,
    17,
  );
});

void test("LT preserves inactive Yahoo slots while promoting a played skater", () => {
  const rows = [
    row,
    ...["IR+", "IL", "NA"].map((slot) => ({
      ...row,
      id: slot,
      playerId: slot,
      GP: 0,
      dailyPos: slot,
    })),
  ];
  const { patches } = planLineupBackfill(rows, rows, slots, lt);
  const next = rows.map((p) => ({
    ...p,
    ...patches.find((x) => x.id === p.id)?.patch,
  }));
  assert.deepEqual(
    next.map((p) => p.dailyPos),
    ["C", "IR+", "IL", "NA"],
  );
  assert.deepEqual(planLineupBackfill(next, next, slots, lt).patches, []);
});

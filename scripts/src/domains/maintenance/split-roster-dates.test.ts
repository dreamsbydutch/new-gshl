import assert from "node:assert/strict";
import test from "node:test";
import { planSplitRosterDates } from "./split-roster-dates";

const player = { seasonId: "s", playerId: "p", gshlTeamId: "a" };
const weeks = ["RS", "PO", "LT"].map((weekType) => ({
  id: weekType,
  weekType,
  seasonId: "s",
}));
const days = [
  { ...player, weekId: "RS", date: "2025-03-03", GP: 0, dailyPos: "BN" },
  { ...player, weekId: "RS", date: "2025-01-10", GP: 1 },
  { ...player, weekId: "RS", gshlTeamId: "b", date: "2025-02-02" },
  { ...player, weekId: "PO", date: "2025-03-10" },
  { ...player, weekId: "LT", date: "2025-03-17" },
];
const splits = [
  { ...player, id: "first", seasonType: "RS" },
  { ...player, id: "second", seasonType: "RS", gshlTeamId: "b" },
  { ...player, id: "post", seasonType: "PO" },
];

void test("a return to a team, a bench day and playoff dates survive an archived backfill", () => {
  const plan = planSplitRosterDates("s", days, weeks, splits);
  assert.deepEqual(plan.updates, [
    { id: "first", lastRosterDate: "2025-03-03" },
    { id: "second", lastRosterDate: "2025-02-02" },
    { id: "post", lastRosterDate: "2025-03-17" },
  ]);
  const filled = splits.map((split, i) => ({ ...split, ...plan.updates[i] }));
  assert.deepEqual(planSplitRosterDates("s", days, weeks, filled), {
    updates: [],
    unchanged: 3,
    conflicts: 0,
    unmatched: 0,
    missingSplits: 0,
  });
});

void test("backfill reports conflicting and unmatched rows and rejects mixed seasons", () => {
  const plan = planSplitRosterDates("s", days, weeks, [
    { ...splits[0], lastRosterDate: "2025-01-10" },
    { ...splits[1], playerId: "other" },
  ]);
  assert.equal(plan.conflicts, 1);
  assert.equal(plan.unmatched, 1);
  assert.equal(plan.missingSplits, 2);
  assert.deepEqual(plan.updates, []);
  assert.throws(
    () => planSplitRosterDates("s", days, weeks, [...splits, ...splits]),
    /duplicate/,
  );
  assert.throws(
    () =>
      planSplitRosterDates(
        "s",
        [{ ...days[0], seasonId: "other" }],
        weeks,
        splits,
      ),
    /invalid/,
  );
});

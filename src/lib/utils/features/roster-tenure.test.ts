import assert from "node:assert/strict";
import { test } from "node:test";
import { addRunDay, clipRuns, runDays, type DayRuns } from "./roster-tenure";

void test("roster days survive as runs across gaps, months and repeats", () => {
  const days = ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-04"];
  const runs = [...days, "2026-11-04"].reduce<DayRuns>(addRunDay, []);
  assert.deepEqual(runs, [
    ["2026-10-30", "2026-11-01"],
    ["2026-11-04", "2026-11-04"],
  ]);
  assert.deepEqual(runDays(runs), days);
  assert.deepEqual(clipRuns(runs, "2026-10-31"), [
    ["2026-10-30", "2026-10-31"],
  ]);
  assert.deepEqual(clipRuns(runs, "2026-10-01"), []);
});

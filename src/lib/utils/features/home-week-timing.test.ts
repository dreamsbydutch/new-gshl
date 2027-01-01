import assert from "node:assert/strict";
import test from "node:test";
import { describeWeekTiming, resolveWeekPhase } from "./home-dashboard";

const timing = (today: string) =>
  describeWeekTiming("2026-01-05", "2026-01-11", today);

void test("the current week says how long is left", () => {
  assert.equal(timing("2026-01-05"), "This week · 6 days left");
  assert.equal(timing("2026-01-10"), "This week · 1 day left");
  assert.equal(timing("2026-01-11"), "This week · Last day");
});

void test("other weeks and missing dates stay readable", () => {
  assert.equal(timing("2026-01-04"), "Next");
  assert.equal(timing("2026-01-12"), "Previous");
  assert.equal(describeWeekTiming(null, null, "2026-01-05"), "This week");
  assert.equal(resolveWeekPhase(null, null, "2026-01-05"), "current");
});

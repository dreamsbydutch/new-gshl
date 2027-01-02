import assert from "node:assert/strict";
import test from "node:test";
import { processNativeBatch } from "./jobRunner";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import {
  ACTIVE_REFRESH_STAGES,
  buildLockKey,
  canonicalJobName,
  isExternalJob,
} from "./lib/jobCatalog";

void test("legacy aliases resolve to one canonical job", () => {
  assert.equal(canonicalJobName("ratings:backfill"), "player-rating-rebuild");
  assert.equal(
    canonicalJobName("stats:backfill-yahoo-rosters"),
    "yahoo-matchup-player-day-backfill",
  );
});

void test("scope locks separate season and week work", () => {
  assert.notEqual(
    buildLockKey("lineup-recalculation", { seasonId: "s1", weekId: "w1" }),
    buildLockKey("lineup-recalculation", { seasonId: "s1", weekId: "w2" }),
  );
});

void test("refresh pipeline has ordered native and external stages", () => {
  assert.equal(ACTIVE_REFRESH_STAGES[0], "nhl-daily-stat-sync");
  assert.deepEqual(ACTIVE_REFRESH_STAGES.slice(-3), [
    "standings-backfill",
    "awards-backfill",
    "weekly-edition-generation",
  ]);
  assert.equal(isExternalJob(ACTIVE_REFRESH_STAGES[0]), true);
});

void test("native accounting scopes the week and assigns BS to the displaced goalie", async () => {
  const f = mutationFixture();
  const run = {
    jobName: "lineup-recalculation",
    apply: true,
    status: "running",
  };
  const apply = () =>
    invokeMutation(processNativeBatch, f.ctx, { runId: "run" });
  f.put("jobRuns", "run", { ...run, args: {} });
  await assert.rejects(apply(), /requires a season/);
  f.put("jobRuns", "run", { ...run, args: { seasonId: "s", weekId: "w" } });
  const starter = {
    seasonId: "s",
    weekId: "w",
    GP: 1,
    Rating: 3,
    dailyPos: "G",
    posGroup: "G",
    fullPos: "G",
    bestPos: "BN",
    BS: "",
  };
  f.put("playerDayStatLines", "starter", starter);
  f.put("playerDayStatLines", "other", { ...starter, weekId: "w2" });
  f.put("playerDayStatLines", "bench", {
    ...starter,
    dailyPos: "BN",
    fullPos: "BN",
    bestPos: "G",
    BS: "1",
  });
  f.put("playerDayStatLines", "pending", {
    ...starter,
    lineupAccountingFinalized: false,
  });
  await apply();
  assert.equal(f.get("starter")?.BS, "1");
  for (const id of ["other", "bench", "pending"])
    assert.equal(f.get(id)?.BS, "");
});

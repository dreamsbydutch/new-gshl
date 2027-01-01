import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { configure, finish, save, tick } from "./statWorkerState";

const MINUTE = 60_000;
const season = {
  seasonId: "s",
  leagueId: "1",
  startDate: "2026-10-06",
  endDate: "2027-04-10",
  nhlEndDate: "2027-04-19",
};

function fixture(state: Record<string, unknown> = {}) {
  const f = mutationFixture();
  f.put("seasons", "s", {});
  f.put("statWorkerState", "state", {
    ...season,
    mode: "live",
    checkpoint: {},
    failures: 0,
    ...state,
  });
  return f;
}
type Fixture = ReturnType<typeof mutationFixture>;
const run = (f: Fixture, args = {}) =>
  invokeMutation(tick as never, f.ctx, args);
const state = (f: Fixture) => f.rows("statWorkerState")[0]!;

void test("the worker stays off until it is configured", async () => {
  assert.equal(await run(mutationFixture()), false);
  assert.equal(await run(fixture({ mode: "off" })), false);
});

void test("the recovery cron starts only a due cycle", async () => {
  const soon = Date.now() + 10 * MINUTE;
  assert.equal(await run(fixture({ nextAt: soon })), false);
  assert.equal(await run(fixture({ nextAt: Date.now() - MINUTE })), true);
  assert.equal(await run(fixture()), true);
});

void test("a replaced timer cannot start a second cycle", async () => {
  const nextAt = Date.now() - MINUTE;
  assert.equal(await run(fixture({ nextAt }), { at: nextAt - 1 }), false);
  assert.equal(await run(fixture({ nextAt }), { at: nextAt }), true);
});

void test("cycles never overlap, but a dead one is replaced", async () => {
  const started = (ago: number) =>
    fixture({ startedAt: Date.now() - ago * MINUTE });
  assert.equal(await run(started(24)), false);
  assert.equal(await run(started(31)), true);
});

void test("going live needs a real checkpoint", async () => {
  const f = fixture({ mode: "practice", checkpoint: { lastNhlSyncAt: 1 } });
  const live = { ...season, mode: "live" };
  await assert.rejects(
    invokeMutation(configure as never, f.ctx, live),
    /checkpoint/,
  );
  const checkpoint = { reconciledThrough: "2026-12-30" };
  await invokeMutation(configure as never, f.ctx, { ...live, checkpoint });
  assert.equal(state(f).mode, "live");
  assert.deepEqual(state(f).checkpoint, checkpoint);
});

void test("a stopped or replaced cycle cannot save progress", async () => {
  const f = fixture({ startedAt: 2 });
  const args = { checkpoint: { lastNhlSyncAt: 5 } };
  await assert.rejects(
    invokeMutation(save as never, f.ctx, { startedAt: 1, ...args }),
    /stopped or replaced/,
  );
  await invokeMutation(save as never, f.ctx, { startedAt: 2, ...args });
  assert.deepEqual(state(f).checkpoint, args.checkpoint);
});

void test("finishing records the run, counts failures and reports health", async () => {
  const f = fixture({ startedAt: 1, failures: 1 });
  const stages = [
    { stage: "NHL stats", date: "2026-12-30", ms: 1, memoryMb: 2 },
  ];
  const result = { at: 1, ms: 2, live: true, liveGames: false, stages };
  const end = (startedAt: number, error?: string) =>
    invokeMutation(finish as never, f.ctx, {
      startedAt,
      nextAt: 9,
      run: { ...result, ...(error ? { error } : {}) },
    });
  await end(0);
  assert.equal(state(f).startedAt, 1);
  await end(1, "broken");
  assert.deepEqual(
    [state(f).startedAt, state(f).nextAt, state(f).failures],
    [undefined, 9, 2],
  );
  assert.equal(f.rows("healthWorker")[0]?.status, "failed");
  assert.equal(f.rows("statWorkerRuns").length, 2);
});

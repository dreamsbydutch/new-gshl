import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { finish, tick } from "./liveStatState";

const MINUTE = 60_000;

function fixture(state: Record<string, unknown> = {}) {
  const f = mutationFixture();
  f.put("liveStatState", "state", { seasonId: "s", enabled: true, ...state });
  return f;
}
const run = (f: ReturnType<typeof fixture>, args = {}) =>
  invokeMutation(tick as never, f.ctx, args);

void test("live checks stay off until they are configured", async () => {
  assert.equal(await run(mutationFixture() as never), false);
  assert.equal(await run(fixture({ enabled: false })), false);
});

void test("the hourly cron starts only a due check", async () => {
  const soon = Date.now() + 10 * MINUTE;
  assert.equal(await run(fixture({ nextAt: soon })), false);
  assert.equal(await run(fixture({ nextAt: Date.now() - MINUTE })), true);
  assert.equal(await run(fixture()), true);
});

void test("a replaced timer cannot start a second check", async () => {
  const nextAt = Date.now() - MINUTE;
  assert.equal(await run(fixture({ nextAt }), { at: nextAt - 1 }), false);
  assert.equal(await run(fixture({ nextAt }), { at: nextAt }), true);
});

void test("checks never overlap, but a dead one is replaced", async () => {
  const started = (ago: number) =>
    fixture({ startedAt: Date.now() - ago * MINUTE });
  assert.equal(await run(started(5)), false);
  assert.equal(await run(started(40)), true);
});

void test("finishing records the check and schedules the next one", async () => {
  const f = fixture({ startedAt: 1, matchedThrough: "2026-12-29" });
  const check = {
    at: 1,
    ms: 2,
    date: "2026-12-30",
    live: false,
    memoryMb: 3,
    changes: [],
  };
  const args = { nextAt: 9, matchedThrough: "2026-12-30", checks: [check] };
  await invokeMutation(finish as never, f.ctx, { startedAt: 0, ...args });
  assert.equal(f.rows("liveStatState")[0]?.startedAt, 1);
  await invokeMutation(finish as never, f.ctx, { startedAt: 1, ...args });
  const [state] = f.rows("liveStatState");
  assert.deepEqual(
    [state?.startedAt, state?.nextAt, state?.matchedThrough],
    [undefined, 9, "2026-12-30"],
  );
  assert.equal(f.rows("liveStatChecks").length, 2);
});

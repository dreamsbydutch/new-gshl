import assert from "node:assert/strict";
import test from "node:test";
import { nextStatCycleAt, runStatCycle } from "./stat-cycle";
import { planYahooSyncCycle, type YahooSyncCheckpoint } from "./sync-cycle";

const season = { startDate: "2026-10-06", endDate: "2027-04-10" };
const final = [{ gameState: "OFF", gameScheduleState: "OK" }];

async function cycle(
  at: string,
  checkpoint: YahooSyncCheckpoint,
  options: {
    games?: { gameState: string; gameScheduleState: string }[];
    fail?: string;
    stopAfter?: number;
    dryRun?: boolean;
  } = {},
) {
  const now = new Date(at);
  const ran: string[] = [];
  let saved = checkpoint;
  const result = await runStatCycle(
    {
      ...season,
      now: now.getTime(),
      checkpoint,
      plan: planYahooSyncCycle({
        ...season,
        now,
        checkpoint,
        games: options.games ?? final,
        previousGames: final,
      }),
    },
    {
      run: async (stage, date) => {
        ran.push(`${stage} ${date}`);
        if (stage === options.fail) throw new Error(`${stage} broke`);
      },
      gamesFinished: async () => true,
      save: options.dryRun ? undefined : (next) => void (saved = next),
      outOfTime: () =>
        options.stopAfter !== undefined && ran.length >= options.stopAfter,
    },
  );
  return { ...result, ran, saved };
}

// 05:30 UTC is 00:30 in Toronto; 17:30 UTC is 12:30.
const NIGHT = "2026-12-15T05:30:00Z";
const NOON = "2026-12-15T17:30:00Z";
const settled: YahooSyncCheckpoint = {
  lastNhlSyncAt: Date.parse(NIGHT),
  reconciledThrough: "2026-12-14",
  lockedRosterDates: ["2026-12-13", "2026-12-14"],
  nightlyCompletedThrough: "2026-12-13",
  nightlyGameDayThrough: "2026-12-13",
};

void test("the nightly stages run in order and record completion", async () => {
  const { ran, saved, failures } = await cycle(NIGHT, settled);
  assert.deepEqual(ran, [
    "NHL stats 2026-12-14",
    "season totals 2026-12-14",
    "NHL season stats 2026-12-14",
  ]);
  assert.deepEqual(failures, []);
  assert.equal(saved.nightlyGameDayThrough, "2026-12-14");
  assert.equal(saved.nightlyCompletedThrough, "2026-12-14");
});

void test("a failed NHL report keeps the finished game day and backs off", async () => {
  const { saved, failures } = await cycle(NIGHT, settled, {
    fail: "NHL season stats",
  });
  assert.deepEqual(failures, ["NHL season stats broke"]);
  assert.equal(saved.nightlyGameDayThrough, "2026-12-14");
  assert.equal(saved.nightlyCompletedThrough, "2026-12-13");
  assert.equal(saved.nightlyRetry?.failures, 1);
});

void test("running out of time keeps progress and leaves the rest due", async () => {
  const first = await cycle(NIGHT, settled, { stopAfter: 2 });
  assert.equal(first.complete, false);
  assert.equal(first.saved.nightlyGameDayThrough, "2026-12-14");
  const second = await cycle(NIGHT, first.saved);
  assert.deepEqual(
    second.ran,
    [
      "NHL stats 2026-12-14",
      "season totals 2026-12-14",
      "NHL season stats 2026-12-14",
    ].slice(2),
  );
});

void test("noon rechecks two days, then corrects open weeks", async () => {
  const { ran, saved } = await cycle(NOON, settled);
  assert.deepEqual(ran, [
    "weekly rollover 2026-12-15",
    "current rosters 2026-12-15",
    "NHL stats 2026-12-15",
    "NHL stats 2026-12-13",
    "NHL stats 2026-12-14",
    "open weeks 2026-12-15",
  ]);
  assert.equal(saved.morningRecheckOn, "2026-12-15");
  assert.ok(saved.lockedRosterDates?.includes("2026-12-15"));
});

void test("a Yahoo failure does not stop NHL stats or lock the lineup", async () => {
  const { ran, saved, failures } = await cycle(NOON, settled, {
    fail: "current rosters",
  });
  assert.ok(ran.includes("NHL stats 2026-12-15"));
  assert.ok(!ran.some((stage) => stage.startsWith("open weeks")));
  assert.deepEqual(failures, ["current rosters broke"]);
  assert.equal(saved.lastYahooSyncAt, undefined);
  assert.ok(!saved.lockedRosterDates?.includes("2026-12-15"));
});

void test("a dry run saves nothing", async () => {
  const { saved } = await cycle(NOON, settled, { dryRun: true });
  assert.deepEqual(saved, settled);
});

void test("the next look follows games, the hour, and failures", () => {
  const now = Date.parse("2026-12-15T17:30:00Z");
  const minutes = (input: Partial<Parameters<typeof nextStatCycleAt>[0]>) =>
    Math.round(
      (nextStatCycleAt({
        now,
        liveGames: false,
        complete: true,
        failures: 0,
        startsAt: [],
        ...input,
      }) -
        now) /
        60_000,
    );
  assert.equal(minutes({}), 30);
  assert.equal(minutes({ liveGames: true }), 5);
  assert.equal(minutes({ startsAt: [now + 10 * 60_000] }), 15);
  assert.equal(minutes({ startsAt: [now - 20 * 60_000] }), 5);
  assert.equal(minutes({ failures: 4, liveGames: true }), 5);
  assert.equal(minutes({ failures: 3 }), 20);
  assert.equal(minutes({ failures: 9 }), 20);
  assert.equal(minutes({ complete: false }), 0);
});

import assert from "node:assert/strict";
import test from "node:test";
import { getFunctionName, type FunctionReference } from "convex/server";
import type { ActionCtx } from "./_generated/server";
import { leagueDay } from "../src/lib/utils/core/league-day";
import { addDays } from "../src/lib/utils/features/roster-tenure";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import * as health from "./health";

type Fixture = ReturnType<typeof mutationFixture>;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Actions reach the same fixture through the functions they call. */
function actionCtx(f: Fixture) {
  const run = (
    ref: FunctionReference<"query" | "mutation", "internal">,
    args: Record<string, unknown>,
  ) => {
    const name = getFunctionName(ref).split(":")[1] as keyof typeof health;
    return invokeMutation(health[name] as never, f.ctx, args);
  };
  return Object.assign(f.ctx, {
    runQuery: run,
    runMutation: run,
  }) as unknown as typeof f.ctx & ActionCtx;
}
async function withFetch(
  reply: (url: string, init?: RequestInit) => unknown,
  body: () => Promise<unknown>,
) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const value = reply(input, init);
    return value instanceof Response ? value : Response.json(value);
  }) as typeof fetch;
  try {
    await body();
  } finally {
    globalThis.fetch = original;
  }
}

const today = leagueDay();
const yesterday = addDays(today, -1);
const midnight = (date: string) => Date.parse(date);

function season(f: Fixture) {
  f.put("seasons", "s", {
    name: "2026-27",
    year: "2027",
    categories: ["G", "HIT"],
    rosterSpots: ["C"],
    startDate: addDays(today, -60),
    endDate: addDays(today, 60),
    isActive: true,
    usesLegacyTies: false,
  });
  f.put("weeks", "w", {
    seasonId: "s",
    weekNum: 9,
    weekType: "RS",
    startDate: midnight(addDays(today, -20)),
    endDate: midnight(addDays(today, 20)),
    isPlayoffs: false,
  });
  f.put("franchises", "f", { name: "Ducks" });
  f.put("teams", "t", { seasonId: "s", franchiseId: "f" });
  f.put("players", "p", { fullName: "A. Skater", nhlApiId: 1 });
  f.put("rosterTenureProgress", "progress", {
    seasonId: "s",
    through: yesterday,
  });
  f.put("rosterTenures", "tenure", {
    seasonId: "s",
    teamId: "t",
    players: [{ playerId: "p", runs: [[addDays(today, -20), yesterday]] }],
  });
}
function statDay(f: Fixture, date: string, HIT: string) {
  const row = {
    seasonId: "s",
    gshlTeamId: "t",
    weekId: "w",
    date,
    GP: "1",
    G: "1",
    HIT,
    updatedAt: Date.now() - HOUR,
  };
  f.put("playerDayStatLines", `player:${date}`, {
    ...row,
    playerId: "p",
    posGroup: "F",
    dailyPos: "C",
  });
  f.put("teamDayStatLines", `team:${date}`, row);
}
/** One final game yesterday. Every other day is idle. */
function nhl(url: string) {
  const date = /score\/(.*)$/.exec(url)?.[1];
  if (date)
    return {
      currentDate: date,
      games:
        date === yesterday
          ? [
              {
                id: 7,
                gameType: 2,
                gameState: "OFF",
                startTimeUTC: new Date(Date.now() - 20 * HOUR).toISOString(),
                awayTeam: { abbrev: "OTT" },
                homeTeam: { abbrev: "MTL" },
              },
            ]
          : [],
    };
  assert.match(url, /gamecenter\/7\/boxscore$/);
  return {
    id: 7,
    playerByGameStats: {
      awayTeam: {
        forwards: [{ playerId: 1, goals: 1, hits: 3, toi: "12:00" }],
      },
      homeTeam: {},
    },
  };
}

void test("a wrong stat opens one problem that closes when corrected", async () => {
  const f = mutationFixture();
  season(f);
  statDay(f, yesterday, "2");
  const ctx = actionCtx(f);
  await withFetch(nhl, async () => {
    await invokeMutation(health.check, ctx, {});
    await invokeMutation(health.check, ctx, {});
    const [incident, ...others] = f
      .rows("healthIncidents")
      .filter((row) => String(row.key).startsWith("stats:"));
    assert.equal(others.length, 0);
    assert.equal(incident?.key, `stats:${yesterday}`);
    assert.equal(incident?.resolvedAt, undefined);
    const overview = await invokeMutation(health.overview, f.ctx, {});
    assert.deepEqual(overview.check.error, null);
    assert.deepEqual(overview.check.report?.rosters.teams[0]?.name, "Ducks");
    const day = overview.days.find((row) => row.date === yesterday);
    assert.deepEqual(day?.differences, [
      {
        playerId: "p",
        name: "A. Skater",
        teamId: "t",
        game: "OTT @ MTL",
        stat: "HIT",
        stored: 2,
        official: 3,
      },
    ]);

    statDay(f, yesterday, "3");
    await invokeMutation(health.check, ctx, {});
    assert.ok(f.get(incident._id)?.resolvedAt);
    assert.equal(
      (await invokeMutation(health.overview, f.ctx, {})).resolved.length,
      f.rows("healthIncidents").filter((row) => row.resolvedAt).length,
    );
  });
});

void test("a deep check compares standings and keeps rechecking open problems", async () => {
  const f = mutationFixture();
  season(f);
  statDay(f, yesterday, "3");
  const old = addDays(today, -9);
  statDay(f, old, "3");
  const day = {
    date: old,
    checkedAt: 1,
    closed: false,
    games: 1,
    finals: 1,
    live: 0,
    players: 1,
    checked: 2,
    differing: 1,
    differences: [],
    missingLines: 0,
    unlinked: [],
    inPlay: { players: 0, stored: 0, since: null },
    totals: [],
  };
  f.put("healthDays", "old", { seasonId: "s", date: old, day });
  f.put("teamSeasonStatLines", "line", {
    seasonId: "s",
    seasonType: "RS",
    gshlTeamId: "t",
    teamW: 1,
    teamL: 0,
    teamT: 0,
  });
  const dates: string[] = [];
  await withFetch(
    (url) => {
      const date = /score\/(.*)$/.exec(url)?.[1];
      if (date) dates.push(date);
      return nhl(url);
    },
    () => invokeMutation(health.check, actionCtx(f), { deep: true }),
  );
  assert.equal(dates.length, 6);
  assert.ok(dates.includes(old));
  const report = f.rows("healthChecks")[0]?.report as {
    standings: { differences: unknown[] };
  };
  assert.deepEqual(report.standings.differences, [
    { teamId: "t", stored: "1-0", expected: "0-0" },
  ]);
});

void test("an NHL outage still checks rosters and says what failed", async () => {
  const f = mutationFixture();
  season(f);
  f.put("rosterTenures", "tenure", { seasonId: "s", teamId: "t", players: [] });
  await withFetch(
    () => new Response("no", { status: 404 }),
    () => invokeMutation(health.check, actionCtx(f), {}),
  );
  const [state] = f.rows("healthChecks");
  assert.equal(state?.at, null);
  assert.equal(state?.runningSince, null);
  assert.equal(
    state?.error,
    "NHL stats could not be read. NHL API returned HTTP 404",
  );
  assert.ok(
    f.rows("healthIncidents").some((row) => row.key === "rosters:missing"),
  );
});

void test("the offseason clears the report without contacting the NHL", async () => {
  const f = mutationFixture();
  f.put("healthIncidents", "open", { key: "standings", firstSeenAt: 1 });
  await withFetch(
    () => assert.fail("No NHL request is expected"),
    () => invokeMutation(health.check, actionCtx(f), { deep: true }),
  );
  assert.equal(f.rows("healthChecks")[0]?.report, null);
  assert.ok(f.get("open")?.resolvedAt);
});

const completion = (at: number) => ({
  kind: "Completion",
  identifier: "playerNews:sync",
  caller: "Cron",
  timestamp: at / 1000,
  executionTime: 0.02,
  usageStats: { databaseIoReadBytes: 100 },
});
void test("collects each execution once and rolls finished days up", async () => {
  const f = mutationFixture();
  const now = Date.now();
  const dayStart = Math.floor(now / DAY) * DAY;
  const row = {
    fn: "playerNews:sync",
    source: "cron",
    calls: 4,
    errors: 0,
    cached: 0,
    ioBytes: 10,
    egressBytes: 0,
    ms: 4,
    maxMs: 1,
    latency: [4, 0, 0, 0, 0, 0, 0, 0, 0],
    heavy: 0,
    conflicts: 0,
    lastAt: 1,
  };
  const hour = (start: number) => ({
    period: "hour",
    start,
    missedMs: 0,
    rows: [row],
  });
  f.put("healthCollector", "state", {
    configured: true,
    at: dayStart - HOUR,
    cursor: 5,
    crons: [],
  });
  f.put("healthUsage", "h1", hour(dayStart - 2 * HOUR));
  f.put("healthUsage", "h2", hour(dayStart - HOUR));
  f.put("healthUsage", "expired", hour(dayStart - 5 * DAY));
  const poll = {
    from: 5,
    to: now,
    windows: [{ start: dayStart, missedMs: 0, rows: [row] }],
    crons: [],
  };
  await invokeMutation(health.recordUsage, f.ctx, { configured: true, poll });
  // A second copy of the same poll no longer matches the cursor.
  await invokeMutation(health.recordUsage, f.ctx, { configured: true, poll });
  const stored = f.rows("healthUsage");
  assert.equal(f.get("expired"), null);
  const day = stored.find((value) => value.period === "day");
  assert.equal(day?.start, dayStart - DAY);
  assert.equal((day?.rows as (typeof row)[])[0]?.calls, 8);
  const usage = await invokeMutation(health.usage, f.ctx, { range: "7d" });
  assert.deepEqual(
    usage.points.map((point) => [point.start, point.calls]),
    [
      [dayStart - DAY, 8],
      [dayStart, 4],
    ],
  );
});

void test("reads Convex with the metrics key and never stores it", async () => {
  const key = "prod:example|metrics-test-value";
  const saved = {
    key: process.env.GSHL_CONVEX_METRICS_KEY,
    url: process.env.CONVEX_CLOUD_URL,
  };
  process.env.CONVEX_CLOUD_URL = "https://example.convex.cloud";
  delete process.env.GSHL_CONVEX_METRICS_KEY;
  try {
    const f = mutationFixture();
    const ctx = actionCtx(f);
    await withFetch(
      () => assert.fail("No request without a key"),
      () => invokeMutation(health.collect, ctx, {}),
    );
    assert.equal(f.rows("healthCollector")[0]?.configured, false);

    process.env.GSHL_CONVEX_METRICS_KEY = key;
    const now = Date.now();
    await withFetch(
      (url, init) => {
        assert.equal(
          new Headers(init?.headers).get("authorization"),
          `Convex ${key}`,
        );
        return url.includes("stream_function_logs")
          ? { entries: [completion(now)], newCursor: now }
          : {
              seedStatus: "complete",
              metrics: {
                databaseIoGb: {
                  unit: "GB",
                  usage: { current_day: 1, current_month: 2 },
                },
              },
            };
      },
      () => invokeMutation(health.collect, ctx, {}),
    );
    const { collector } = await invokeMutation(health.overview, f.ctx, {});
    assert.equal(collector?.crons[0]?.fn, "playerNews:sync");
    assert.equal(collector?.billed?.metrics[0]?.month, 2);
    assert.equal(collector?.error, undefined);

    await withFetch(
      () => new Response("denied", { status: 401 }),
      () => invokeMutation(health.collect, ctx, {}),
    );
    const [state] = f.rows("healthCollector");
    assert.match(String(state?.error), /rejected the metrics key/);
    assert.equal(state?.cursor, now);
    assert.ok(!JSON.stringify(f.rows("healthCollector")).includes(key));
  } finally {
    for (const [name, value] of [
      ["GSHL_CONVEX_METRICS_KEY", saved.key],
      ["CONVEX_CLOUD_URL", saved.url],
    ] as const)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }
});

void test("only commissioners read or start checks, and one runs at a time", async () => {
  const f = mutationFixture();
  f.put("authUsers", "owner", { role: "owner", status: "active" });
  for (const user of ["owner", null]) {
    f.signIn(user);
    await assert.rejects(invokeMutation(health.overview, f.ctx, {}));
    await assert.rejects(invokeMutation(health.usage, f.ctx, { range: "24h" }));
    await assert.rejects(invokeMutation(health.runCheck, f.ctx, {}));
  }
  f.signIn("commissioner");
  await invokeMutation(health.runCheck, f.ctx, {});
  await invokeMutation(health.runCheck, f.ctx, {});
  assert.equal(f.scheduled.length, 1);
});

void test("worker reports need the server secret and keep the last success", async () => {
  const saved = process.env.CONVEX_SERVER_SECRET;
  process.env.CONVEX_SERVER_SECRET = "worker-test";
  try {
    const f = mutationFixture();
    const report = (serverSecret: string, status: string, error?: string) =>
      invokeMutation(health.reportWorker, f.ctx, {
        serverSecret,
        status,
        startedAt: 1,
        liveGames: false,
        ...(error ? { error } : {}),
      });
    await assert.rejects(report("wrong", "success"));
    await report("worker-test", "success");
    await report("worker-test", "failed", "Yahoo sign-in expired\n  at x");
    const { worker } = await invokeMutation(health.overview, f.ctx, {});
    assert.equal(worker?.status, "failed");
    assert.equal(worker?.error, "Yahoo sign-in expired");
    assert.ok(worker?.okAt);
    assert.equal(f.rows("healthWorker").length, 1);
  } finally {
    if (saved === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = saved;
  }
});

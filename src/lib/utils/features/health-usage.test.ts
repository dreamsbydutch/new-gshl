import assert from "node:assert/strict";
import test from "node:test";
import type { HealthOverview, UsageRow } from "@gshl-types";
import {
  cronHealth,
  formatBytes,
  functionIssues,
  latencyBound,
  mergeCrons,
  mergeUsage,
  parseBilledUsage,
  pipelineIssues,
  summarizeExecutions,
  usageReport,
  WATCHED_CRONS,
} from "./health-usage";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// 15:00 in Toronto.
const now = Date.parse("2026-12-30T20:00:00Z");
const entry = (over: Record<string, unknown> = {}) => ({
  kind: "Completion",
  identifier: "frontend:players",
  caller: "SyncWorker",
  timestamp: (now - 5 * MINUTE) / 1000,
  executionTime: 0.04,
  returnBytes: 1000,
  cachedResult: false,
  error: null,
  usageStats: {
    databaseIoReadBytes: 3000,
    databaseIoWriteBytes: 500,
    databaseReadBytes: 3000,
    databaseReadDocuments: 3,
    storageReadBytes: 0,
    networkEgressBytes: 0,
  },
  ...over,
});
const rows = (...entries: unknown[]) =>
  summarizeExecutions(entries, 0).windows.flatMap((window) => window.rows);

void test("only results that leave Convex count as egress", () => {
  const usage = rows(
    entry(),
    entry({ caller: "HttpApi" }),
    entry({ caller: "Cron", identifier: "ufa.js:reconcileDueGroups" }),
    entry({ caller: "Action" }),
  );
  assert.deepEqual(
    usage.map((row) => [row.source, row.egressBytes, row.ioBytes]),
    [
      ["browser", 1000, 3500],
      ["server", 1000, 3500],
      ["cron", 0, 3500],
      ["action", 0, 3500],
    ],
  );
  assert.equal(usage[2]?.fn, "ufa:reconcileDueGroups");
});

void test("retried conflicts are not failures, and log lines are not calls", () => {
  const [row] = rows(
    entry({ error: "conflict", willRetry: true, occInfo: { table: "weeks" } }),
    entry({
      error: "[Request ID: abc] Server Error\nUncaught Error: Boom\n at x",
    }),
    entry({ cachedResult: true }),
    { ...entry(), kind: "Progress" },
  );
  assert.deepEqual(
    [row?.calls, row?.errors, row?.conflicts, row?.cached, row?.lastError],
    [3, 1, 1, 1, "Uncaught Error: Boom"],
  );
});

void test("a full log buffer records how much time was missed", () => {
  const entries = Array.from({ length: 1000 }, (_, i) =>
    entry({ timestamp: (now - 5 * MINUTE + i) / 1000 }),
  );
  const missed = (cursor: number, list = entries) =>
    summarizeExecutions(list, cursor).windows.reduce(
      (sum, window) => sum + window.missedMs,
      0,
    );
  assert.equal(missed(now - 9 * MINUTE), 4 * MINUTE);
  assert.equal(missed(now - 9 * MINUTE, entries.slice(1)), 0);
  assert.equal(missed(0), 0);
});

void test("calls split into the hour they ran", () => {
  const { windows } = summarizeExecutions(
    [
      entry({ timestamp: (now - 1) / 1000 }),
      entry({ timestamp: (now + 1) / 1000 }),
    ],
    0,
  );
  assert.deepEqual(
    windows.map((window) => window.start),
    [now - HOUR, now],
  );
});

void test("merging keeps totals, the slowest call and the newest error", () => {
  const [a] = rows(entry({ executionTime: 0.01, error: "Old" }));
  const [b] = rows(
    entry({ executionTime: 3, error: "New", timestamp: now / 1000 }),
  );
  const [merged] = mergeUsage([b!], [a!]);
  assert.equal(merged?.calls, 2);
  assert.equal(merged?.maxMs, 3000);
  assert.equal(merged?.lastError, "New");
  assert.equal(b?.calls, 1);
  assert.equal(latencyBound(merged, 0.5), 25);
  assert.equal(latencyBound(merged), 5000);
  assert.equal(
    latencyBound({ latency: [0, 0, 0, 0, 0, 0, 0, 0, 1] }),
    Infinity,
  );
  assert.equal(latencyBound({ latency: [] }), null);
});

void test("daily report adds up its hours", () => {
  const { windows } = summarizeExecutions(
    [entry(), entry({ timestamp: (now - 3 * HOUR) / 1000 })],
    0,
  );
  const report = usageReport(windows, false);
  assert.equal(report.points.length, 1);
  assert.equal(report.points[0]?.ioBytes.browser, 7000);
  assert.equal(report.rows[0]?.calls, 2);
});

void test("reads billed totals and rejects an unexpected reply", () => {
  assert.deepEqual(
    parseBilledUsage({
      seedStatus: "partial",
      metrics: {
        databaseIoGb: {
          unit: "GB",
          usage: { current_day: 0.4, current_month: 12.5 },
        },
      },
    }),
    {
      complete: false,
      metrics: [{ key: "databaseIoGb", unit: "GB", day: 0.4, month: 12.5 }],
    },
  );
  assert.throws(() => parseBilledUsage({ code: "NotFound" }));
});

const healthy = (): HealthOverview => ({
  check: {
    at: now - HOUR,
    runningSince: null,
    error: null,
    report: {
      season: "2026-27",
      seasonId: "s",
      rosters: { dates: [], capacity: 15, teams: [] },
      standings: null,
      unscored: [],
      sources: [
        { key: "news", label: "Player news", at: now - HOUR, maxAgeHours: 48 },
      ],
      nhlMs: 80,
    },
  },
  days: [],
  open: [],
  resolved: [],
  collector: {
    configured: true,
    at: now - 5 * MINUTE,
    crons: WATCHED_CRONS.map(({ fn }) => ({
      fn,
      lastAt: now - 5 * MINUTE,
      lastOkAt: now - 5 * MINUTE,
      lastMs: 20,
    })),
  },
  worker: {
    status: "success",
    startedAt: now - 40 * MINUTE,
    at: now - 30 * MINUTE,
    okAt: now - 30 * MINUTE,
    liveGames: false,
  },
  lastStatWriteAt: now - 30 * MINUTE,
  jobs: { failed: [], waitingTaskSince: null, marketDeadline: now + HOUR },
});
const problems = (change: (overview: HealthOverview) => void, at = now) => {
  const overview = healthy();
  change(overview);
  return pipelineIssues(
    overview,
    cronHealth(overview.collector, [], at),
    at,
  ).map((issue) => `${issue.severity} ${issue.key}`);
};

void test("a healthy pipeline raises nothing", () => {
  assert.deepEqual(
    problems(() => undefined),
    [],
  );
});

void test("a silent worker is critical by day but not overnight", () => {
  const silent = (overview: HealthOverview) => {
    overview.worker!.at -= 3 * HOUR;
  };
  assert.deepEqual(problems(silent), ["critical worker:late"]);
  // 02:00 in Toronto, with the last report at 23:00 or 20:00.
  const night = now + 11 * HOUR;
  for (const [hours, late] of [
    [3, false],
    [6, true],
  ] as const)
    assert.equal(
      problems((overview) => {
        overview.worker!.at = night - hours * HOUR;
      }, night).includes("critical worker:late"),
      late,
    );
  assert.deepEqual(
    problems((overview) => {
      overview.worker!.liveGames = true;
      overview.worker!.at = now - 50 * MINUTE;
    }),
    ["critical worker:late"],
  );
  assert.deepEqual(
    problems((overview) => {
      silent(overview);
      overview.check.report!.season = null;
    }),
    [],
  );
});

void test("stopped crons are reported once, not once per cron", () => {
  assert.deepEqual(
    problems((overview) => {
      overview.collector!.at = now - 2 * HOUR;
      for (const cron of overview.collector!.crons)
        cron.lastAt = now - 2 * HOUR;
    }),
    ["critical collector:late"],
  );
});

void test("late and failing crons are named", () => {
  assert.deepEqual(
    problems((overview) => {
      const crons = overview.collector!.crons;
      crons.find((cron) => cron.fn === "ufa:reconcileDueGroups")!.lastAt =
        now - 2 * HOUR;
      crons.find((cron) => cron.fn === "playerNews:sync")!.error = "HTTP 500";
    }),
    ["critical cron:playerNews:sync", "critical cron:ufa:reconcileDueGroups"],
  );
});

void test("a failed cron keeps its last good run", () => {
  const before = [{ fn: "a", lastAt: 1, lastOkAt: 1, lastMs: 5 }];
  assert.deepEqual(
    mergeCrons(before, [{ fn: "a", lastAt: 2, lastMs: 6, error: "Down" }]),
    [{ fn: "a", lastAt: 2, lastOkAt: 1, lastMs: 6, error: "Down" }],
  );
});

void test("old sources, stale checks and overdue signings surface", () => {
  assert.deepEqual(
    problems((overview) => {
      overview.check.at = now - 20 * HOUR;
      overview.check.report!.sources[0]!.at = now - 60 * HOUR;
      overview.jobs.marketDeadline = now - HOUR;
      overview.jobs.waitingTaskSince = now - HOUR;
    }),
    [
      "warning check:late",
      "warning source:news",
      "warning jobs:waiting",
      "critical market:overdue",
    ],
  );
});

void test("flags repeated failures and calls close to a read limit", () => {
  const row = (over: Partial<UsageRow>) => ({
    ...rows(entry())[0]!,
    calls: 1000,
    ...over,
  });
  assert.deepEqual(
    functionIssues([
      row({ fn: "a:one", errors: 1 }),
      row({ fn: "a:many", errors: 5 }),
      row({ fn: "a:rare", calls: 10, errors: 2 }),
      row({ fn: "a:heavy", heavy: 1 }),
      row({ fn: "a:cron", errors: 9, source: "cron" }),
    ]).map((issue) => issue.key),
    ["errors:browser:a:many", "errors:browser:a:rare", "heavy:browser:a:heavy"],
  );
});

void test("byte sizes never round up into the wrong unit", () => {
  assert.deepEqual(
    [0, 999, 1000, 45_600, 999_499, 999_600, 2.5e9].map(formatBytes),
    ["0 B", "999 B", "1.0 KB", "46 KB", "999 KB", "1.0 MB", "2.50 GB"],
  );
});

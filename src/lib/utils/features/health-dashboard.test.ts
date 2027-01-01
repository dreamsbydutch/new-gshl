import assert from "node:assert/strict";
import test from "node:test";
import type {
  HealthDay,
  HealthOverview,
  TrafficDashboard,
  UsageReport,
} from "@gshl-types";
import {
  formatMs,
  healthIssues,
  healthTiles,
  healthVerdict,
  measurementNotice,
  monthlyPace,
  timeAgo,
  trafficNotice,
  usageChart,
  usageReason,
} from "./health-dashboard";
import { cronHealth, summarizeExecutions, usageReport } from "./health-usage";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const now = Date.parse("2026-12-31T20:00:00Z");
const day = (over: Partial<HealthDay> = {}): HealthDay => ({
  date: "2026-12-31",
  checkedAt: now,
  closed: false,
  games: 8,
  finals: 0,
  live: 4,
  players: 0,
  checked: 0,
  differing: 0,
  differences: [],
  missingLines: 0,
  unlinked: [],
  inPlay: { players: 48, stored: 40, since: now - HOUR },
  totals: [],
  ...over,
});
const overview = (over: Partial<HealthOverview> = {}): HealthOverview => ({
  check: {
    at: now - MINUTE,
    runningSince: null,
    error: null,
    report: {
      season: "2026-27",
      seasonId: "s",
      rosters: {
        dates: ["2026-12-30", "2026-12-31"],
        capacity: 15,
        teams: [
          { id: "a", name: "A", counts: [15, 16] },
          { id: "b", name: "B", counts: [15, 0] },
        ],
      },
      standings: null,
      unscored: [],
      sources: [],
      nhlMs: 90,
    },
  },
  days: [day(), day({ date: "2026-12-30", live: 0, checked: 364 })],
  open: [],
  resolved: [],
  collector: null,
  worker: null,
  lastStatWriteAt: now - 3 * MINUTE,
  jobs: { failed: [], waitingTaskSince: null, marketDeadline: null },
  ...over,
});
const site = (failed = 0, errors = 0): TrafficDashboard => ({
  traffic: {
    status: "ready",
    days: [{ date: "2026-12-31T19:00:00Z", views: 90, visits: 36 }],
    breakdowns: {},
  },
  previous: [{ date: "2026-12-30T19:00:00Z", views: 80, visits: 30 }],
  diagnostics: {
    status: "ready",
    screens: [],
    viewports: [],
    vitals: [{ name: "LCP", p50: 900, p75: 1800, p95: 3000, count: 40 }],
    segments: [],
    pages: [
      { label: "/standings", seconds: 3000, views: 9 },
      { label: "/schedule", seconds: 90, views: 4 },
    ],
    transitions: [],
    loads: 40,
    dates: [],
    activity: [],
    issues: Array.from({ length: errors }, (_, at) => ({
      page: "/draft",
      category: "TypeError",
      frames: [],
      at,
    })),
    limited: false,
  },
  requests: {
    status: "ready",
    limited: false,
    rows: [
      {
        route: "Site files",
        count: 90,
        bytes: 9e6,
        ms: 9e5,
        slowest: 1,
        failed: 0,
      },
      {
        route: "/api/nhl",
        count: 100,
        bytes: 1e6,
        ms: 12_000,
        slowest: 900,
        failed,
      },
    ],
  },
});
const view = (
  state = overview(),
  browser: TrafficDashboard | null = site(),
  probes: Parameters<typeof healthIssues>[0]["probes"] = null,
) => {
  const crons = cronHealth(state.collector, [], now);
  const input = {
    overview: state,
    usage: undefined,
    crons,
    site: browser,
    now,
  };
  const issues = healthIssues({ ...input, probes });
  return { issues, tiles: healthTiles({ ...input, issues }) };
};
const tile = (key: string, ...args: Parameters<typeof view>) => {
  const found = view(...args).tiles.find((row) => row.key === key);
  return [found?.value, found?.state];
};

void test("tiles show live progress, then accuracy once games settle", () => {
  assert.deepEqual(tile("accuracy"), ["40 of 48", "ok"]);
  const wrong = overview({ days: [day({ checked: 1000, differing: 1 })] });
  assert.equal(tile("accuracy", wrong)[0], "99.9%");
  assert.deepEqual(tile("rosters"), ["1 of 2", "ok"]);
});

void test("missing monitoring reads as no data, never as healthy", () => {
  for (const key of ["worker", "functions", "convex"])
    assert.equal(tile(key)[1], "unknown", key);
  assert.equal(tile("api", overview(), null)[1], "unknown");
  assert.equal(tile("speed", overview(), null)[1], "unknown");
});

void test("API speed leaves out page files", () => {
  assert.deepEqual(tile("api"), ["120 ms", "ok"]);
  assert.deepEqual(tile("api", overview(), site(20)), ["120 ms", "warning"]);
});

void test("visitor tiles report counts without judging them", () => {
  assert.deepEqual(tile("visits"), ["36", undefined]);
  assert.deepEqual(tile("views"), ["90", undefined]);
  assert.deepEqual(tile("time"), ["51m 30s", undefined]);
  const visits = view().tiles.find((row) => row.key === "visits");
  assert.equal(visits?.detail, "Up 20% from the day before");
  // A missing report is not the same as a day without visitors.
  for (const key of ["visits", "views", "time", "errors"])
    assert.deepEqual(tile(key, overview(), null), ["-", "unknown"], key);
  const detail = (browser: TrafficDashboard | null) =>
    view(overview(), browser).tiles.find((row) => row.key === "speed")?.detail;
  assert.equal(detail(null), "Loading...");
  assert.equal(
    detail({ ...site(), diagnostics: { status: "error" } }),
    "No browser measurements",
  );
});

void test("browser errors become a problem only when they are common", () => {
  assert.deepEqual(tile("errors", overview(), site(0, 4)), ["4", "ok"]);
  assert.deepEqual(tile("errors", overview(), site(0, 5)), ["5", "warning"]);
  const { issues } = view(overview(), site(0, 5));
  assert.equal(issues[0]?.detail, "5 errors in 40 page loads, most on /draft.");
  const busy = site(0, 5);
  if (busy.diagnostics.status === "ready") busy.diagnostics.loads = 400;
  assert.deepEqual(tile("errors", overview(), busy), ["5", "ok"]);
});

void test("each website source explains its own gap", () => {
  assert.equal(trafficNotice(site()), null);
  assert.equal(measurementNotice(site()), null);
  const denied: TrafficDashboard = {
    ...site(),
    traffic: { status: "error", reason: "access" },
  };
  assert.match(trafficNotice(denied) ?? "", /Cloudflare denied access/);
  assert.equal(measurementNotice(denied), null);
  const unread: TrafficDashboard = {
    ...site(),
    diagnostics: { status: "error" },
  };
  assert.match(measurementNotice(unread) ?? "", /PostHog could not be read/);
});

void test("problems sort by severity and drive the verdict", () => {
  const stored = {
    key: "totals:2026-12-30",
    area: "totals" as const,
    severity: "warning" as const,
    title: "Totals",
    detail: "",
    firstSeenAt: now - HOUR,
    lastSeenAt: now,
  };
  const { issues, tiles } = view(overview({ open: [stored] }), site(), [
    {
      route: "/api/nhl",
      label: "NHL standings",
      ok: false,
      status: 502,
      ms: 9,
    },
  ]);
  assert.deepEqual(
    issues.map((issue) => issue.key),
    ["probe:/api/nhl", "totals:2026-12-30"],
  );
  assert.deepEqual(healthVerdict(issues, tiles), {
    state: "critical",
    title: "1 problem needs attention",
  });
  // This overview has no worker or function monitoring yet.
  assert.equal(healthVerdict([], tiles).state, "unknown");
  assert.equal(
    healthVerdict(
      [],
      tiles.map((row) => ({ ...row, state: "ok" as const })),
    ).state,
    "ok",
  );
});

const usage = (): UsageReport => {
  const call = (caller: string, identifier: string, bytes: number) => ({
    kind: "Completion",
    caller,
    identifier,
    timestamp: now / 1000,
    executionTime: 0.01,
    usageStats: { databaseIoReadBytes: bytes },
  });
  return usageReport(
    summarizeExecutions(
      [
        call("HttpApi", "stats:save", 3e6),
        call("Tester", "testQuery", 1e6),
        call("SyncWorker", "frontend:players", 1e6),
      ],
      0,
    ).windows,
    true,
  );
};
void test("explains the largest use and groups sources for the chart", () => {
  assert.equal(
    usageReason(usage(), "ioBytes"),
    "Stat worker, scripts and site server used 80% of 5.0 MB. The largest function, stats:save, used 60%: 1 call at about 3.0 MB each. Each call is large, so reading less per call would help most.",
  );
  assert.equal(usageReason(usage(), "egressBytes"), null);
  assert.deepEqual(usageChart(usage(), "ioBytes"), [
    { start: now, browsers: 1e6, operator: 4e6, background: 0 },
  ]);
});

void test("times and monthly pace stay honest at the edges", () => {
  assert.equal(timeAgo(null, now), "Never");
  assert.equal(timeAgo(now + 5, now), "Just now");
  assert.equal(timeAgo(now - 59 * MINUTE, now), "59 min ago");
  assert.equal(timeAgo(now - 25 * HOUR, now), "1 day ago");
  assert.equal(formatMs(999), "999 ms");
  assert.equal(formatMs(1500), "1.5 s");
  assert.equal(monthlyPace(1, Date.parse("2027-01-01T05:00:00Z")), null);
  assert.equal(monthlyPace(10, Date.parse("2027-01-11T00:00:00Z")), 31);
});

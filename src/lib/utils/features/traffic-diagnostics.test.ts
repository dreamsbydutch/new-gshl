import assert from "node:assert/strict";
import test from "node:test";
import {
  errorTimeline,
  vitalRating,
  widthGroup,
  browserIssue,
  browserEvent,
  summarizeDiagnostics,
  trafficPage,
} from "./traffic-diagnostics";
import {
  previousPeriod,
  relativeChange,
  trafficTotals,
  readTrafficReport,
  trafficPeriod,
  trafficQuery,
} from "./web-traffic";

const now = new Date("2026-03-01T01:23:00Z");
const id = "05c2343837c4af96";
const browser = new Error(
  "[CONVEX Q(frontend:players)] [Request ID: " + id + "] Server Error",
);
browser.stack =
  "Error: user@example.org\n    at fn (https://site.test/_next/static/chunks/750-a.js:3:10335)\n at https://site.test/?token=abc";
const issue = browserIssue(browser, "/matchup/private?email=x");

void test("rolling hours and UTC days span month boundaries", () => {
  const period = trafficPeriod(now, "24h");
  assert.equal(period.end - period.start, 86400000);
  assert.equal(period.dates[0], "2026-02-28T01:00:00Z");
  assert.equal(period.dates.at(-1), "2026-03-01T01:00:00Z");
  assert.equal(trafficPeriod(now, "30d").dates[0], "2026-01-31");
  assert.match(trafficQuery(true), /datetimeHour/);
  assert.equal(trafficQuery(true).match(/requestHost: \$host/g)?.length, 7);
});
void test("populated hourly results preserve totals, group private paths and count referrals by visits", () => {
  const dates = trafficPeriod(now, "24h").dates;
  const group = (label: string) => ({
    dimensions: { label },
    count: 6,
    sum: { visits: 2 },
  });
  const account = {
    daily: [
      {
        dimensions: { date: "2026-03-01T00:00:00.000Z" },
        count: 12,
        sum: { visits: 4 },
      },
    ],
    countryName: [group("CA")],
    requestPath: [group("/matchup/123"), group("/matchup/456")],
    refererHost: [group("example.com")],
  };
  const result = readTrafficReport(
    { data: { viewer: { accounts: [account] } } },
    dates,
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.days[23]?.views, 12);
  assert.deepEqual(result.breakdowns.requestPath, [
    { label: "/matchup", count: 12 },
  ]);
  assert.deepEqual(result.breakdowns.refererHost, [
    { label: "example.com", count: 2 },
  ]);
  assert.equal(result.breakdowns.countryName?.[0]?.label, "Canada");
  assert.equal(result.breakdowns.deviceType, undefined);
});
void test("browser events exclude parameters, messages, arbitrary data and invalid measurements", () => {
  assert.deepEqual(issue, {
    page: "/matchup",
    category: "Convex",
    operation: "frontend:players",
    requestId: id,
    frames: ["750-a.js:3:10335"],
  });
  assert.equal(trafficPage("/some-secret"), "Other");
  assert.equal(browserEvent.safeParse(issue).success, true);
  for (const invalid of [
    { ...issue, message: "private" },
    { ...issue, frames: ["https://host/user:1:2"] },
    { screen: "999x100", viewport: "bad" },
    { metrics: { LCP: -1 } },
    { metrics: { email: 1 } },
    { metrics: {} },
  ])
    assert.equal(browserEvent.safeParse(invalid).success, false);
});
void test("duplicate browser reports merge by request and function", () => {
  const result = summarizeDiagnostics({
    samples: [],
    issues: [
      { ...issue, frames: [], at: now.getTime() },
      { ...issue, at: now.getTime() },
    ],
    limited: false,
  });
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0]?.category, "Convex");
  assert.equal(result.issues[0]?.page, "/matchup");
  assert.deepEqual(result.issues[0]?.frames, ["750-a.js:3:10335"]);
});
void test("each metric has an independent P75 and screen counts ignore metric-only batches", () => {
  const samples = [10, 100, 30, 20].map((LCP) => ({ metrics: { LCP } }));
  const report = summarizeDiagnostics({
    issues: [],
    limited: false,
    samples: [
      ...samples,
      { screen: "1440x900", viewport: "900x800" },
      { metrics: { CLS: 0 } },
    ],
  });
  assert.equal(report.status, "ready");
  if (report.status !== "ready") return;
  assert.deepEqual(report.vitals, [
    { name: "LCP", p50: 20, p95: 100, p75: 30, count: 4 },
    { name: "CLS", p50: 0, p95: 0, p75: 0, count: 1 },
  ]);
  assert.deepEqual(report.screens, [{ label: "1440x900", count: 1 }]);
});

void test("the comparison window aligns elapsed UTC hours across month boundaries", () => {
  for (const range of ["24h", "7d", "30d"] as const) {
    const prior = previousPeriod(now, range),
      period = trafficPeriod(now, range);
    assert.equal(prior.end - prior.start, period.end - period.start);
    assert.ok(prior.end <= period.start);
    assert.equal(prior.dates.length, period.dates.length);
  }
  assert.equal(relativeChange(3, 2), 50);
  assert.equal(relativeChange(3, 0), null);
  assert.equal(relativeChange(0, 5), -100);
  assert.equal(trafficTotals([]).depth, null);
  assert.deepEqual(
    trafficTotals([
      { views: 10, visits: 2 },
      { views: 6, visits: 2 },
    ]),
    { views: 16, visits: 4, depth: 4 },
  );
});
void test("navigation batches remove identifiers and cap visible time", () => {
  const event = browserEvent.parse({
    stays: [
      { page: "/matchup/secret", next: "/admin?token=private", seconds: 10 },
      { page: "/matchup/other", seconds: 11 },
    ],
  });
  assert.ok("stays" in event);
  const result = summarizeDiagnostics({
    samples: [event],
    issues: [],
    limited: false,
  });
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.deepEqual(result.pages, [
    { label: "/matchup", seconds: 21, views: 2 },
  ]);
  assert.deepEqual(result.transitions, [
    { label: "/matchup to /admin", count: 1 },
  ]);
  assert.equal(
    browserEvent.safeParse({ stays: [{ page: "/", seconds: 1801 }] }).success,
    false,
  );
  assert.equal(
    browserEvent.safeParse({ stays: Array(11).fill({ page: "/", seconds: 1 }) })
      .success,
    false,
  );
});
void test("segmented P75 excludes missing values and includes genuine zeros", () => {
  assert.deepEqual([639, 640, 1023, 1024].map(widthGroup), [
    "Small",
    "Medium",
    "Medium",
    "Large",
  ]);
  const dates = trafficPeriod(now, "24h").dates;
  const at = now.getTime();
  const data = summarizeDiagnostics({
    dates,
    issues: [],
    limited: false,
    samples: [
      { at, page: "/stats", width: "Small", metrics: { CLS: 0 } },
      { at, width: "Large", metrics: { CLS: 0.2 } },
      { metrics: { LCP: 2000 } },
    ],
  });
  if (data.status !== "ready") return assert.fail();
  const series = data.segments.find((g) => g.label === "Small")?.vitals[0]
    ?.history;
  assert.equal(series?.at(-1)?.p75, 0);
  assert.equal(series?.at(-2)?.p75, null);
  assert.equal(
    data.segments.find((g) => g.label === "/stats")?.vitals[0]?.count,
    1,
  );
  assert.equal(data.vitals.find((v) => v.name === "LCP")?.count, 1);
});

void test("load activity groups UTC weekdays and viewport widths without counting metric batches", () => {
  const at = Date.parse("2026-03-01T23:59:59Z");
  const load = { at, screen: "1080x900", viewport: "390x800" };
  const report = summarizeDiagnostics({
    samples: [
      load,
      load,
      { ...load, at: at + 1000, viewport: "1280x800" },
      { at, metrics: { CLS: 0 } },
    ],
    issues: [],
    limited: false,
  });
  assert.ok(report.status === "ready");
  assert.deepEqual(report.activity, [
    { day: 6, hour: 23, width: "Small", count: 2 },
    { day: 0, hour: 0, width: "Large", count: 1 },
  ]);
});
void test("error timeline preserves empty buckets and UTC boundaries", () => {
  const issue = {
    at: Date.parse("2026-03-01T23:59:59Z"),
    category: "Error",
    page: "/",
    frames: [],
  };
  assert.deepEqual(
    errorTimeline(["2026-03-01", "2026-03-02"], [issue]).map(
      (b) => b.items.length,
    ),
    [1, 0],
  );
  assert.deepEqual(
    errorTimeline(
      ["2026-03-01T23:00:00Z", "2026-03-02T00:00:00Z"],
      [issue, { ...issue, at: issue.at + 1000 }],
    ).map((b) => b.items.length),
    [1, 1],
  );
});
void test("P75 health uses inclusive Core Web Vitals thresholds only", () => {
  assert.equal(vitalRating("CLS", 0.1), "Good");
  assert.equal(vitalRating("LCP", 4000), "Needs improvement");
  assert.equal(vitalRating("INP", 501), "Poor");
  assert.equal(vitalRating("Load", 500), null);
});

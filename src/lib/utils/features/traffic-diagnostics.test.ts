import assert from "node:assert/strict";
import test from "node:test";
import {
  backendIssues,
  browserIssue,
  browserEvent,
  summarizeDiagnostics,
  trafficPage,
} from "./traffic-diagnostics";
import { readTrafficReport, trafficPeriod, trafficQuery } from "./web-traffic";

const now = new Date("2026-03-01T01:23:00Z");
const id = "05c2343837c4af96";
const browser = new Error(
  "[CONVEX Q(frontend:players)] [Request ID: " + id + "] Server Error",
);
browser.stack =
  "Error: user@example.org\n    at fn (https://site.test/_next/static/chunks/750-a.js:3:10335)\n at https://site.test/?token=abc";
const issue = browserIssue(browser, "/matchup/private?email=x");
const event = {
  topic: "function_execution",
  status: "failure",
  timestamp: now.getTime(),
  function: { path: "frontend:players", request_id: id },
  error_message:
    "Function execution timed out\n at handler (convex/frontend.ts:33:4)",
};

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
void test("ignore successes, old events and logging recursion", () => {
  assert.equal(
    backendIssues(
      [
        null,
        {},
        { ...event, status: "success" },
        { ...event, timestamp: 0 },
        { ...event, function: { ...event.function, path: "traffic:record" } },
      ],
      now.getTime(),
    ).length,
    0,
  );
});
void test("a timeout and its browser notification form one diagnostic with both locations", () => {
  const failures = backendIssues([event], now.getTime());
  const result = summarizeDiagnostics(
    {
      samples: [],
      issues: [...failures, { ...issue, at: now.getTime() }],
      limited: false,
    },
    true,
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0]?.category, "Convex timeout");
  assert.equal(result.issues[0]?.page, "/matchup");
  assert.deepEqual(result.issues[0]?.frames, [
    "frontend.ts:33:4",
    "750-a.js:3:10335",
  ]);
});
void test("each metric has an independent P75 and screen counts ignore metric-only batches", () => {
  const samples = [10, 100, 30, 20].map((LCP) => ({ metrics: { LCP } }));
  const report = summarizeDiagnostics(
    {
      issues: [],
      limited: false,
      samples: [
        ...samples,
        { screen: "1440x900", viewport: "900x800" },
        { metrics: { CLS: 0 } },
      ],
    },
    false,
  );
  assert.equal(report.status, "ready");
  if (report.status !== "ready") return;
  assert.deepEqual(report.vitals, [
    { name: "LCP", p75: 30, count: 4 },
    { name: "CLS", p75: 0, count: 1 },
  ]);
  assert.deepEqual(report.screens, [{ label: "1440x900", count: 1 }]);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  canReadTraffic,
  canTrack,
  parseTraffic,
  trafficDates,
  trafficHost,
} from "./web-traffic";

void test("only active commissioners can read reports", () => {
  assert.equal(canReadTraffic(undefined), false);
  for (const role of ["viewer", "owner"])
    assert.equal(canReadTraffic({ role, status: "active" }), false);
  assert.equal(
    canReadTraffic({ role: "commissioner", status: "disabled" }),
    false,
  );
  assert.equal(
    canReadTraffic({ role: "commissioner", status: "active" }),
    true,
  );
});
void test("beacon requires the production hostname and a site token", () => {
  const token = "a".repeat(32);
  assert.equal(canTrack(trafficHost, token), true);
  for (const host of [
    "localhost",
    "preview.vercel.app",
    trafficHost + ".example.org",
  ])
    assert.equal(canTrack(host, token), false);
  assert.equal(canTrack(trafficHost, "invalid"), false);
});
const dates = trafficDates(new Date("2026-12-31T21:00:00-05:00"));
void test("seven UTC dates include today across New Year", () => {
  assert.equal(dates.length, 7);
  assert.equal(dates[0], "2026-12-26");
  assert.equal(dates[6], "2027-01-01");
});
const row = {
  dimensions: { date: "2027-01-01" },
  count: 13,
  sum: { visits: 4 },
};
const payload = (daily: unknown[]) => ({
  data: { viewer: { accounts: [{ daily }] } },
});
void test("fills missing dates and orders by UTC day", () => {
  const days = parseTraffic(
    payload([row, { ...row, dimensions: { date: dates[0] }, count: 9 }]),
    dates,
  );
  assert.equal(days?.[0]?.views, 9);
  assert.equal(days?.[1]?.views, 0);
  assert.deepEqual(days?.[6], { date: "2027-01-01", views: 13, visits: 4 });
  assert.equal(parseTraffic(payload([]), dates)?.length, 7);
});
void test("provider failures and malformed rows never become empty reports", () => {
  for (const value of [
    null,
    {},
    { data: { viewer: { accounts: [] } } },
    { ...payload([]), errors: [{}] },
    payload([row, row]),
    payload([{ ...row, count: -1 }]),
    payload([{ ...row, sum: null }]),
    payload([{ ...row, dimensions: { date: "2025-01-01" } }]),
  ])
    assert.equal(parseTraffic(value, dates), null);
});

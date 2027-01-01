import assert from "node:assert/strict";
import test from "node:test";
import { formatDateTime, formatShortDate, formatShortDateRange } from "./date";

void test("calendar dates keep their day in every time zone", () => {
  assert.equal(formatShortDate("2026-01-05"), "Jan 5");
  assert.equal(formatShortDate(null), "—");
  assert.match(
    formatShortDateRange("2026-01-05", "2026-01-11"),
    /^Jan 5\s–\s11$/,
  );
});

void test("incomplete or reversed date ranges show one date", () => {
  assert.equal(formatShortDateRange(null, "2026-01-11"), "Jan 11");
  assert.equal(formatShortDateRange("2026-01-05", null), "Jan 5");
  assert.equal(formatShortDateRange("2026-01-11", "2026-01-05"), "Jan 5");
  assert.equal(formatShortDateRange(null, null), "—");
  assert.equal(formatDateTime(undefined), "—");
});

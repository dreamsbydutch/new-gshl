import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNHLCalendarWeeks } from "./nhl-calendar";

void test("merged scoring weeks retain all selected dates in Monday-Sunday grids", () => {
  const days = Array.from({ length: 12 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 9, 7 + i)).toISOString().slice(0, 10),
    games: [],
  }));
  const before = JSON.stringify(days);
  const weeks = buildNHLCalendarWeeks(days);
  assert.equal(weeks.length, 2);
  assert.deepEqual(
    weeks.map((week) => week[0]!.date),
    ["2026-10-05", "2026-10-12"],
  );
  assert.deepEqual(
    weeks.map((week) => week[6]!.date),
    ["2026-10-11", "2026-10-18"],
  );
  for (const day of days) assert.ok(weeks.flat().includes(day));
  assert.equal(JSON.stringify(days), before);
});

void test("empty schedules stay empty and Sunday pads back to Monday", () => {
  assert.deepEqual(buildNHLCalendarWeeks([]), []);
  const [week] = buildNHLCalendarWeeks([{ date: "2026-12-06", games: [] }]);
  assert.equal(week?.length, 7);
  assert.equal(week?.[0]?.date, "2026-11-30");
  assert.equal(week?.[6]?.date, "2026-12-06");
});

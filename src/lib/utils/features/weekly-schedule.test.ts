import assert from "node:assert/strict";
import test from "node:test";
import {
  weeklyGoalieStarts,
  weeklySchedulePeriod,
  sortWeeklyGames,
} from "./weekly-schedule";

void test("current weeks use yesterday across a month boundary; final and upcoming weeks do not request daily stars", () => {
  const period = (today: string) =>
    weeklySchedulePeriod("2026-12-01", "2026-12-07", today);
  assert.deepEqual(period("2026-11-30"), {
    started: false,
    completed: false,
    yesterday: null,
  });
  assert.equal(period("2026-12-01").yesterday, "2026-11-30");
  assert.equal(period("2026-12-07").yesterday, "2026-12-06");
  assert.deepEqual(period("2026-12-08"), {
    started: true,
    completed: true,
    yesterday: null,
  });
});
void test("games sort by the sum of both team ratings; unrated games come last", () => {
  const games = [
    { awayTeamId: "a", homeTeamId: "b" },
    { awayTeamId: "c", homeTeamId: "d" },
    { awayTeamId: "e", homeTeamId: "f" },
  ];
  const weekly = new Map([
    ["a", 99],
    ["b", 2],
    ["c", 60],
    ["d", 60],
  ]);
  assert.deepEqual(sortWeeklyGames(games, weekly), [
    games[1],
    games[0],
    games[2],
  ]);
});
void test("only goalie starts contribute to the minimum and counts can exceed two", () => {
  const totals = weeklyGoalieStarts([
    { gshlTeamId: "a", posGroup: "F", GS: "8" },
    { gshlTeamId: "a", posGroup: "G", GS: "2" },
    { gshlTeamId: "a", posGroup: "G", GS: "1" },
  ]);
  assert.equal(totals.get("a"), 3);
});

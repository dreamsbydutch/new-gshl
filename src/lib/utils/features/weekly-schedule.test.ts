import {
  goalieMinimumApplies,
  teamsBelowGoalieMinimum,
} from "./weekly-schedule";
import assert from "node:assert/strict";
import test from "node:test";
import { weeklySchedulePeriod, sortWeeklyGames } from "./weekly-schedule";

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

void test("goalie masks apply on the weekend and after the week, only below two goalie starts", () => {
  assert.equal(goalieMinimumApplies(true, false, "2026-11-27"), false);
  assert.equal(goalieMinimumApplies(true, false, "2026-11-28"), true);
  assert.equal(goalieMinimumApplies(true, false, "2026-11-29"), true);
  assert.equal(goalieMinimumApplies(true, true, "2026-11-30"), true);
  assert.equal(goalieMinimumApplies(false, false, "2026-11-28"), false);
  assert.deepEqual(
    [
      ...teamsBelowGoalieMinimum([
        { gshlTeamId: "a", posGroup: "F", GS: "5" },
        { gshlTeamId: "a", posGroup: "G", GS: "1" },
        { gshlTeamId: "b", posGroup: "G", GS: "2" },
      ]),
    ],
    ["a"],
  );
});

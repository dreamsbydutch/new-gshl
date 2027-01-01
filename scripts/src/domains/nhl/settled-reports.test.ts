import assert from "node:assert/strict";
import test from "node:test";

import { reportGame, settledGames } from "./settled-reports";

const api = (id: number, kind: string) =>
  `https://api-web.nhle.com/v1/gamecenter/${id}/${kind}`;

void test("every kind of cached report names its game", () => {
  for (const source of [
    api(2026020641, "play-by-play"),
    api(2026020641, "boxscore"),
    "https://api.nhle.com/stats/rest/en/shiftcharts?cayenneExp=gameId=2026020641&start=0&limit=2000",
    "https://www.nhl.com/scores/htmlreports/20262027/TH020641.HTM",
    "derived-html-shifts-reconciled-v3-2026020641-4f53cda1.json.gz",
  ])
    assert.equal(reportGame(source), 2026020641, source);
  for (const source of [
    "https://api-web.nhle.com/v1/club-schedule-season/TOR/20262027",
    "https://api.nhle.com/stats/rest/en/skater/penaltyShots?cayenneExp=seasonId%3C%3D20262027",
    "derived-season-20262027.json.gz",
  ])
    assert.equal(reportGame(source), undefined, source);
});

void test("one early report reopens the whole game", () => {
  const dates = new Map([
    [2026020001, "2026-12-20"],
    [2026020002, "2026-12-20"],
    [2026020003, "2026-12-30"],
  ]);
  const late = "2026-12-23T10:00:00Z",
    early = "2026-12-21T10:00:00Z";
  const settled = settledGames(
    [
      { url: api(2026020001, "boxscore"), fetchedAt: late },
      { url: api(2026020001, "play-by-play"), fetchedAt: late },
      { url: api(2026020002, "boxscore"), fetchedAt: early },
      { url: api(2026020002, "play-by-play"), fetchedAt: late },
      { url: api(2026020003, "boxscore"), fetchedAt: "2026-12-31T10:00:00Z" },
      // No longer on the schedule as a finished game.
      { url: api(2026020004, "boxscore"), fetchedAt: late },
    ],
    dates,
    "2026-12-31",
  );
  assert.deepEqual([...settled], [2026020001]);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  categoryDates,
  indexCategories,
} from "../lib/utils/features/roster-categories";
import { loadRosterCategories } from "./roster-categories";

void test("rolling windows count the end date and cross year boundaries", () => {
  const end = "2027-01-03";
  assert.equal(categoryDates(end, "season"), undefined);
  assert.deepEqual(categoryDates(end, "week"), { start: "2026-12-28", end });
  assert.deepEqual(categoryDates(end, "fortnight"), {
    start: "2026-12-21",
    end,
  });
  assert.deepEqual(categoryDates(end, "month"), { start: "2026-12-07", end });
});

void test("skaters and goalies share a period and retain distinct categories, missing stats and zero", async () => {
  const requests: string[] = [];
  const skater = {
    skaterFullName: "René Smith",
    goals: 0,
    assists: 4,
    points: 4,
    ppPoints: 2,
    shots: 12,
  };
  const rows = await loadRosterCategories(
    20262027,
    "2026-12-20",
    "week",
    async (url) => {
      requests.push(url);
      const data = url.includes("goalie/summary")
        ? [
            {
              playerId: 1234569,
              goalieFullName: "Rene Smith",
              teamAbbrevs: "TOR",
              wins: 0,
              goalsAgainst: 9,
              goalsAgainstAverage: 2.45,
              saves: 101,
              shotsAgainst: 110,
              savePct: 0.918,
              timeOnIce: 13224,
            },
            {
              playerId: 1234570,
              goalieFullName: "Backup",
              teamAbbrevs: "EDM",
              wins: 1,
              goalsAgainst: 0,
              goalsAgainstAverage: 0,
              saves: 0,
              shotsAgainst: 0,
              savePct: null,
              timeOnIce: 75,
            },
          ]
        : url.includes("/summary")
          ? [
              { ...skater, playerId: 1234567, teamAbbrevs: "TOR" },
              { ...skater, playerId: 1234568, teamAbbrevs: "VAN, EDM" },
            ]
          : [{ playerId: 1234568, hits: 9, blockedShots: 5 }];
      return { data, total: data.length };
    },
  );
  assert.equal(requests.length, 3);
  for (const url of requests)
    assert.match(new URL(url).searchParams.get("cayenneExp")!, /2026-12-14/);
  const lookup = indexCategories(rows);
  const goalieStats = [0, 9, 2.45, 101, 110, 0.918, 13224];
  assert.deepEqual(lookup("1234569", "Smith", "TOR", true), goalieStats);
  assert.deepEqual(lookup(null, "Rene Smith", "TOR", true), goalieStats);
  assert.deepEqual(lookup(null, "Backup", "EDM", true), [
    1,
    0,
    0,
    0,
    0,
    null,
    75,
  ]);
  assert.equal(lookup("1234569", "Smith"), undefined);
  assert.equal(lookup(null, "Backup", "EDM"), undefined);
  assert.deepEqual(lookup("1234567", "Smith"), [0, 4, 4, 2, 12, null, null]);
  assert.deepEqual(lookup(null, "Rene Smith", "EDM"), [0, 4, 4, 2, 12, 9, 5]);
  assert.equal(lookup(null, "Rene Smith"), undefined);
  assert.equal(lookup("9999999", "Rene Smith", "TOR"), undefined);
});

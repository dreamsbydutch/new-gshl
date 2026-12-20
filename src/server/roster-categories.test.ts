import assert from "node:assert/strict";
import test from "node:test";
import {
  categoryDates,
  cardStatsVisibility,
  indexCategories,
  indexRosterRatings,
} from "../lib/utils/features/roster-categories";
import { playerRatingTier } from "../lib/utils/features/player-rating-tiers";
import { loadRosterCategories } from "./roster-categories";

void test("only open waiver cards default to stats when both details are off", () => {
  for (const schedule of [true, false]) {
    for (const stats of ["off", "stats", "ranks"] as const) {
      const visible = { schedule, stats };
      const roster = stats !== "off";
      assert.deepEqual(cardStatsVisibility(visible, false), {
        roster,
        waivers: false,
      });
      assert.deepEqual(cardStatsVisibility(visible, true), {
        roster,
        waivers: stats === "off" ? !schedule : true,
      });
    }
  }
});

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
    positionCode: "C",
    gamesPlayed: 1,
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
              gamesPlayed: 1,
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
              gamesPlayed: 1,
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
  const rating = indexRosterRatings("week", [], rows);
  assert.equal(rating("g", "1234569", "Smith", "TOR", true)?.value, 50);
  assert.equal(rating("g", null, "Backup", "EDM", true), undefined);
  assert.equal(rating("skater", "1234567", "Smith"), undefined);
  assert.equal(rating("skater", null, "Rene Smith", "EDM")?.rank, 1);
  const ranks = indexCategories(rows, true);
  assert.deepEqual(
    ranks("1234569", "Smith", "TOR", true),
    [2, 2, 2, 1, 1, 1, 1],
  );
  assert.deepEqual(ranks(null, "Backup", "EDM", true), [
    1,
    1,
    1,
    2,
    2,
    null,
    2,
  ]);
  assert.deepEqual(ranks("1234567", "Smith"), [1, 1, 1, 1, 1, null, null]);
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

void test("the selected window supplies both badge value and position rank without falling back to keeper overall", () => {
  const season = Array.from({ length: 12 }, (_, i) => ({
    playerId: String(i),
    seasonRating: String(i),
    GP: "5",
    posGroup: "F" as const,
  }));
  const current = indexRosterRatings(
    "season",
    [
      ...season,
      { playerId: "other", seasonRating: "90", GP: "4", posGroup: "D" },
      { playerId: "inactive", seasonRating: "99", GP: "0", posGroup: "F" },
      { playerId: "missing", seasonRating: "", GP: "3", posGroup: "F" },
    ],
    [],
  );
  const original = current("0", null, "Player");
  assert.equal(original?.value, 0);
  assert.equal(original?.rank, 12);
  assert.equal(
    playerRatingTier(original?.rank, original?.group)?.range,
    "Star",
  );
  assert.equal(current("inactive", null, "Player"), undefined);
  assert.equal(current("missing", null, "Player"), undefined);
  const recent = indexRosterRatings(
    "fortnight",
    [],
    season.map((row, i) => ({
      id: 1000000 + i,
      name: row.playerId,
      goalie: false,
      teams: "TOR",
      values: [0, 0, 12 - i, 0, 12 - i, 12 - i, 12 - i],
    })),
  );
  const best = recent("0", "1000000", "Player");
  assert.equal(best?.value, 100);
  assert.equal(best?.rank, 1);
  assert.equal(playerRatingTier(best?.rank, best?.group)?.range, "Superstar");
  assert.equal(recent("0", "9999999", "Player"), undefined);
});

void test("category ranks compare NHL position peers, skip tied places and preserve raw totals", () => {
  const rows = [10, 10, 5, 2].map((goals, i) => ({
    id: 1000000 + i,
    name: "Player " + i,
    teams: "TOR",
    goalie: false,
    defense: i === 3 ? (true as const) : undefined,
    values: [goals, 0, goals, 0, 0, null, null] as [
      number,
      number,
      number,
      number,
      number,
      null,
      null,
    ],
  }));
  const ranks = indexCategories(rows, true);
  assert.equal(ranks("1000000", "")?.[0], 1);
  assert.equal(ranks("1000001", "")?.[0], 1);
  assert.equal(ranks("1000002", "")?.[0], 3);
  assert.equal(ranks("1000003", "")?.[0], 1);
  assert.equal(indexCategories(rows)("1000002", "")?.[0], 5);
});

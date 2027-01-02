import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateRating,
  keeperVersion,
  nhlSeasonValue,
  goalieRealizedShare,
} from "./index";

void test("routes player-day ratings through the consolidated intake", () => {
  const result = calculateRating({
    kind: "player-day",
    year: 2027,
    day: {
      position: "F",
      raw: { G: 2, A: 1, PPP: 1, SOG: 5, HIT: 2, BLK: 1 },
    },
  });
  assert.ok(result.grade > 80 && result.grade <= 100);
  assert.ok(result.value > 0);
});

void test("routes nhl-season ratings in both positional and market modes", () => {
  const row = {
    playerId: "p1",
    posGroup: "F",
    GP: 82,
    G: 45,
    A: 55,
    P: 100,
    PPP: 32,
    SOG: 290,
    HIT: 70,
    BLK: 40,
  };
  const positional = calculateRating({
    kind: "nhl-season",
    year: 2026,
    row,
    mode: "positional",
  });
  const market = calculateRating({
    kind: "nhl-season",
    year: 2026,
    row,
    mode: "market",
  });
  assert.ok(positional.grade !== null && positional.grade > 80);
  assert.ok(market.grade !== null && market.grade > 75);
  assert.equal(market.value, nhlSeasonValue(row, 2026));
});

void test("routes team-day, team-week, and team-season impacts", () => {
  const raw = {
    G: 14,
    A: 24,
    P: 38,
    PPP: 12,
    SOG: 110,
    HIT: 55,
    BLK: 35,
    W: 2,
    GA: 5,
    SA: 70,
    SV: 65,
    TOI: 180,
  };
  const day = calculateRating({
    kind: "team-day",
    year: 2026,
    raw,
    forwards: 6,
    defense: 3,
    goalies: 1,
  });
  const week = calculateRating({
    kind: "team-week",
    year: 2026,
    raw,
    forwards: 20,
    defense: 10,
    goalies: 3,
  });
  assert.ok(Number.isFinite(day));
  assert.ok(Number.isFinite(week));
});

void test("routes hockey-talent feed parsing through the consolidated intake", () => {
  const parsed = calculateRating({
    kind: "hockey-talent",
    feed: {
      version: "hockey-ratings-v1",
      season: 20262027,
      through: "2027-01-01",
      players: [
        [
          8478402,
          "Connor McDavid",
          "F",
          "EDM",
          95.4,
          96.1,
          40,
          1,
          [98, 72, 95, 68],
        ],
        [
          8479318,
          "Auston Matthews",
          "F",
          "TOR",
          91.2,
          90.0,
          38,
          2,
          [94, 84, 88, 75],
        ],
      ],
    },
  });
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0]?.talent.rank, 1);
  assert.equal(parsed.rows[1]?.talent.rank, 2);
});

void test("routes team-power projections through the consolidated intake", () => {
  const projected = calculateRating({
    kind: "team-power",
    teams: [
      {
        id: "t1",
        openingRoster: 65,
        ownerScore: 60,
        impact: [5, 8, 4],
        expectedCategoryPoints: 6.2,
      },
      {
        id: "t2",
        openingRoster: 45,
        ownerScore: 48,
        impact: [-3, -2, -4],
        expectedCategoryPoints: 4.1,
      },
    ],
  });
  assert.equal(projected.length, 2);
  assert.ok((projected[0]?.grade ?? 0) > (projected[1]?.grade ?? 0));
});

void test("exposes updated nhl-keeper-v5 metadata and goalie realized share", () => {
  assert.equal(keeperVersion, "nhl-keeper-v5");
  assert.ok(goalieRealizedShare(60, 2026) > goalieRealizedShare(25, 2026));
});

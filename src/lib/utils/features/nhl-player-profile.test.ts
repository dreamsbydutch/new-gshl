import assert from "node:assert/strict";
import test from "node:test";
import {
  projectNhlPlayerProfile,
  nhlHistoryRows,
  nhlSeasonHistory,
  overviewSeasonGP,
} from "./nhl-player-profile";
void test("split seasons keep adjacent franchise stints together in newest-first history", () => {
  const totals = [
    [20212022, "Florida"],
    [20202021, "Calgary"],
    [20202021, "Florida"],
    [20192020, "Calgary"],
  ].map(([season, team]) => ({
    season: Number(season),
    teamName: { default: String(team) },
    leagueAbbrev: "NHL",
    gameTypeId: 2,
  }));
  assert.deepEqual(
    nhlHistoryRows(totals, 2)
      .flatMap((r) => r.lines)
      .map((row) => row.teamName?.default),
    ["Florida", "Florida", "Calgary", "Calgary"],
  );
});
void test("consecutive split seasons meet at their shared team", () => {
  const row = (season: number, team: string) => ({
    season,
    teamName: { default: team },
    leagueAbbrev: "NHL",
    gameTypeId: 2,
  });
  const totals = [
    row(20212022, "Florida"),
    row(20212022, "Calgary"),
    row(20202021, "Toronto"),
    row(20202021, "Florida"),
  ];
  assert.deepEqual(
    nhlHistoryRows(totals, 2)
      .flatMap((r) => r.lines)
      .map((r) => r.teamName?.default),
    ["Calgary", "Florida", "Florida", "Toronto"],
  );
});
void test("NHL profile exposes only NHL seasons with API-derived team logos", () => {
  const profile = projectNhlPlayerProfile(
    {
      birthStateProvince: { default: "Ontario" },
      seasonTotals: [
        {
          season: 20252026,
          gameTypeId: 2,
          leagueAbbrev: "NHL",
          teamName: { default: "Edmonton Oilers" },
          points: 100,
        },
        { season: 20142015, gameTypeId: 2, leagueAbbrev: "OHL", points: 120 },
      ],
    },
    [{ fullName: "Edmonton Oilers", triCode: "EDM" }],
  );
  assert.equal(profile.seasonTotals.length, 1);
  assert.equal(profile.birthStateProvince?.default, "Ontario");
  assert.equal(profile.seasonTotals[0]?.points, 100);
  assert.equal(
    profile.seasonTotals[0]?.teamLogo,
    "https://assets.nhle.com/logos/nhl/svg/EDM_light.svg",
  );
});

void test("history fills missing years and phases without inventing stats or teams", () => {
  const totals = [
    {
      season: 20242025,
      gameTypeId: 2,
      leagueAbbrev: "NHL",
      gamesPlayed: 10,
      goals: 0,
    },
    { season: 20222023, gameTypeId: 3, leagueAbbrev: "NHL", gamesPlayed: 2 },
  ];
  for (const phase of [2, 3]) {
    const rows = nhlHistoryRows(totals, phase);
    assert.deepEqual(
      rows.map((row) => row.season),
      [20242025, 20232024, 20222023],
    );
    assert.deepEqual(rows[1]?.lines, []);
  }
  assert.equal(nhlHistoryRows(totals, 2)[0]?.lines[0]?.goals, 0);
  assert.equal(totals.length, 2);
  assert.deepEqual(nhlHistoryRows([], 2), []);
});

void test("Overview matches NHL Stats regular-season stints across independent refreshes", () => {
  const season = 20262027;
  const row = { season, leagueAbbrev: "NHL", gameTypeId: 2, gamesPlayed: 20 };
  const rows = [
    row,
    { ...row, gamesPlayed: 9 },
    { ...row, gameTypeId: 3 },
    { ...row, season: 20252026 },
  ];
  assert.equal(overviewSeasonGP(rows, season, 29, 28, 30, 28), 29);
  assert.equal(overviewSeasonGP([], season, 29, undefined, 28, 30), 30);
  assert.equal(overviewSeasonGP([{ ...row, gamesPlayed: 0 }], season, 1), 0);
  assert.equal(overviewSeasonGP([], season, undefined, null), null);
});

void test("NHL history groups team splits and keeps ratings on regular season totals", () => {
  const base = { season: 20242025, leagueAbbrev: "NHL", gameTypeId: 2 };
  const records = [
    {
      ...base,
      teamName: { default: "Florida" },
      gamesPlayed: 20,
      goals: 0,
      hits: 7,
    },
    { ...base, teamName: { default: "Toronto" }, gamesPlayed: 30, goals: 8 },
    { ...base, season: 20222023, gamesPlayed: 10, goals: 4 },
    { ...base, gameTypeId: 3, gamesPlayed: 3, goals: 2 },
  ];
  const ratings = new Map([[2025, "72.8"]]);
  const { rows, totals } = nhlSeasonHistory(records, 2, ratings);
  assert.equal(rows.length, 3);
  assert.equal(rows[0]?.teams.length, 2);
  assert.equal(rows[0]?.stats.GP, 50);
  assert.equal(rows[0]?.stats.G, 8);
  assert.equal(rows[0]?.stats.HIT, undefined);
  assert.equal(rows[0]?.stats.Rating, "72.8");
  assert.deepEqual(rows[1]?.teams, []);
  assert.equal(totals?.G, 12);
  assert.equal(totals?.Rating, undefined);
  const playoffs = nhlSeasonHistory(records, 3, ratings);
  assert.equal(playoffs.totals?.G, 2);
  assert.equal(playoffs.rows[0]?.stats.Rating, undefined);
});
void test("goalie rates use combined shots and ice time across teams", () => {
  const base = { season: 20242025, leagueAbbrev: "NHL", gameTypeId: 2 };
  const { seasonTotals } = projectNhlPlayerProfile({
    seasonTotals: [
      { ...base, shotsAgainst: 30, goalsAgainst: 3, timeOnIce: 3600 },
      { ...base, shotsAgainst: 10, goalsAgainst: 0, timeOnIce: "30:00" },
    ],
  });
  const { rows, totals } = nhlSeasonHistory(seasonTotals, 2, new Map());
  assert.equal(rows[0]?.stats.GAA, 2);
  assert.equal(totals?.SVP, 37 / 40);
  assert.equal(nhlSeasonHistory(seasonTotals, 3, new Map()).totals, undefined);
});

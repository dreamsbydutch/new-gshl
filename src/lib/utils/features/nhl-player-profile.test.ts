import assert from "node:assert/strict";
import test from "node:test";
import {
  projectNhlPlayerProfile,
  nhlHistoryRows,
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
    nhlHistoryRows(totals, 2).map((row) => row.teamName?.default),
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
    nhlHistoryRows(totals, 2).map((r) => r.teamName?.default),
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
    assert.equal(rows[1]?.gamesPlayed, undefined);
    assert.equal(rows[1]?.teamName, undefined);
  }
  assert.equal(nhlHistoryRows(totals, 2)[0]?.goals, 0);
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

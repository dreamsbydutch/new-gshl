import assert from "node:assert/strict";
import test from "node:test";
import { projectNhlPlayerProfile, nhlHistoryRows } from "./nhl-player-profile";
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

import assert from "node:assert/strict";
import test from "node:test";
import { projectNhlPlayerProfile } from "./nhl-player-profile";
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

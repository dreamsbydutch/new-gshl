import assert from "node:assert/strict";
import test from "node:test";
import { buildSeasonHubHrefs, resolveSeasonHubSection } from "./season-hub";

void test("resolves Matchups, Standings, Leaders, and NHL sections from route and view", () => {
  assert.equal(resolveSeasonHubSection("/schedule", "week"), "matchups");
  assert.equal(resolveSeasonHubSection("/schedule", "team"), "matchups");
  assert.equal(resolveSeasonHubSection("/schedule", "nhl"), "nhl");
  assert.equal(resolveSeasonHubSection("/standings", "overall"), "standings");
  assert.equal(resolveSeasonHubSection("/standings", "power"), "standings");
  assert.equal(resolveSeasonHubSection("/standings", "leaders"), "leaders");
  assert.equal(resolveSeasonHubSection("/standings", "teamLeaders"), "leaders");
  assert.equal(resolveSeasonHubSection("/standings", "nhl"), "nhl");
  assert.equal(resolveSeasonHubSection("/standings", "nhlLeaders"), "nhl");
});

void test("builds section links that preserve season and non-NHL views", () => {
  assert.deepEqual(
    buildSeasonHubHrefs({
      currentSection: "matchups",
      seasonId: "12",
      persistedScheduleView: "team",
      persistedStandingsView: "power",
    }),
    {
      matchups: "/schedule?view=team&season=12",
      standings: "/standings?view=power&season=12",
      leaders: "/standings?view=leaders&season=12",
      nhl: "/schedule?view=nhl&season=12",
      nhlSchedule: "/schedule?view=nhl&season=12",
      nhlStandings: "/standings?view=nhl&season=12",
      nhlLeaders: "/standings?view=nhlLeaders&season=12",
    },
  );
});

void test("maps NHL link to matching sub-section and resets legacy/NHL views on GSHL tabs", () => {
  assert.deepEqual(
    buildSeasonHubHrefs({
      currentSection: "leaders",
      seasonId: "12",
      persistedScheduleView: "nhl",
      persistedStandingsView: "teamLeaders",
    }),
    {
      matchups: "/schedule?view=week&season=12",
      standings: "/standings?view=overall&season=12",
      leaders: "/standings?view=teamLeaders&season=12",
      nhl: "/standings?view=nhlLeaders&season=12",
      nhlSchedule: "/schedule?view=nhl&season=12",
      nhlStandings: "/standings?view=nhl&season=12",
      nhlLeaders: "/standings?view=nhlLeaders&season=12",
    },
  );

  assert.equal(
    buildSeasonHubHrefs({
      currentSection: "standings",
      seasonId: "12",
      persistedStandingsView: "wildcard",
    }).standings,
    "/standings?view=playoff&season=12",
  );
});

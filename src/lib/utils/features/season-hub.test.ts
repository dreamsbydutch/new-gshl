import assert from "node:assert/strict";
import test from "node:test";
import { buildSeasonHubHrefs, resolveSeasonHubSection } from "./season-hub";

void test("resolves Matchups, Standings, and NHL sections from route and view", () => {
  assert.equal(resolveSeasonHubSection("/schedule", "week"), "matchups");
  assert.equal(resolveSeasonHubSection("/schedule", "team"), "matchups");
  assert.equal(resolveSeasonHubSection("/schedule", "nhl"), "nhl");
  assert.equal(resolveSeasonHubSection("/standings", "overall"), "standings");
  assert.equal(resolveSeasonHubSection("/standings", "power"), "standings");
  assert.equal(resolveSeasonHubSection("/standings", "nhl"), "nhl");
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
      nhl: "/schedule?view=nhl&season=12",
      nhlSchedule: "/schedule?view=nhl&season=12",
      nhlStandings: "/standings?view=nhl&season=12",
    },
  );
});

void test("falls back from NHL and legacy wildcard views when returning to GSHL tabs", () => {
  assert.deepEqual(
    buildSeasonHubHrefs({
      currentSection: "standings",
      seasonId: "12",
      persistedScheduleView: "nhl",
      persistedStandingsView: "nhl",
    }),
    {
      matchups: "/schedule?view=week&season=12",
      standings: "/standings?view=overall&season=12",
      nhl: "/standings?view=nhl&season=12",
      nhlSchedule: "/schedule?view=nhl&season=12",
      nhlStandings: "/standings?view=nhl&season=12",
    },
  );

  assert.equal(
    buildSeasonHubHrefs({
      currentSection: "nhl",
      seasonId: "12",
      persistedStandingsView: "wildcard",
    }).standings,
    "/standings?view=playoff&season=12",
  );
});

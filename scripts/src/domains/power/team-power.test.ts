import test from "node:test";
import assert from "node:assert/strict";
import { ratePowerUpdates } from "./team-power";
import { matchupMerit, projectTeamPower } from "../ranking/team-rating-study";
import { refreshStandingsCredit } from "../ranking/team-publication";
import { scopePowerRolloverUpdates } from "./rollover-scope";

void test("future power uses dated talent, prior form and the official result", () => {
  const teams = [{ id: "a" }, { id: "b" }],
    weeks = [1, 2].map((weekNum) => ({
      weekNum,
      id: "w" + weekNum,
      weekType: "RS",
      startDate: "2029-01-0" + weekNum,
    }));
  const projections = teams.map(({ id }, i) => ({
    teamId: id,
    rosterScore: i,
    ownerScore: i,
  }));
  const matchups = [
    {
      id: "m",
      weekId: "w1",
      homeTeamId: "a",
      awayTeamId: "b",
      homeScore: 4,
      awayScore: 4,
      isComplete: true,
    },
  ];
  const teamWeeks = weeks.flatMap((w) =>
    teams.map(({ id }, i) => ({
      weekId: w.id,
      gshlTeamId: id,
      GS: 12,
      teamWeeklyImpact: 1 - i,
      teamGrade: 85 - i * 60,
      powerTalentDetails: {
        snapshotDate: w.startDate,
        expectedCategoryPoints: i + 1,
      },
    })),
  );
  const replay = () =>
    ratePowerUpdates(
      {
        dryRun: true,
        updatedWeekRows: 4,
        updatedSeasonRows: 0,
        updatedMatchupRows: 1,
        weekUpdates: teamWeeks.map(({ weekId, gshlTeamId }) => ({
          weekId,
          gshlTeamId,
        })),
        matchupUpdates: [{ id: "m" }],
      },
      {
        season: {
          categories: ["G", "A", "P", "PPP", "HIT", "SOG", "GAA", "SVP"],
        },
        teams,
        weeks,
        teamWeeks,
        matchups,
        projections,
      },
    );
  const r = replay(),
    w = r.weekUpdates!,
    m = r.matchupUpdates![0]!;
  const first = projectTeamPower(
    teams.map(({ id }, i) => ({
      id,
      openingRoster: i,
      ownerScore: i,
      impact: [],
      expectedCategoryPoints: null,
    })),
  );
  assert.equal(w[0]!.powerRating, first[0]!.grade);
  assert.equal(
    m.rating,
    matchupMerit(first[0]!.percentile, first[1]!.percentile, 55, {
      homeGrade: 85,
      awayGrade: 25,
      margin: 0,
      categories: 8,
    }).grade,
  );
  teamWeeks[2]!.teamWeeklyImpact = -1;
  assert.deepEqual(replay(), r);
  teamWeeks[0]!.teamWeeklyImpact = -1;
  assert.equal(replay().weekUpdates![0]!.powerRating, w[0]!.powerRating);
  assert.notEqual(replay().weekUpdates![2]!.powerRating, w[2]!.powerRating);
  const scoped = scopePowerRolloverUpdates("w1", weeks, matchups, {
    weekUpdates: w,
    matchupUpdates: [m],
  });
  assert.equal(scoped.weekUpdates.length, 2);
  assert.equal(scoped.matchupUpdates[0]!.rating, m.rating);
  assert(!Object.hasOwn(scoped.matchupUpdates[0]!, "homeRank"));
});
void test("a change in official standings moves only the standings share of award scores", () => {
  const rows = ["a", "b"].map((gshlTeamId, i) => ({
    gshlTeamId,
    seasonType: "RS",
    teamGrade: 50,
    overallRk: i + 1,
    GMOYRating: 50,
    hartRating: 50,
  }));
  const updates = rows.map(({ gshlTeamId, seasonType }, i) => ({
    gshlTeamId,
    seasonType,
    overallRk: 2 - i,
  }));
  refreshStandingsCredit(rows, updates);
  assert.deepEqual(updates[0], {
    gshlTeamId: "a",
    seasonType: "RS",
    overallRk: 2,
    GMOYRating: 45,
    GMOYRk: 2,
    hartRating: 42.5,
    hartRk: 2,
  });
});

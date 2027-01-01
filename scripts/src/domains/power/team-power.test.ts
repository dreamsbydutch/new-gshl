import test from "node:test";
import assert from "node:assert/strict";
import {
  ratePowerUpdates,
  matchupChanges,
  matchupPerformance,
} from "./team-power";
import { projectAdaptivePower } from "../../../../src/lib/utils/domain/early-power";
import { matchupMerit, projectTeamPower } from "../ranking/team-rating-study";
import { refreshStandingsCredit } from "../ranking/team-publication";
import { scopePowerRolloverUpdates } from "./rollover-scope";

function replayWeek(
  status: boolean | null | "bye",
  impact: number,
  homeScore: number | string | null = 6,
  todayDate = "2029-12-31",
  previewRating?: number,
  year = 2027,
) {
  const teams = ["a", "b", "c", "d"].map((id) => ({ id }));
  const weeks = [1, 2].map((weekNum) => ({
    id: "w" + weekNum,
    weekNum,
    weekType: "RS",
    startDate: "2030-01-0" + weekNum,
  }));
  const teamWeeks = teams.map(({ id }, i) => ({
    weekId: "w1",
    gshlTeamId: id,
    GS: 20,
    performanceRating: 60,
    talentRating: 61,
    performanceImpact: [impact, 0.4, 0.5, 0.6][i]!,
    powerTalentModel: "weekly-roster-overall-v1",
    powerTalentDetails: {
      snapshotDate: "2030-01-01",
      expectedCategoryPoints: 4,
    },
  }));
  const match = { weekId: "w1", homeScore, awayScore: 4 };
  const matchups = [
    {
      ...match,
      homeScore: 6,
      id: "cd",
      homeTeamId: "c",
      awayTeamId: "d",
      isComplete: true,
    },
    ...(status === "bye"
      ? []
      : [
          {
            ...match,
            id: "ab",
            previewRating,
            homeTeamId: "a",
            awayTeamId: "b",
            isComplete: status,
          },
        ]),
  ];
  return ratePowerUpdates(
    {
      dryRun: true,
      updatedWeekRows: 8,
      updatedSeasonRows: 0,
      updatedMatchupRows: matchups.length,
      weekUpdates: weeks.flatMap((week) =>
        teams.map(({ id }) => ({
          weekId: week.id,
          gshlTeamId: id,
          powerTalent: 77,
          powerComposite: 1,
          gmLadderRating: 200,
          powerElo: 1500,
          powerTalentModel: "weekly-roster-overall-v1",
          powerTalentDetails: {
            snapshotDate: week.startDate,
            expectedCategoryPoints: 8,
            overallGrades: { p: [{ date: week.startDate, grade: 75 }] },
          },
        })),
      ),
      matchupUpdates: matchups.map(({ id }) => ({ id })),
    },
    {
      todayDate,
      season: {
        year,
        categories: [
          "G",
          "A",
          "P",
          "PPP",
          "SOG",
          "HIT",
          "BLK",
          "W",
          "GAA",
          "SVP",
          "SV%",
        ],
      },
      teams,
      weeks,
      teamWeeks,
      matchups,
      projections: teams.map(({ id }) => ({
        teamId: id,
        rosterScore: 0,
        ownerScore: 0,
      })),
    },
  );
}

void test("the published preview freezes on opening day and survives full replay", () => {
  const preview = (day: string, complete: boolean) =>
    replayWeek(complete, 0.9, 6, day, 0).matchupUpdates![1]!.previewRating;
  assert.notEqual(preview("2029-12-31", false), 0);
  assert.equal(preview("2030-01-01", false), 0);
  assert.equal(preview("2030-01-02", true), 0);
});

void test("final grades require valid official category wins and count each category once", () => {
  for (const score of [null, "", " ", -1, 2.5, 7])
    assert.throws(() => replayWeek(true, 0.9, score), /matchup score/);
  const grade = (score: number | string) =>
    replayWeek(true, 0.9, score).matchupUpdates![1]!;
  assert.equal(grade("6").performanceRating, 67);
  assert.equal(grade(4).performanceRating, 74);
  assert.equal(grade(0).performanceRating, 60);
  assert.deepEqual(Object.keys(grade(0)).sort(), [
    "awayRank",
    "homeRank",
    "id",
    "performanceRating",
    "previewRating",
  ]);
  assert.equal(
    replayWeek(false, 0.9, null).matchupUpdates![1]!.performanceRating,
    null,
  );
});

void test("bye and unfinished stat lines cannot move the next week's power cohort", () => {
  for (const status of ["bye", false] as const) {
    const replay = replayWeek(status, 0.9);
    assert.deepEqual(replay, replayWeek(status, 0.1));
    assert.equal(replay.weekUpdates![4]!.powerRating, 50);
    assert.equal(replay.weekUpdates![7]!.formRating, 74);
    assert.equal(replay.weekUpdates![0]!.talentRating, 61);
    assert.equal(replay.weekUpdates![7]!.talentRating, 77);
    for (const row of replay.weekUpdates!)
      for (const field of [
        "powerStatEwma",
        "powerStatScore",
        "powerComposite",
        "powerTalent",
        "gmLadderRating",
        "powerElo",
      ])
        assert.ok(!(field in row));
    if (status === false)
      assert.equal(replay.matchupUpdates![1]!.performanceRating, null);
  }
  assert.notDeepEqual(replayWeek(true, 0.9), replayWeek(true, 0.1));
  assert.deepEqual(replayWeek(null, 0.9), replayWeek(true, 0.9));
});

void test("preserving the opening roster retains new dated grades for the next week", () => {
  assert.deepEqual(replayWeek(true, 0.9).weekUpdates![0]!.powerTalentDetails, {
    snapshotDate: "2030-01-01",
    expectedCategoryPoints: 4,
    overallGrades: { p: [{ date: "2030-01-01", grade: 75 }] },
  });
});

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
      performanceImpact: 1 - i,
      performanceRating: 85 - i * 60,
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
    m.performanceRating,
    matchupMerit(first[0]!.percentile, first[1]!.percentile, 55, {
      homeGrade: 85,
      awayGrade: 25,
      margin: 0,
      categories: 8,
    }).realized,
  );
  teamWeeks[2]!.performanceImpact = -1;
  assert.deepEqual(replay(), r);
  teamWeeks[0]!.performanceImpact = -1;
  assert.equal(replay().weekUpdates![0]!.powerRating, w[0]!.powerRating);
  assert.notEqual(replay().weekUpdates![2]!.powerRating, w[2]!.powerRating);
  const scoped = scopePowerRolloverUpdates("w1", weeks, matchups, {
    weekUpdates: w,
    matchupUpdates: [m],
  });
  assert.equal(scoped.weekUpdates.length, 2);
  assert.equal(
    scoped.matchupUpdates[0]!.performanceRating,
    m.performanceRating,
  );
  assert(!Object.hasOwn(scoped.matchupUpdates[0]!, "homeRank"));
});
void test("a change in official standings moves only the standings share of award scores", () => {
  const rows = ["a", "b"].map((gshlTeamId, i) => ({
    gshlTeamId,
    seasonType: "RS",
    performanceRating: 50,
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

void test("empty roster evidence stays neutral in fresh and archived projections", () => {
  for (const archived of [true, false]) {
    const teams = ["a", "b", "c", "d"].map((id) => ({ id }));
    const weeks = [1, 2].map((weekNum) => ({
      id: "w" + weekNum,
      weekNum,
      weekType: "RS",
      startDate: "2030-01-0" + weekNum,
    }));
    const updates = teams.map(({ id }) => ({
      gshlTeamId: id,
      weekId: "w2",
      powerTalentDetails: {
        rosterSize: id === "a" ? 0 : 15,
        snapshotDate: "2030-01-02",
        expectedCategoryPoints: id === "a" ? 0 : 5,
      },
    }));
    const result = ratePowerUpdates(
      {
        updatedWeekRows: 4,
        updatedSeasonRows: 0,
        updatedMatchupRows: 0,
        dryRun: true,
        weekUpdates: updates,
      },
      {
        season: { categories: ["G"] },
        teams,
        weeks,
        projections: teams.map(({ id }) => ({
          teamId: id,
          rosterScore: 0,
          ownerScore: 0,
        })),
        teamWeeks: [
          ...teams.map(({ id }) => ({
            weekId: "w1",
            gshlTeamId: id,
            performanceImpact: 1,
          })),
          ...(archived ? structuredClone(updates) : []),
        ],
        matchups: [
          ["a", "b"],
          ["c", "d"],
        ].map(([homeTeamId, awayTeamId]) => ({
          weekId: "w1",
          isComplete: true,
          homeTeamId,
          awayTeamId,
        })),
      },
    );
    assert.deepEqual(
      result.weekUpdates?.map((r) => r.powerRating),
      [50, 50, 50, 50],
    );
  }
});

void test("every season publishes adaptive grades after opening week", () => {
  const expected = projectAdaptivePower(
    ["a", "b", "c", "d"].map((id, i) => ({
      id,
      openingRoster: 0,
      ownerScore: 0,
      impact: [[0.9, 0.4, 0.5, 0.6][i]!],
      expectedCategoryPoints: 8,
    })),
    2,
  );
  for (const year of [2015, 2027, 2028]) {
    const rows = replayWeek(true, 0.9, 6, undefined, undefined, year).weekUpdates!;
    assert.deepEqual(
      rows.map((row) => row.powerRating),
      [50, 50, 50, 50, ...expected.map((row) => row.grade)],
    );
  }
});

void test("rated rows produce minimal patches and reruns are empty", () => {
  const patch = replayWeek(true, 0.9, 6, "2030-01-02", 0).matchupUpdates![1]!;
  const game = { ...patch, performanceRating: null };
  assert.deepEqual(matchupChanges([game], [patch]), [
    { id: patch.id, expected: game, next: { performanceRating: 67 } },
  ]);
  assert.deepEqual(matchupChanges([patch], [patch]), []);
  const completed = {
    homeTeamId: "a",
    awayTeamId: "b",
    homeScore: 1,
    awayScore: 0,
    isComplete: true,
  };
  assert.equal(
    matchupPerformance(
      completed,
      ["G"],
      { GS: 0, performanceRating: null },
      { performanceRating: 75 },
    ),
    null,
  );
});

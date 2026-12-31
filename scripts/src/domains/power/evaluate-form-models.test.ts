import { grades, current, transitionStudy } from "./transition-study";
import assert from "node:assert/strict";
import test from "node:test";
import {
  calibrate,
  candidates,
  evaluateFormModels,
  replay,
} from "./evaluate-form-models";
import {
  projectTeamPower,
  POWER_PROFILE,
} from "../../../../src/lib/utils/domain/team-power";
const teams = ["a", "b"].map((_id) => ({ _id }));
const projections = teams.map(({ _id }) => ({
  teamId: _id,
  rosterScore: _id === "a" ? 1 : -1,
  ownerScore: 0,
}));
function season(year: number) {
  const weeks = [1, 2, 3, 4].map((weekNum) => ({
    _id: String(weekNum),
    weekNum,
    startDate: "2021-01-0" + weekNum,
    weekType: weekNum === 4 ? "PO" : "RS",
  }));
  const teamWeekStatLines = weeks.flatMap((w) =>
    teams.map((t) => ({
      weekId: w._id,
      gshlTeamId: t._id,
      GS: 45,
      teamWeeklyImpact: t._id === "a" ? 1 : -1,
      powerTalent: t._id === "a" ? 80 : 20,
      powerTalentDetails: {
        snapshotDate: w.startDate,
        rosterSize: 15,
        expectedCategoryPoints: t._id === "a" ? 6 : 4,
      },
    })),
  );
  const matchups = weeks.map((w) => ({
    weekId: w._id,
    homeTeamId: "a",
    awayTeamId: "b",
    homeScore: 5,
    awayScore: 4,
    isComplete: true,
  }));
  const read = (includePlayoffs = false) =>
    replay(
      year,
      { teams, weeks, matchups, teamWeekStatLines },
      projections,
      includePlayoffs,
    );
  return { teamWeekStatLines, matchups, read };
}
void test("replay excludes playoffs, current-week evidence, future rosters and unfinished results", () => {
  const { read, teamWeekStatLines, matchups } = season(2023);
  const before = read();
  assert.equal(before.length, 3);
  teamWeekStatLines[2]!.teamWeeklyImpact = -99;
  assert.deepEqual(read().slice(0, 2), before.slice(0, 2));
  assert.notDeepEqual(read()[2], before[2]);
  matchups[1]!.isComplete = false;
  assert.equal(read()[2]!.teams[0]!.impact[1], null);
  matchups[1]!.isComplete = true;
  matchups[1]!.homeScore = 4;
  assert.equal(read()[1]!.games.length, 0);
  assert.equal(read()[2]!.teams[0]!.impact[1], -99);
  teamWeekStatLines[0]!.powerTalentDetails.snapshotDate = "2021-01-02";
  assert.throws(read, /Future roster/);
});
void test("holdout cannot choose weights or calibrate the logistic slope", () => {
  const prior = [...season(2018).read(), ...season(2019).read()];
  const final = season(2024);
  const run = () => evaluateFormModels([...prior, ...final.read()]);
  const before = run();
  final.matchups.forEach((m) => (m.homeScore = 1));
  const after = run();
  assert.deepEqual(after.selected.profile, before.selected.profile);
  assert.equal(after.selected.slope, before.selected.slope);
  assert.notEqual(after.selected.heldOut.brier, before.selected.heldOut.brier);
  assert.equal(candidates().length, 325);
  assert.equal(calibrate([{ gap: 0, win: 1 }]), 0);
  const inputs = prior[1]!.teams;
  assert.deepEqual(
    projectTeamPower(inputs),
    projectTeamPower(inputs, POWER_PROFILE),
  );
  assert.throws(
    () => projectTeamPower(inputs, { ...POWER_PROFILE, halfLife: 0 }),
    /profile/,
  );
});

void test("transition clocks use prior starts and postseason confidence is independent", () => {
  const { read, teamWeekStatLines, matchups } = season(2024);
  const before = read(true);
  assert.equal(before[3]!.playoff, true);
  assert.deepEqual(before[3]!.enteringStarts, [135, 135]);
  teamWeekStatLines[2]!.GS = 15;
  assert.deepEqual(read(true).slice(0, 2), before.slice(0, 2));
  assert.deepEqual(read(true)[2]!.enteringStarts, [60, 90]);
  matchups[1]!.isComplete = false;
  const w = read(true)[2]!;
  assert.deepEqual(w.enteringStarts, [45, 45]);
  assert.notDeepEqual(
    grades(w, current),
    grades(w, { ...current, clock: "matchups" }),
  );
  const po = before[3]!;
  assert.deepEqual(
    grades(po, current),
    projectTeamPower(po.teams).map((t) => t.grade),
  );
  assert.notDeepEqual(
    grades(po, current),
    grades(po, { ...current, playoffs: true }),
  );
  const grid = transitionStudy(
    [2018, 2019, 2024].flatMap((y) => season(y).read(true)),
  );
  assert.equal(grid.length, 111);
  for (const end of [14, 16, 18, 20])
    assert.equal(grid.filter((policy) => policy.end === end).length, 12);
  assert.equal(grid[0]!.later.playoffs!.n, 1);
  assert.equal(grid[0]!.later.regular!.n, 2);
});

void test("hybrid tapers match Week 16 through Week 5 and standard grades by Week 12", () => {
  const input = season(2024).read(true);
  const w = input[1]!;
  for (const curve of ["switch", "blend", "two-stage"] as const) {
    const policy = { ...current, end: 12, curve };
    for (let week = 2; week <= 16; week++) {
      const row = { ...w, week };
      const hybrid = grades(row, policy);
      const fast = grades(row, { ...current, end: 12 });
      const slow = grades(row, { ...current, end: 16 });
      if (week <= 5) assert.deepEqual(hybrid, slow);
      else if (
        curve === "switch" ||
        week >= 12 ||
        (curve === "blend" && week >= 9)
      )
        assert.deepEqual(hybrid, fast);
      else assert.ok(hybrid[0]! > slow[0]! && hybrid[0]! < fast[0]!);
    }
    const po = input[3]!;
    assert.deepEqual(grades(po, policy), grades(po, current));
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { projectAdaptivePower } from "../../../../src/lib/utils/domain/early-power";
import {
  projectTeamPower,
  POWER_PROFILE,
} from "../../../../src/lib/utils/domain/team-power";
import {
  earlyPower,
  weekEvidence,
  liveFactors,
  factors,
} from "./early-experiments";
import { prepare } from "./adaptive-study";
import { replay } from "./evaluate-form-models";

const inputs = [1, -1].map((v, i) => ({
  id: String(i),
  impact: [v],
  openingRoster: v,
  ownerScore: v,
  expectedCategoryPoints: 5 + v,
}));
void test("adaptive confidence fades to exact standard power and does not count byes", () => {
  const early = projectAdaptivePower(inputs, 2);
  const strong = projectTeamPower(inputs, { ...POWER_PROFILE, priorWeeks: 1 });
  assert.ok(
    Math.abs(early[0]!.grade - 50 - (strong[0]!.grade - 50) / Math.sqrt(5)) <
      1e-9,
  );
  assert.deepEqual(
    projectAdaptivePower(
      inputs.map((t) => ({ ...t, impact: [null, ...t.impact] })),
      2,
    ),
    early,
  );
  for (const week of [1, 16, 19])
    assert.deepEqual(
      projectAdaptivePower(inputs, week),
      projectTeamPower(inputs),
    );
  const idle = inputs.map((t) => ({ ...t, impact: [null] }));
  assert.deepEqual(projectAdaptivePower(idle, 2), projectTeamPower(idle));
});
void test("the linear taper continues past Week 6 through Week 15", () => {
  for (const week of [3, 6, 9, 15]) {
    const teams = inputs.map((t) => ({
      ...t,
      impact: Array<number>(week - 1).fill(t.impact[0]!),
    }));
    const fade = (16 - week) / 14;
    const base = projectTeamPower(teams, {
      ...POWER_PROFILE,
      priorWeeks: 0.5 + 0.5 * fade,
    });
    const weight = 1 + fade * (Math.sqrt((week - 1) / (week + 3)) - 1);
    const expected = 50 + (base[0]!.grade - 50) * weight;
    assert.equal(projectAdaptivePower(teams, week)[0]!.grade, expected);
  }
});
void test("operational and experimental paths agree, including shortened weeks and missing shots", () => {
  const ev = weekEvidence(
    [
      { GS: 15, GP: 16 },
      { GS: 18, GP: 23 },
    ],
    3,
    [1, -1],
  );
  const teams = inputs.map((t, i) => ({
    ...t,
    evidence: [ev[i]!],
    continuity: 0,
    projectedVolume: 35,
  }));
  assert.equal(ev[0]!.shooting, 0);
  assert.equal(ev[0]!.goaltending, 0);
  assert.deepEqual(
    earlyPower(teams, 2, liveFactors),
    projectAdaptivePower(inputs, 2),
  );
  assert.ok(
    earlyPower(teams, 2, new Set(factors)).every((r) =>
      Number.isFinite(r.grade),
    ),
  );
});
void test("a later result or shot count cannot change earlier evidence", () => {
  const teams = inputs.map((t) => ({ _id: t.id, franchiseId: t.id }));
  const weeks = [1, 2, 3].map((weekNum) => ({
    _id: String(weekNum),
    weekNum,
    weekType: "RS",
    gameDays: 7,
    startDate: "2020-01-0" + weekNum,
  }));
  const matchups = weeks.map((w) => ({
    weekId: w._id,
    homeTeamId: "0",
    awayTeamId: "1",
    homeScore: 5,
    awayScore: 4,
    isComplete: true,
  }));
  const teamWeekStatLines = weeks.flatMap((w) =>
    teams.map((t) => ({
      gshlTeamId: t._id,
      weekId: w._id,
      teamWeeklyImpact: 1,
      GS: 40,
      G: 8,
      SOG: 80,
      powerTalentDetails: { projectedAppearances: 40 },
    })),
  );
  const data = { teams, weeks, matchups, teamWeekStatLines };
  const run = () =>
    prepare(
      replay(
        2020,
        data,
        inputs.map((t) => ({
          teamId: t.id,
          rosterScore: t.openingRoster,
          ownerScore: t.ownerScore,
        })),
      ),
      data,
      inputs.map((t) => ({ id: t.id, opening: ["p"] })),
      new Map(),
    ).output;
  const before = run();
  teamWeekStatLines[2]!.G = 20;
  teamWeekStatLines[2]!.teamWeeklyImpact = -1;
  assert.deepEqual(run().slice(0, 2), before.slice(0, 2));
  assert.notDeepEqual(run()[2], before[2]);
});

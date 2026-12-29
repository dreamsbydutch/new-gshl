import test from "node:test";
import assert from "node:assert/strict";
import { rateTeamPeriods, type TeamInputs } from "./team-publication";

void test("a future season refresh grades the live week without moving earlier season awards", () => {
  const input: TeamInputs = {
    year: 2030,
    cats: ["G", "A", "P", "PPP", "SOG", "HIT", "BLK", "W", "GAA", "SVP"],
    weeks: [1, 2].map((n) => ({
      id: "w" + n,
      weekNum: n,
      weekType: "RS",
      startDate: "2029-10-0" + n,
    })),
    days: [],
    teamDays: [],
    teamWeeks: [],
    seasons: [],
    fixtures: [],
    splits: [],
    totals: [],
    picks: [],
    standings: [],
    exposure: new Map([
      ["w1", 3],
      ["w2", 3],
    ]),
    projections: [],
    decisions: new Map(),
  };
  for (const [i, id] of ["a", "b"].entries()) {
    input.projections = [
      ...input.projections,
      { teamId: id, rosterScore: i, ownerScore: i },
    ];
    const base = {
      gshlTeamId: id,
      GS: 1,
      G: 1 + i,
      A: 1,
      P: 2 + i,
      PPP: 0,
      SOG: 3,
      HIT: 1,
      BLK: 1,
      W: 0,
      GA: 0,
      SA: 0,
      SV: 0,
      TOI: 0,
    };
    input.seasons.push({ ...base, seasonType: "RS", overallRk: i + 1 });
    input.splits.push({
      ...base,
      playerId: "p" + id,
      seasonType: "RS",
      posGroup: "D",
      Rating: 2,
    });
    for (const week of input.weeks) {
      const date = String(week.startDate),
        weekId = String(week.id);
      input.days.push({ ...base, playerId: "p" + id, date, weekId });
      input.teamDays.push({ ...base, date, weekId });
      input.teamWeeks.push({ ...base, weekId });
      input.decisions.set(id + "|" + date, {
        bad: weekId === "w2" ? 1 : 0,
        alternatives: 1,
      });
    }
  }
  rateTeamPeriods(input);
  const prior = structuredClone(input.seasons);
  assert(
    input.teamWeeks.every(
      (t) =>
        Number.isFinite(t.teamGrade) && Number.isFinite(t.teamWeeklyImpact),
    ),
  );
  assert(
    input.seasons.every(
      (t) =>
        Number.isFinite(t.GMOYRating) &&
        t.BS === "0" &&
        t.calderRating === null,
    ),
  );
  input.teamWeeks[1]!.G = 30;
  rateTeamPeriods(input);
  assert.deepEqual(input.seasons, prior);
  for (const row of [...input.seasons, ...input.splits]) row.GS = 2;
  rateTeamPeriods(input);
  assert(input.seasons.every((t) => t.BS === "1"));
  assert.notEqual(input.seasons[0]!.teamGrade, prior[0]!.teamGrade);
});

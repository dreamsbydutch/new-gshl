import test from "node:test";
import assert from "node:assert/strict";
import { frozenTeamWeekScorer } from "./team-period-grades";
import {
  awardFields,
  rateTeamPeriods,
  refreshStandingsCredit,
  type TeamInputs,
} from "./team-publication";

function fixture() {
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
  return input;
}

void test("a future season refresh grades the live week without moving earlier season awards", () => {
  const input = fixture();
  rateTeamPeriods(input);
  const prior = structuredClone(input.seasons);
  assert(
    input.teamWeeks.every(
      (t) =>
        Number.isFinite(t.performanceRating) &&
        Number.isFinite(t.performanceImpact),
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
  assert.notEqual(
    input.seasons[0]!.performanceRating,
    prior[0]!.performanceRating,
  );
});

void test("Vezina combines full-precision weekly shares before weighting", () => {
  const input = fixture();
  const stats = { W: 2, GA: 7, TOI: 180, SV: 81, SA: 88 };
  const week = input.teamWeeks[0]!;
  Object.assign(week, stats);
  for (const playerId of ["g1", "g2"])
    input.days.push({
      playerId,
      gshlTeamId: "a",
      weekId: "w1",
      date: "2029-10-01",
      posGroup: "G",
      GS: 1,
    });
  const { shares } = frozenTeamWeekScorer()({
    year: input.year,
    start: "2029-10-01",
    exposure: 3,
    format: 2025,
    cats: input.cats,
    q: true,
    stats: Object.fromEntries(
      Object.entries(week).map(([k, v]) => [k, Number(v)]),
    ),
  });
  const weekly = (100 * (shares.W! + shares.GAA! + shares.SVP!)) / 3;
  rateTeamPeriods(input);
  // Season rates are tied. Only team A qualified in the published week.
  assert.equal(input.seasons[0]!.vezinaRating, 0.65 * weekly + 0.35 * 50);
  assert.equal(input.seasons[1]!.vezinaRating, 0.35 * 50);
});

void test("a team without goalie minutes cannot earn shutout credit", () => {
  const input = fixture();
  // Hold the weekly component fixed to isolate the season rate categories.
  for (const row of input.teamWeeks)
    Object.assign(row, {
      G: 12,
      A: 19,
      P: 31,
      PPP: 8,
      SOG: 95,
      HIT: 45,
      BLK: 32,
    });
  rateTeamPeriods(input);
  const empty = input.seasons[0]!.performanceRating;
  Object.assign(input.seasons[0]!, { TOI: 60, GA: 3, SV: 27, SA: 30 });
  rateTeamPeriods(input);
  assert(Number(input.seasons[0]!.performanceRating) > Number(empty));
  assert(
    Number(input.seasons[0]!.vezinaRating) >
      Number(input.seasons[1]!.vezinaRating),
  );
});

void test("week and season grades recognize the same aliases as team days", () => {
  const canonical = fixture();
  canonical.teamWeeks[0]!.SOG = 110;
  const aliases = structuredClone(canonical);
  aliases.cats = [
    "G",
    "A",
    "P",
    "PPP",
    " shots ",
    "HITS",
    "BLOCKS",
    "WINS",
    "GAA",
    "SV%",
    "SOG",
  ];
  rateTeamPeriods(canonical);
  rateTeamPeriods(aliases);
  assert.deepEqual(aliases.teamWeeks, canonical.teamWeeks);
  assert.deepEqual(aliases.seasons, canonical.seasons);
});

void test("a correction removing all starts clears published week and season grades", () => {
  const input = fixture();
  rateTeamPeriods(input);
  for (const row of [...input.teamWeeks, ...input.seasons, ...input.splits])
    row.GS = 0;
  rateTeamPeriods(input);
  assert(
    input.teamWeeks.every(
      (t) => t.performanceRating === null && t.performanceImpact === null,
    ),
  );
  assert(input.seasons.every((t) => t.performanceRating === null));
  assert(input.seasons.every((t) => awardFields.every((k) => t[k] === null)));
});

void test("standings require a complete table and cannot revive a withdrawn race", () => {
  const input = fixture();
  rateTeamPeriods(input);
  const updates = input.seasons.map(({ gshlTeamId }, i) => ({
    gshlTeamId,
    seasonType: "RS",
    overallRk: 2 - i,
  }));
  assert.throws(() => refreshStandingsCredit(input.seasons, updates.slice(1)));
  assert.throws(() =>
    refreshStandingsCredit(input.seasons, [updates[0]!, updates[0]!]),
  );
  assert.throws(() =>
    refreshStandingsCredit(input.seasons, [
      updates[0]!,
      { ...updates[1]!, overallRk: null },
    ]),
  );
  input.seasons[0]!.GS = 0;
  input.splits[0]!.GS = 0;
  rateTeamPeriods(input);
  assert(input.seasons.every((t) => awardFields.every((k) => t[k] === null)));
  refreshStandingsCredit(input.seasons, updates);
  assert(updates.every((t) => !("hartRating" in t)));
});

void test("consolation weeks never add to championship grades", () => {
  const input = fixture();
  for (const row of input.seasons)
    Object.assign(row, { seasonType: "PO", GS: 2 });
  for (const week of input.weeks) week.weekType = "PO";
  input.fixtures = [
    { weekId: "w1", homeTeamId: "a", awayTeamId: "c", gameType: "QF" },
    { weekId: "w2", homeTeamId: "a", awayTeamId: "b", gameType: "LT" },
  ];
  rateTeamPeriods(input);
  const grade = input.seasons[0]!.performanceRating;
  assert(Number.isFinite(grade));
  assert.equal(input.seasons[1]!.performanceRating, null);
  for (const t of [...input.teamWeeks, ...input.teamDays])
    if (t.weekId === "w2") t.G = 50;
  rateTeamPeriods(input);
  assert.equal(input.seasons[0]!.performanceRating, grade);
  assert.equal(input.seasons[1]!.performanceRating, null);
});

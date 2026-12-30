import reference from "./team-grade-reference.json";
import assert from "node:assert/strict";
import test from "node:test";
import { frozenTeamWeekScorer, teamSeasonGrade } from "./team-period-grades";

void test("the frozen schedule-adjusted week can exceed 100 without using an opponent", () => {
  const score = frozenTeamWeekScorer();
  const week = {
    year: 2022,
    start: "2022-03-21",
    exposure: 3.375,
    format: 2021,
    cats: ["G", "A", "P", "PPP", "SOG", "HIT", "BLK", "W", "GAA", "SVP"],
    q: true,
    stats: {
      G: 21,
      A: 29,
      P: 50,
      PPP: 15,
      SOG: 136,
      HIT: 77,
      BLK: 46,
      W: 2,
      SV: 50,
      GA: 2,
      TOI: 120.05,
      SA: 52,
    },
  };
  const result = score(week);
  assert.equal(result.grade, 106.22);
  assert(Math.abs(result.impact - 1.0076118277579034) < 1e-10);
  assert(score({ ...week, q: false }).grade < result.grade);
  assert.deepEqual(score(week), result);
});
void test("a championship run has duration credit, no aggregate recovery and no grade without games", () => {
  const stats = {
    G: 4.6499999999999995,
    A: 7.75,
    P: 12.4,
    PM: 3.6166666666666667,
    PPP: 3.7642857142857142,
    SOG: 41.33333333333333,
    HIT: 15.721428571428572,
    BLK: 9.89047619047619,
    W: 0.369047619047619,
    GAA: -1.141366378607533,
    SVP: 0.9585798816568047,
  };
  const score = (n: number) =>
    teamSeasonGrade(2017, stats, Array(n).fill(0.8670556793714232), true);
  assert.equal(score(0), null);
  assert.equal(score(3), 101.4);
  assert(score(1)! < score(2)! && score(2)! < score(3)!);
  assert.throws(() => score(4));
});
void test("regular-season shrinkage expires after six completed weeks", () => {
  const stats = {
    G: 4.297462406015037,
    A: 6.424342105263157,
    P: 10.721804511278194,
    PM: 0.7138157894736841,
    PPP: 3.714755639097744,
    SOG: 33.59304511278195,
    HIT: 15.601973684210524,
    BLK: 9.94971804511278,
    W: 0.6118421052631579,
    GAA: -0.03806488286166714,
    SVP: 0.920844327176781,
  };
  const score = (n: number) =>
    teamSeasonGrade(2017, stats, Array(n).fill(0.6914456449303702), false);
  assert.equal(score(0), null);
  assert.equal(score(1), 67.41);
  assert.equal(score(6), 102.23);
  assert.equal(score(21), 102.23);
});

void test("all frozen season lines stay finite and monotone as weekly impact improves", () => {
  for (const playoffs of [false, true]) {
    const pool = playoffs ? reference.playoffs : reference.regular;
    for (const { format, val } of pool.reference) {
      const values = Object.fromEntries(
        Object.entries(val).map(([k, v]) => [k, Number(v)]),
      );
      const grades = [-1, 0, 1].map(
        (z) =>
          teamSeasonGrade(
            format,
            values,
            Array(playoffs ? 3 : 6).fill(pool.weeklyMean + z * pool.weeklySD),
            playoffs,
          )!,
      );
      assert(grades.every(Number.isFinite));
      assert(grades[0]! <= grades[1]! && grades[1]! <= grades[2]!);
      const shortened = teamSeasonGrade(
        format,
        values,
        [pool.weeklyMean],
        playoffs,
      )!;
      assert(Number.isFinite(shortened));
      if (!playoffs)
        assert(Math.abs(shortened - 50) <= Math.abs(grades[1]! - 50));
    }
  }
});

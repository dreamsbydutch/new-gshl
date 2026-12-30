import assert from "node:assert/strict";
import test from "node:test";
import { createPeriodGrader, positionalNhlRating } from "./period-grades";
import {
  gradePosition,
  periodGrade,
  periodScorer,
} from "../../runtime/player-period-grade";
import { MARKET_APPEARANCE_VERSION } from "../../../../src/lib/utils/domain/rating-versions";
import reference from "../../runtime/player-period-reference.json";

test("goalie weeks distinguish several relief outings from a full start", () => {
  const observe = periodScorer(2027);
  const row = {
    posGroup: "G",
    GS: 3,
    ratingAppearances: 3,
    Rating: 0,
    ratingVersion: MARKET_APPEARANCE_VERSION,
    W: 0,
    GA: 0,
    SV: 24,
    SA: 24,
    TOI: 60,
  };
  const original = observe(row, "week")!;
  const relief = observe(row, "week", [20, 20, 20])!;
  const full = observe(row, "week", [56, 2, 2])!;
  assert.equal(full.impact, original.impact);
  assert.equal(periodGrade(original, "week"), 92.02);
  assert.equal(periodGrade(relief, "week"), 75.82);
  assert.throws(() => observe(row, "week", [60]), /one duration/);
});

const categories = "G A P PPP SOG HIT BLK W GAA SVP".split(" ");
const seasons = [
  { _id: "s1", year: "2025", categories },
  { _id: "s2", year: "2026", categories },
];
const skater = (seasonId: string, Rating: number, GS: number) => ({
  _id: seasonId,
  seasonId,
  playerId: "p",
  gshlTeamId: "t-" + seasonId,
  posGroup: "F",
  seasonType: "PO",
  GS,
  Rating,
  ratingAppearances: GS,
  ratingVersion: "gshl-category-impact-v3-market-v1",
});

test("position curves hit 50, 75 and 90 at their frozen thresholds", () => {
  for (const curves of Object.values(reference.refs))
    for (const position of ["F", "D", "G"] as const) {
      const grade = (impact: number) =>
        gradePosition({ position, impact }, curves);
      const { downside, strong, elite } = curves[position];
      assert.deepEqual(
        [-downside, 0, strong, elite].map(grade),
        [25, 50, 75, 90],
      );
      assert.ok(grade(elite * 3) > 90 && grade(elite * 3) < 100);
    }
  const one = { position: "F", impact: 1 } as const;
  for (const period of ["week", "split", "total", "career"] as const)
    assert.equal(
      periodGrade(one, period, "LT"),
      periodGrade(one, period, "PO"),
    );
  assert.throws(() => periodGrade(one, "nhl", "LT"), /regular seasons only/);
  for (const phase of ["", "CC"])
    assert.throws(
      () => periodGrade(one, "total", phase),
      /Unknown period phase/,
    );
});

test("playoff totals use the playoff curve and unplayed rows stay unrated", () => {
  const { grade } = createPeriodGrader(seasons, []);
  const row = skater("s2", reference.refs["total-po"].F.strong, 6);
  assert.equal(grade(row, "total").performanceRating, 75);
  assert.ok(
    grade({ ...row, seasonType: "RS" }, "total").performanceRating! < 75,
  );
  assert.deepEqual(
    grade({ ...row, GS: 0, Rating: 0, ratingAppearances: 0 }, "total"),
    { performanceRating: null, performanceRatingVersion: "gshl-position-v1" },
  );
  assert.throws(
    () =>
      grade(
        { ...row, ratingVersion: "gshl-category-impact-v3-market-playoff-v1" },
        "total",
      ),
    /Unverified market contribution/,
  );
});

test("losers' tournament weeks use the playoff curve", () => {
  const grader = createPeriodGrader(seasons, [
    { _id: "po", weekType: "PO" },
    { _id: "lt", weekType: "LT" },
  ]);
  const week = {
    ...skater("s2", 6, 3),
    ratingVersion: "gshl-category-impact-v3-market-v2",
  };
  assert.deepEqual(
    grader.grade({ ...week, weekId: "lt" }, "week"),
    grader.grade({ ...week, weekId: "po" }, "week"),
  );
  // Week curves were refit, so an earlier contribution cannot use them.
  assert.throws(
    () => grader.grade({ ...skater("s2", 6, 3), weekId: "po" }, "week"),
    /Unverified market contribution/,
  );
});

test("NHL rows with nothing to grade stay null", () => {
  const goalie = { posGroup: "G", GP: 1, W: 0, GA: 0, SA: 0, SV: 0, TOI: 0 };
  assert.equal(positionalNhlRating({ posGroup: "F", GP: 0 }, 2026), null);
  assert.equal(positionalNhlRating(goalie, 2026), null);
  assert.equal(positionalNhlRating({ ...goalie, TOI: 4 }, 2026), null);
  assert.ok(
    positionalNhlRating({ ...goalie, TOI: 20, SA: 5, SV: 5 }, 2026)! > 0,
  );
});

test("goalie wins count for a quarter and careers sum season contributions", () => {
  const { grade, careers } = createPeriodGrader(seasons, []);
  const goalie = (W: number) =>
    grade(
      {
        ...skater("s2", 1, 8),
        posGroup: "G",
        GP: 8,
        W,
        GA: 20,
        SA: 240,
        SV: 220,
        TOI: 480,
      },
      "total",
    ).performanceRating!;
  assert.ok(goalie(8) > goalie(0));
  const parents = [skater("s1", 4, 5), skater("s2", 6, 3)];
  const career = { ...skater("s1", 10, 8), seasonId: undefined };
  assert.equal(
    careers(parents, false)(career).performanceRating,
    periodGrade({ position: "F", impact: 10 }, "career", "PO"),
  );
  assert.throws(
    () => careers(parents, false)({ ...career, GS: 9 }),
    /Career workload/,
  );
});

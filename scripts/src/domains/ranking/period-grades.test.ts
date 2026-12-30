import assert from "node:assert/strict";
import test from "node:test";
import { createPeriodGrader } from "./period-grades";
import { gradePosition, periodGrade } from "../../runtime/player-period-grade";
import reference from "../../runtime/player-period-reference.json";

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
  assert.throws(
    () => periodGrade({ position: "F", impact: 1 }, "total", "LT"),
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

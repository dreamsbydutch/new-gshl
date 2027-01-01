import assert from "node:assert/strict";
import test from "node:test";
import {
  matchupRatings,
  matchupCompetitiveness,
  matchupImportance,
} from "./matchup-rating";

void test("previews stand alone until completion, including after a correction", () => {
  const row = { previewRating: 40 };
  assert.equal(matchupRatings({ ...row, performanceRating: null }).rating, 40);
  assert.equal(matchupRatings({ ...row, performanceRating: 0 }).rating, 10);
  assert.equal(matchupRatings({ performanceRating: 71 }).rating, 71);
  assert.equal(
    matchupRatings({ previewRating: "40", performanceRating: "80" }).rating,
    70,
  );
  assert.equal(
    matchupRatings({ previewRating: 0, performanceRating: null }).rating,
    0,
  );
  assert.equal(matchupRatings({}).rating, null);
});

void test("editorial scores use game type and distinct official categories", () => {
  assert.deepEqual(
    ["CC", "NC", "LT", "QF", "SF", "F"].map(matchupImportance),
    [55, 55, 48, 68, 74, 80],
  );
  const categories = ["G", "SVP", "SV%", "W", "PPP"];
  assert.equal(
    matchupCompetitiveness({ homeScore: 2, awayScore: 2 }, categories),
    100,
  );
  assert.equal(
    matchupCompetitiveness({ homeScore: 3, awayScore: 1 }, categories),
    50,
  );
  assert.equal(
    matchupCompetitiveness(
      { homeScore: 3, awayScore: 1, isComplete: false },
      categories,
    ),
    null,
  );
  assert.equal(matchupCompetitiveness({}, categories), null);
});

void test("reopened games ignore stale grades and impossible scores never earn closeness", () => {
  assert.deepEqual(
    matchupRatings({
      isComplete: false,
      previewRating: 0,
      performanceRating: 90,
    }),
    { previewRating: 0, performanceRating: null, rating: 0 },
  );
  for (const [homeScore, awayScore] of [
    [-1, -1],
    [1.5, 0],
    [2, 2],
  ]) {
    assert.equal(
      matchupCompetitiveness({ homeScore, awayScore }, ["G", "A", "W"]),
      null,
    );
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import reference from "./gshl-performance-rating-reference.json";
import teamDays from "./team-day-rating-reference.json";
import {
  gshlPerformanceRating,
  projectGshlPerformanceRating,
  teamDayImpactVersion,
} from "./gshl-performance-rating";
import {
  GSHL_PERFORMANCE_RATING_VERSION,
  isContributionVersion,
  isVersionedRating,
  LEGACY_IMPACT_VERSION,
  MARKET_APPEARANCE_VERSION,
  MARKET_RATING_VERSION,
  PLAYER_SEASON_MARKET_VERSION,
  marketVersion,
  PLAYER_DAY_GRADE_VERSION,
  PLAYER_PERIOD_GRADE_VERSION,
  PLAYOFF_RATING_VERSION,
  RATING_PERIODS,
  requireContributionVersion,
  requireRatingVersions,
  TEAM_DAY_PERCENTILE_VERSION,
} from "./rating-versions";

const unknown = [
  "gshl-category-impact-v3-market-v1-future",
  "gshl-category-impact-v3-market-v9",
  "gshl-category-impact-v30",
  "gshl-category-impact-v3-team-day-v4-2025",
  "gshl-category-impact-v3-team-day-v3-2018",
  "gshl-performance-rating-100-v2",
  "bogus",
];

void test("the registry matches the frozen references", () => {
  assert.equal(reference.version, GSHL_PERFORMANCE_RATING_VERSION);
  assert.equal(reference.sourceVersion, LEGACY_IMPACT_VERSION);
  assert.equal(teamDays.version, TEAM_DAY_PERCENTILE_VERSION);
  assert.deepEqual(
    [...RATING_PERIODS].sort(),
    Object.keys(reference.periods).sort(),
  );
  for (let year = 2015; year < 2030; year++)
    assert.ok(isContributionVersion(teamDayImpactVersion(year)));
});

void test("unregistered versions stay ungraded and never pass for legacy scores", () => {
  for (const ratingVersion of unknown) {
    const row = { Rating: 20, ratingAppearances: 1, GP: 1, ratingVersion };
    for (const period of RATING_PERIODS) {
      assert.equal(gshlPerformanceRating(row, period), null);
      const projected = projectGshlPerformanceRating(row, period);
      assert.equal(projected.Rating, null);
      assert.equal(projected.categoryImpact, null);
      assert.throws(() => requireRatingVersions(period, row), /Unsupported/);
      assert.throws(
        () =>
          requireRatingVersions(period, {
            performanceRatingVersion: ratingVersion,
          }),
        /Unsupported/,
      );
    }
    assert.equal(isVersionedRating(ratingVersion), true);
    assert.throws(
      () => requireContributionVersion(ratingVersion),
      /Unsupported/,
    );
  }
  for (const version of [undefined, null, ""]) {
    assert.equal(isVersionedRating(version), false);
    assert.equal(requireContributionVersion(version), false);
  }
});

void test("writes accept a registered version only for its own periods", () => {
  const accepted = (field: string, version: string) =>
    RATING_PERIODS.filter((period) => {
      try {
        requireRatingVersions(period, { [field]: version });
        return true;
      } catch {
        return false;
      }
    });
  const seasons = ["playerSplitStatLines", "playerTotalStatLines"];
  for (const field of ["ratingVersion", "performanceRatingVersion"]) {
    for (const version of [LEGACY_IMPACT_VERSION, MARKET_RATING_VERSION])
      assert.deepEqual(accepted(field, version), [...RATING_PERIODS]);
    assert.deepEqual(accepted(field, PLAYOFF_RATING_VERSION), seasons);
    assert.deepEqual(accepted(field, PLAYER_SEASON_MARKET_VERSION), [
      ...seasons,
      "playerCareerSplitStatLines",
      "playerCareerTotalStatLines",
    ]);
    assert.deepEqual(accepted(field, MARKET_APPEARANCE_VERSION), [
      "playerDayStatLines",
      "playerWeekStatLines",
    ]);
    assert.deepEqual(accepted(field, teamDayImpactVersion(2027)), [
      "teamDayStatLines",
    ]);
    // Projected display ratings are never stored.
    assert.deepEqual(accepted(field, GSHL_PERFORMANCE_RATING_VERSION), []);
    assert.deepEqual(accepted(field, TEAM_DAY_PERCENTILE_VERSION), []);
  }
  for (const period of RATING_PERIODS)
    requireRatingVersions(period, { ratingVersion: marketVersion(period) });
  // Stored days stay readable and writable until they are graded again.
  for (const grade of [
    PLAYER_DAY_GRADE_VERSION,
    "gshl-day-v3-retro",
    "gshl-day-v2",
    "gshl-day-v1",
    "gshl-day-v1-retro",
  ]) {
    assert.deepEqual(accepted("ratingVersion", grade), []);
    assert.deepEqual(accepted("performanceRatingVersion", grade), [
      "playerDayStatLines",
    ]);
    const row = {
      performanceRating: 80,
      performanceRatingVersion: grade,
      GP: 1,
    };
    assert.equal(gshlPerformanceRating(row, "playerDayStatLines"), 80);
  }
  assert.deepEqual(
    accepted("performanceRatingVersion", PLAYER_PERIOD_GRADE_VERSION),
    RATING_PERIODS.slice(1, 6),
  );
  requireRatingVersions("matchups", { ratingVersion: "bogus" });
});

import assert from "node:assert/strict";
import test from "node:test";
import reference from "./gshl-performance-rating-reference.json";
import {
  compactGshlPerformanceRating,
  gshlPerformanceRating,
  MARKET_RATING_VERSION,
  projectGshlPerformanceRating,
  isGshlRatingPeriod,
} from "./gshl-performance-rating";

void test("regular-season totals and splits use the GSHL calendar without changing earned impact", () => {
  const row = {
    Rating: 159.27942,
    ratingVersion: MARKET_RATING_VERSION,
    ratingAppearances: 71,
    seasonType: "RS",
  };
  for (const period of [
    "playerTotalStatLines",
    "playerSplitStatLines",
  ] as const) {
    const projected = projectGshlPerformanceRating(row, period);
    assert.equal(projected.Rating, 90.29);
    assert.equal(projected.categoryImpact, row.Rating);
    assert.deepEqual(
      projectGshlPerformanceRating(projected, period),
      projected,
    );
    for (const seasonType of ["PO", "LT"]) {
      assert.equal(
        gshlPerformanceRating({ ...row, seasonType }, period),
        87.03,
      );
    }
    assert.equal(gshlPerformanceRating({ ...row, Rating: 0 }, period), 50);
    assert.equal(gshlPerformanceRating({ ...row, Rating: -25 }, period), 41.34);
    assert.equal(
      gshlPerformanceRating({ ...row, ratingAppearances: 0 }, period),
      null,
    );
    assert.equal(
      gshlPerformanceRating(
        { ...row, Rating: 2.41644, ratingAppearances: 11 },
        period,
      ),
      50.85,
    );
    assert.equal(
      compactGshlPerformanceRating(row.Rating, row.ratingVersion, period),
      90.29,
    );
  }
  assert.equal(
    gshlPerformanceRating(
      { ...row, Rating: 1000 },
      "playerCareerTotalStatLines",
    ),
    90,
  );
});

void test("regular-season workload normalization uses only counted starts and earned impact", () => {
  const base = {
    ratingVersion: MARKET_RATING_VERSION,
    seasonType: "RS",
    Rating: 25,
    ratingAppearances: 30,
  };
  for (const period of [
    "playerTotalStatLines",
    "playerSplitStatLines",
  ] as const) {
    for (const [posGroup, expected] of [
      ["F", 59.87],
      ["D", 59.39],
      ["G", 68.96],
    ] as const) {
      const row = { ...base, posGroup };
      assert.equal(gshlPerformanceRating(row, period), expected);
      assert.equal(
        gshlPerformanceRating({ ...row, GP: 70, GS: 50 }, period),
        expected,
      );
      assert.equal(
        gshlPerformanceRating(
          { ...row, ratingAppearances: undefined, GS: "30" },
          period,
        ),
        expected,
      );
      assert.equal(gshlPerformanceRating({ ...row, Rating: 0 }, period), 50);
      assert.equal(
        gshlPerformanceRating({ ...row, seasonType: "PO" }, period),
        57.42,
      );
      assert.equal(
        gshlPerformanceRating({ ...row, ratingAppearances: 5 }, period),
        58.66,
      );
      assert.equal(
        gshlPerformanceRating({ ...row, ratingAppearances: 70 }, period),
        58.66,
      );
      const projected = projectGshlPerformanceRating(row, period);
      assert.equal(projected.categoryImpact, 25);
      assert.deepEqual(
        projectGshlPerformanceRating(projected, period),
        projected,
      );
    }
    const goalie = { ...base, posGroup: "G" };
    assert.equal(
      gshlPerformanceRating({ ...goalie, Rating: -25 }, period),
      41.34,
    );
    assert.equal(
      gshlPerformanceRating({ ...goalie, Rating: 100 }, period),
      89.26,
    );
    assert.equal(
      gshlPerformanceRating({ ...goalie, ratingAppearances: 18 }, period),
      58.66,
    );
    assert.equal(
      gshlPerformanceRating({ ...goalie, ratingAppearances: 60 }, period),
      58.66,
    );
  }
});

void test("all GSHL player/team periods share bounded, monotone, versioned historical scales", () => {
  for (const name of Object.keys(reference.periods)) {
    if (!isGshlRatingPeriod(name)) throw Error("Unknown reference period");
    const period = reference.periods[name];
    assert.ok(period.sampleSize >= 100);
    assert.match(period.sourceSha256, /^[a-f0-9]{64}$/);
    assert.equal(period.knots.length, 1001);
    const row = {
      Rating: 0,
      ratingVersion: reference.sourceVersion,
      ratingAppearances: 2,
    };
    let previous = -1;
    for (const value of period.knots) {
      const rating = gshlPerformanceRating({ ...row, Rating: value }, name)!;
      assert.ok(rating >= 0 && rating <= 100 && rating >= previous, name);
      previous = rating;
    }
    assert.equal(gshlPerformanceRating({ ...row, Rating: -1e9 }, name), 0);
    assert.equal(gshlPerformanceRating({ ...row, Rating: 1e9 }, name), 100);
    const projected = projectGshlPerformanceRating(
      { ...row, Rating: 156.688 },
      name,
    );
    assert.ok(projected.Rating! >= 0 && projected.Rating! <= 100);
    assert.equal(projected.categoryImpact, 156.688);
    assert.equal(projected.averageRating, null);
    assert.deepEqual(projectGshlPerformanceRating(projected, name), projected);
  }
});

void test("day and week use their own workload landscapes; week ratings never average day scores", () => {
  const row = {
    Rating: 48.8983,
    ratingVersion: reference.sourceVersion,
    GP: 1,
    GS: 1,
  };
  assert.equal(gshlPerformanceRating(row, "playerWeekStatLines"), 50);
  assert.ok(gshlPerformanceRating(row, "playerDayStatLines")! > 90);
  const weekly = gshlPerformanceRating(
    { ...row, GS: 3 },
    "playerWeekStatLines",
  );
  assert.equal(weekly, 50);
  assert.notEqual(
    weekly,
    gshlPerformanceRating(
      { ...row, Rating: row.Rating / 3 },
      "playerDayStatLines",
    ),
  );
});

void test("missing or incompatible units are unavailable rather than assigned an invented rating", () => {
  for (const Rating of [
    undefined,
    null,
    "",
    "not-a-number",
    NaN,
    Infinity,
    true,
    {},
  ]) {
    assert.equal(
      gshlPerformanceRating(
        { Rating, GS: 1, ratingVersion: reference.sourceVersion },
        "playerWeekStatLines",
      ),
      null,
    );
  }
  assert.equal(
    gshlPerformanceRating(
      { Rating: 90, GS: 1, ratingVersion: "legacy" },
      "playerWeekStatLines",
    ),
    null,
  );
  assert.equal(
    gshlPerformanceRating(
      { Rating: 0, GS: 0, ratingVersion: reference.sourceVersion },
      "playerWeekStatLines",
    ),
    null,
  );
});

void test("all positions use the NHL schedule share at the GSHL cutoff", () => {
  for (const [year, played, full] of [
    [2020, 1064, 1082],
    [2021, 684, 868],
    [2022, 1051, 1312],
    [2026, 1118, 1312],
    [2027, 1137, 1344],
  ] as const) {
    for (const posGroup of ["F", "D", "G"]) {
      const row = {
        Rating: (183.81563645880168 * played) / full,
        ratingVersion: MARKET_RATING_VERSION,
        ratingAppearances: 72,
        seasonType: "RS",
        posGroup,
      };
      for (const period of [
        "playerTotalStatLines",
        "playerSplitStatLines",
      ] as const) {
        const projected = projectGshlPerformanceRating(row, period, year);
        assert.equal(projected.Rating, 90);
        assert.equal(projected.categoryImpact, row.Rating);
        assert.equal(gshlPerformanceRating(projected, period), 90);
        const playoffs = { ...row, seasonType: "PO" };
        assert.equal(
          gshlPerformanceRating(playoffs, period, year),
          gshlPerformanceRating(playoffs, period),
        );
      }
    }
  }
});

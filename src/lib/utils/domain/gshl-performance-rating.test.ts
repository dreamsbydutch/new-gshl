import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import reference from "./gshl-performance-rating-reference.json";
import teamDays from "./team-day-rating-reference.json";
import {
  compactGshlPerformanceRating,
  gshlPerformanceRating,
  MARKET_RATING_VERSION,
  PLAYER_PERIOD_GRADE_VERSION,
  PLAYOFF_RATING_VERSION,
  teamDayImpactVersion,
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
      period === "playerSplitStatLines" ? 53.98 : 50.85,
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

void test("regular-season splits compare signed impact at equivalent counted starts", () => {
  const period = "playerSplitStatLines";
  for (const [starts, anchor] of [
    [1, 10],
    [2, 12],
    [5, 25],
    [20, 76.8],
    [36, 183.81563645880168],
  ] as const) {
    const row = {
      seasonType: "RS",
      ratingVersion: MARKET_RATING_VERSION,
      ratingAppearances: starts,
      GS: "70",
      Rating: (anchor * 1118) / 1312,
    };
    const projected = projectGshlPerformanceRating(row, period, 2026);
    assert.equal(projected.Rating, 90);
    assert.equal(projected.categoryImpact, row.Rating);
    assert.deepEqual(
      projectGshlPerformanceRating(projected, period),
      projected,
    );
    assert.equal(
      gshlPerformanceRating({ ...row, Rating: -row.Rating }, period, 2026),
      10,
    );
  }
});

void test("playoff runs use their own frozen anchor without a calendar or workload adjustment", () => {
  for (const period of [
    "playerTotalStatLines",
    "playerSplitStatLines",
  ] as const)
    for (const seasonType of ["PO", "LT"])
      for (const posGroup of ["F", "D", "G"]) {
        const row = {
          ratingVersion: PLAYOFF_RATING_VERSION,
          ratingAppearances: 8,
          seasonType,
          posGroup,
        };
        for (const [Rating, grade] of [
          [-29, 10],
          [0, 50],
          [14.5, 75],
          [29, 90],
        ] as const) {
          assert.equal(
            gshlPerformanceRating({ ...row, Rating }, period),
            grade,
          );
          assert.equal(
            gshlPerformanceRating({ ...row, Rating }, period, 2026),
            grade,
          );
        }
        const projected = projectGshlPerformanceRating(
          { ...row, Rating: 29 },
          period,
        );
        assert.equal(projected.categoryImpact, 29);
        assert.equal(projected.categoryImpactVersion, PLAYOFF_RATING_VERSION);
        assert.deepEqual(
          projectGshlPerformanceRating(projected, period),
          projected,
        );
        assert.equal(
          gshlPerformanceRating(
            { ...row, Rating: 0, ratingAppearances: 0 },
            period,
          ),
          null,
        );
        assert.equal(
          gshlPerformanceRating({ ...row, Rating: 29 }, "playerWeekStatLines"),
          null,
        );
      }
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
    const split = period === "playerSplitStatLines";
    for (const [posGroup, expected] of [
      ["F", split ? 62.3 : 59.87],
      ["D", split ? 61.7 : 59.39],
      ["G", split ? 73.14 : 68.96],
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
        split ? 92.92 : 58.66,
      );
      assert.equal(
        gshlPerformanceRating({ ...row, ratingAppearances: 70 }, period),
        posGroup === "G" ? 68.96 : 58.66,
      );
      for (const starts of split ? [36, 68] : [5, 10, 20, 30, 68])
        assert.equal(
          gshlPerformanceRating(
            { ...row, Rating: -25, ratingAppearances: starts },
            period,
          ),
          41.34,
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
      gshlPerformanceRating({ ...goalie, Rating: 100 }, period),
      split ? 92.47 : 88.06,
    );
    assert.equal(
      gshlPerformanceRating({ ...goalie, ratingAppearances: 18 }, period),
      split ? 74.51 : 58.66,
    );
    assert.equal(
      gshlPerformanceRating({ ...goalie, ratingAppearances: 60 }, period),
      68.96,
    );
    // At a fixed anchor, extra starts never reduce goalie credit.
    for (const Rating of [1, 25, 80, 150]) {
      let previous = 0;
      for (let starts = split ? 36 : 1; starts <= 82; starts++) {
        const grade = gshlPerformanceRating(
          { ...goalie, Rating, ratingAppearances: starts },
          period,
        )!;
        assert.ok(grade >= previous, `${Rating} impact at ${starts} starts`);
        previous = grade;
      }
    }
  }
});

void test("the v1 team-day scale stays fixed across past, current and future seasons", () => {
  assert.equal(teamDays.version, "gshl-team-day-percentile-v1");
  assert.equal(
    createHash("sha256").update(JSON.stringify(teamDays.knots)).digest("hex"),
    "a2e4097c78665d041852094e7e20cf8645abab74c68b9f02bb1694db5f59c2b6",
  );
  for (const year of [2015, 2027, 2035]) {
    const grade = (Rating: number) =>
      gshlPerformanceRating(
        { Rating, ratingVersion: MARKET_RATING_VERSION, GS: 3 },
        "teamDayStatLines",
        year,
      );
    assert.equal(grade(6.71027), 75);
    assert.ok(grade(40)! > 100);
    assert.equal(grade(6.71027), 75);
  }
});

void test("strong goalie team days use the frozen league format and preserve raw impact", () => {
  for (const [year, Rating, grade] of [
    [2015, 0.17351, 50],
    [2016, 7, 82.53],
    [2016, 8.0482, 86.34],
    [2016, 26.50514, 104.24],
    [2019, 28.5547, 104.31],
    [2024, 2.719, 50],
    [2027, 2.271225, 50],
  ] as const) {
    const row = { Rating, ratingVersion: teamDayImpactVersion(year), GS: 10 };
    const result = projectGshlPerformanceRating(row, "teamDayStatLines");
    assert.equal(result.Rating, grade);
    assert.equal(result.categoryImpact, Rating);
    assert.deepEqual(
      projectGshlPerformanceRating(result, "teamDayStatLines"),
      result,
    );
    assert.equal(gshlPerformanceRating(row, "teamWeekStatLines"), null);
    assert.equal(
      gshlPerformanceRating({ ...row, GS: 0 }, "teamDayStatLines"),
      null,
    );
  }
  assert.equal(
    gshlPerformanceRating(
      {
        Rating: 26.50514,
        GS: 10,
        ratingVersion: "gshl-category-impact-v3-team-day-v2-2016",
      },
      "teamDayStatLines",
    ),
    106.46,
  );
  assert.equal(teamDayImpactVersion(2035), teamDayImpactVersion(2027));
  const previous = {
    ratingVersion: "gshl-category-impact-v3-team-day-v1-2017",
    Rating: 28.5547,
    GS: 10,
  };
  assert.equal(gshlPerformanceRating(previous, "teamDayStatLines"), 104.14);
  assert.equal(
    gshlPerformanceRating(
      {
        ...previous,
        ratingVersion: teamDayImpactVersion(2019),
        Rating: 30.99892,
      },
      "teamDayStatLines",
    ),
    105.95,
  );
});

void test("team days grade counted category impact against frozen historical percentiles", () => {
  const period = "teamDayStatLines";
  const row = { ratingVersion: MARKET_RATING_VERSION, GS: 1, Rating: 6.71027 };
  assert.equal(teamDays.knots.length, 100);
  for (const [p, Rating] of teamDays.knots.entries()) {
    assert.equal(gshlPerformanceRating({ ...row, Rating }, period), p);
  }
  assert.equal(gshlPerformanceRating(row, period), 75);
  assert.equal(gshlPerformanceRating({ ...row, GS: 12 }, period), 75);
  assert.equal(gshlPerformanceRating({ ...row, GS: 0 }, period), null);
  assert.equal(gshlPerformanceRating({ ...row, Rating: -30 }, period), 0);
  assert.equal(gshlPerformanceRating({ ...row, Rating: 2.16407 }, period), 50);
  assert.equal(gshlPerformanceRating({ ...row, Rating: 0 }, period), 33.69);
  const high = projectGshlPerformanceRating(
    { ...row, Rating: 32.88944 },
    period,
  );
  assert.equal(high.Rating, 107.21);
  assert.equal(high.ratingVersion, teamDays.version);
  assert.equal(high.categoryImpact, 32.88944);
  assert.deepEqual(projectGshlPerformanceRating(high, period), high);
  assert.deepEqual(
    projectGshlPerformanceRating(
      { ...high, Rating: 96.39, ratingVersion: reference.version },
      period,
    ),
    high,
  );
  assert.equal(gshlPerformanceRating(high, "teamWeekStatLines"), null);
  assert.equal(
    gshlPerformanceRating({ ...row, Rating: 48 }, "teamWeekStatLines"),
    90,
  );
  assert.equal(
    gshlPerformanceRating({ ...row, Rating: 650 }, "teamSeasonStatLines"),
    90,
  );
});

void test("legacy GSHL player/team periods share bounded, monotone, versioned historical scales", () => {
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
    const stored = Object.freeze({
      ...row,
      Rating: 156.688,
      averageRating: 12,
    });
    const projected = projectGshlPerformanceRating(stored, name);
    assert.ok(projected.Rating! >= 0 && projected.Rating! <= 100);
    assert.equal(projected.categoryImpact, 156.688);
    assert.equal("averageRating" in projected, false);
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
        // Goalies earn slot credit past 18 starts. Isolate the calendar here.
        ratingAppearances: posGroup === "G" ? 18 : 72,
        seasonType: "RS",
        posGroup,
      };
      for (const period of [
        "playerTotalStatLines",
        "playerSplitStatLines",
      ] as const) {
        const projected = projectGshlPerformanceRating(row, period, year);
        const expected =
          period === "playerSplitStatLines" && posGroup === "G" ? 99.88 : 90;
        assert.equal(projected.Rating, expected);
        assert.equal(projected.categoryImpact, row.Rating);
        assert.equal(gshlPerformanceRating(projected, period), expected);
        const playoffs = { ...row, seasonType: "PO" };
        assert.equal(
          gshlPerformanceRating(playoffs, period, year),
          gshlPerformanceRating(playoffs, period),
        );
      }
    }
  }
});

void test("team grades preserve the signed source, exceptional scores and explicit exclusions", () => {
  const row = {
    Rating: -3,
    ratingVersion: MARKET_RATING_VERSION,
    GS: 18,
    performanceRating: 107.5,
    performanceImpact: -3,
  };
  const projected = projectGshlPerformanceRating(row, "teamWeekStatLines");
  assert.equal(projected.categoryImpact, -3);
  assert.equal(gshlPerformanceRating(projected, "teamWeekStatLines"), 107.5);
  assert.equal(
    gshlPerformanceRating(
      { ...row, performanceRating: null },
      "teamSeasonStatLines",
    ),
    null,
  );
  assert.notEqual(gshlPerformanceRating(row, "playerWeekStatLines"), 107.5);
});

void test("a stored season schedule outranks the frozen table and bad ones warn", (t) => {
  const warn = t.mock.method(console, "warn", () => undefined);
  const row = {
    Rating: 100,
    ratingVersion: MARKET_RATING_VERSION,
    ratingAppearances: 72,
    seasonType: "RS",
    posGroup: "F",
  };
  const grade = (season?: Parameters<typeof gshlPerformanceRating>[2]) =>
    gshlPerformanceRating(row, "playerTotalStatLines", season);
  const nhlSchedule = { cutoffGames: 1137, totalGames: 1344, clubs: 32 };
  // The document stores the year as a string.
  assert.equal(grade({ year: "2028", nhlSchedule }), grade(2027));
  assert.notEqual(
    grade({ year: "2026", nhlSchedule: { ...nhlSchedule, cutoffGames: 900 } }),
    grade(2026),
  );
  assert.equal(grade({ year: "2026" }), grade(2026));
  assert.equal(warn.mock.callCount(), 0);

  assert.equal(grade({ year: "2041" }), grade());
  assert.equal(grade({ year: "2041" }), grade());
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /2041/);
  for (const bad of [
    { ...nhlSchedule, cutoffGames: 1345 },
    { ...nhlSchedule, cutoffGames: 0 },
    { ...nhlSchedule, clubs: undefined },
  ])
    assert.equal(grade({ year: "2026", nhlSchedule: bad }), grade(2026));
  assert.equal(warn.mock.callCount(), 2);
});

void test("position grades replace the shared scale only for played player periods", () => {
  const row = {
    ratingVersion: MARKET_RATING_VERSION,
    Rating: 12,
    ratingAppearances: 6,
    seasonType: "PO",
    performanceRating: 83.21,
    performanceRatingVersion: PLAYER_PERIOD_GRADE_VERSION,
  };
  for (const period of [
    "playerWeekStatLines",
    "playerSplitStatLines",
    "playerTotalStatLines",
    "playerCareerSplitStatLines",
    "playerCareerTotalStatLines",
  ] as const) {
    assert.equal(gshlPerformanceRating(row, period, 2026), 83.21);
    const projected = projectGshlPerformanceRating(row, period);
    assert.equal(projected.categoryImpact, 12);
    assert.deepEqual(
      projectGshlPerformanceRating(projected, period),
      projected,
    );
    for (const invalid of [
      { ratingAppearances: 0 },
      { performanceRating: null },
      { performanceRating: 101 },
    ])
      assert.equal(gshlPerformanceRating({ ...row, ...invalid }, period), null);
  }
  for (const period of ["playerDayStatLines", "teamWeekStatLines"] as const)
    assert.notEqual(gshlPerformanceRating(row, period), 83.21);
});

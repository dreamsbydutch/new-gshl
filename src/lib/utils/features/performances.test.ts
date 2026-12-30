import assert from "node:assert/strict";
import test from "node:test";
import type {
  PerformanceFilters,
  PerformanceRow,
} from "../../types/performances";
import {
  gshlPerformanceRating,
  MARKET_RATING_VERSION,
} from "../domain/gshl-performance-rating";
import {
  PERFORMANCE_KINDS,
  performanceDirection,
  performanceDisplayStats,
  performanceColumns,
  performanceNumber,
  performanceStats,
  qualifiesForPerformance,
  topPerformances,
} from "./performances";

const filters: PerformanceFilters = {
  kind: "playerDay",
  seasonIds: ["season"],
  stat: "Rating",
  direction: "desc",
  position: "all",
  seasonType: "",
  startDate: "",
  endDate: "",
};
const row = (id: string, value: number | null): PerformanceRow => ({
  id,
  season: "Season",
  stats: { Rating: value },
  playerId: null,
  teamIds: [],
  weekId: null,
  period: "",
  position: "",
  name: "",
  team: "",
});

void test("GSHL periods display bounded ratings rather than per-appearance averages; NHL metrics stay unchanged", () => {
  const source = {
    Rating: 100,
    averageRating: 25,
    ratingVersion: "gshl-category-impact-v3",
    seasonRating: 80,
    GP: 2,
    GS: 2,
  };
  const before = structuredClone(source);
  for (const { value: kind } of PERFORMANCE_KINDS) {
    const stats = performanceDisplayStats(kind, source);
    assert.equal(stats.averageRating, undefined);
    if (performanceStats(kind).includes("Rating"))
      assert.ok(stats.Rating! >= 0 && stats.Rating! <= 100);
    if (kind === "playerCareer" || kind === "teamCareer")
      assert.equal(stats.Rating, undefined);
    assert.ok(!performanceStats(kind).includes("averageRating"));
  }
  assert.equal(
    performanceDisplayStats("playerWeek", {
      ...source,
      ratingVersion: "legacy",
    }).averageRating,
    undefined,
  );
  assert.equal(
    performanceDisplayStats("teamWeek", { ...source, averageRating: null })
      .averageRating,
    undefined,
  );
  assert.equal(
    performanceDisplayStats("teamDay", { ...source, averageRating: 0 })
      .averageRating,
    undefined,
  );
  assert.equal(performanceDisplayStats("playerNhl", source).seasonRating, 80);
  assert.deepEqual(
    topPerformances(
      [
        { ...row("total", 100), stats: { Rating: 100, averageRating: 1 } },
        { ...row("average", 50), stats: { Rating: 50, averageRating: 999 } },
      ],
      "Rating",
      "desc",
    ).map((r) => r.id),
    ["total", "average"],
  );
  assert.deepEqual(source, before);
});

void test("minimum games excludes undersized season and weekly performances", () => {
  assert.equal(
    qualifiesForPerformance(
      { GP: 9, P: 40, posGroup: "F" },
      { ...filters, kind: "playerTotal", stat: "P", minimumGames: 10 },
    ),
    false,
  );
  assert.equal(
    qualifiesForPerformance(
      { GP: 10, P: 40, posGroup: "F" },
      { ...filters, kind: "playerTotal", stat: "P", minimumGames: 10 },
    ),
    true,
  );
});

void test("team columns prioritize activity stats and keep the ranking stat visible in every group", () => {
  const all = performanceColumns("teamSeason", "all", "Rating");
  assert.deepEqual(all.slice(0, 4), ["Rating", "ADD", "MS", "BS"]);
  assert.deepEqual([...all].sort(), [...performanceStats("teamSeason")].sort());
  const activity = performanceColumns("teamSeason", "activity", "G");
  assert.deepEqual(activity.slice(0, 4), ["G", "ADD", "MS", "BS"]);
  assert.ok(activity.includes("playersUsed"));
  assert.ok(!activity.includes("GAA"));
  assert.ok(
    !performanceColumns("playerNhl", "activity", "seasonRating").includes(
      "ADD",
    ),
  );
});

void test("every requested table exposes its stored rating and stats", () => {
  assert.equal(PERFORMANCE_KINDS.length, 10);
  for (const kind of PERFORMANCE_KINDS) {
    assert.ok(
      performanceStats(kind.value).includes(
        kind.value.endsWith("Career")
          ? "P"
          : kind.value === "playerNhl"
            ? "seasonRating"
            : "Rating",
      ),
    );
    assert.equal(
      performanceStats(kind.value).includes("GAA"),
      kind.value !== "teamCareer",
    );
  }
  assert.ok(performanceStats("teamSeason").includes("teamW"));
  assert.ok(performanceStats("teamWeek").includes("powerRating"));
});

void test("numeric legacy values preserve zero and negatives without treating blanks as zero", () => {
  for (const value of [null, undefined, "", " ", "-", "NaN", Infinity])
    assert.equal(performanceNumber(value), null);
  assert.equal(performanceNumber("0"), 0);
  assert.equal(performanceNumber("-2.5"), -2.5);
  assert.equal(performanceNumber("21:30"), 21.5);
});

void test("top 100 includes leaders from later batches and leaves input immutable", () => {
  const early = Array.from({ length: 500 }, (_, index) =>
    row(`a${index}`, index),
  );
  const later = Array.from({ length: 500 }, (_, index) =>
    row(`b${index}`, index + 500),
  );
  const before = structuredClone(early);
  const merged = topPerformances(
    [
      ...topPerformances(early, "Rating", "desc"),
      ...topPerformances(later, "Rating", "desc"),
    ],
    "Rating",
    "desc",
  );
  assert.deepEqual(
    merged,
    topPerformances([...early, ...later], "Rating", "desc"),
  );
  assert.equal(merged.length, 100);
  assert.equal(merged[0]?.stats.Rating, 999);
  assert.equal(merged[99]?.stats.Rating, 900);
  assert.deepEqual(early, before);
});

void test("ascending sorting excludes missing values and gives ties deterministic order", () => {
  assert.deepEqual(
    topPerformances(
      [row("z", 0), row("a", 0), row("missing", null), row("negative", -1)],
      "Rating",
      "asc",
    ).map((item) => item.id),
    ["negative", "a", "z"],
  );
  assert.equal(performanceDirection("GAA"), "asc");
  assert.equal(performanceDirection("SVP"), "desc");
});

void test("position, season type, and games-played qualification precede ranking", () => {
  const skater = {
    posGroup: "F",
    GP: 1,
    Rating: "4",
    GAA: 0,
    seasonType: "RS",
  };
  assert.ok(qualifiesForPerformance(skater, filters));
  assert.equal(
    qualifiesForPerformance(skater, { ...filters, stat: "GAA" }),
    false,
  );
  assert.equal(
    qualifiesForPerformance(skater, { ...filters, position: "goalie" }),
    false,
  );
  assert.equal(
    qualifiesForPerformance(skater, { ...filters, seasonType: "PO" }),
    false,
  );
  assert.equal(qualifiesForPerformance({ ...skater, GP: 0 }, filters), false);
  assert.ok(
    qualifiesForPerformance(
      { ...skater, GP: 0, IR: 1 },
      { ...filters, stat: "IR" },
    ),
  );
  assert.equal(
    qualifiesForPerformance({ ...skater, Rating: "" }, filters),
    false,
  );
  assert.ok(
    qualifiesForPerformance(
      { ...skater, posGroup: "G" },
      { ...filters, stat: "GAA" },
    ),
  );
});

void test("NHL seasonRating leaderboards exclude small samples and zero-exposure goalies", () => {
  const nhlFilters: Omit<PerformanceFilters, "seasonIds"> = {
    ...filters,
    kind: "playerNhl",
    stat: "seasonRating",
  };
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "F", GP: 1, seasonRating: 49.35 },
      nhlFilters,
      2026,
    ),
    false,
  );
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "F", GP: 29, seasonRating: 55 },
      nhlFilters,
      2026,
    ),
    false,
  );
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "F", GP: 30, seasonRating: 45 },
      nhlFilters,
      2026,
    ),
    true,
  );
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "F", GP: 20, seasonRating: 45 },
      nhlFilters,
      2021,
    ),
    true,
  );
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "G", GP: 14, TOI: 800, SA: 400, seasonRating: 55 },
      nhlFilters,
      2026,
    ),
    false,
  );
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "G", GP: 15, TOI: 800, SA: 400, seasonRating: 55 },
      nhlFilters,
      2026,
    ),
    true,
  );
  assert.equal(
    qualifiesForPerformance(
      { posGroup: "G", GP: 20, TOI: 0, SA: 0, seasonRating: 50 },
      nhlFilters,
      2026,
    ),
    false,
  );
});

void test("published grades govern team qualification and weekly ties", () => {
  const week = { GP: 2, teamGrade: 88, teamWeeklyImpact: 0.6 };
  assert.equal(
    qualifiesForPerformance(week, { ...filters, kind: "teamWeek" }),
    true,
  );
  assert.equal(
    qualifiesForPerformance(
      { ...week, Rating: 10, teamGrade: null },
      { ...filters, kind: "teamSeason" },
    ),
    false,
  );
  const stats = performanceDisplayStats("teamWeek", { ...week, Rating: 10 });
  assert.equal(stats.Rating, 88);
  assert.equal(stats.performanceRating, 88);
  assert.equal(stats.performanceImpact, 0.6);
  assert.ok(
    qualifiesForPerformance(week, {
      ...filters,
      kind: "teamWeek",
      stat: "performanceImpact",
    }),
  );
  assert.deepEqual(performanceColumns("teamWeek", "ratings", "Rating"), [
    "Rating",
    "powerRating",
    "formRating",
    "talentRating",
    "powerRk",
  ]);
  const current = { ...week, performanceRating: 102, performanceImpact: 0 };
  const display = performanceDisplayStats("teamWeek", current);
  assert.equal(display.Rating, 102);
  assert.equal(display.performanceImpact, 0);
  const legacy = { ...week, powerStatEwma: 0.5, powerTalent: 65 };
  assert.equal(performanceDisplayStats("teamWeek", legacy).formRating, 70);
  assert.equal(performanceDisplayStats("teamWeek", legacy).talentRating, 40);
  for (const stat of ["formRating", "talentRating"]) {
    assert.ok(
      qualifiesForPerformance(legacy, { ...filters, kind: "teamWeek", stat }),
    );
    assert.equal(
      performanceDisplayStats("teamWeek", { ...legacy, [stat]: 0 })[stat],
      0,
    );
    assert.equal(
      performanceDisplayStats("teamWeek", { ...legacy, [stat]: null })[stat],
      null,
    );
  }
  const empty = performanceDisplayStats("teamWeek", {
    ...current,
    performanceRating: null,
    performanceImpact: null,
  });
  assert.equal(empty.Rating, null);
  assert.equal(empty.performanceImpact, null);
  assert.equal(
    performanceDisplayStats("teamSeason", { Rating: 10, teamGrade: 88 })
      .performanceImpact,
    null,
  );
});
void test("player season grades use the supplied schedule year", () => {
  const line = {
    seasonType: "RS",
    posGroup: "F",
    Rating: 80,
    ratingAppearances: 60,
    ratingVersion: "gshl-category-impact-v3-market-v1",
  };
  for (const kind of ["playerSplit", "playerTotal"] as const)
    assert.notEqual(
      performanceDisplayStats(kind, line, 2020).Rating,
      performanceDisplayStats(kind, line, 2022).Rating,
    );
});

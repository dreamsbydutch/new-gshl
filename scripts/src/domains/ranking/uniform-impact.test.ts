import assert from "node:assert/strict";
import test from "node:test";
import type { DatabaseRecord } from "../../integrations/data/records";
import { projectGshlPerformanceRating } from "../../../../src/lib/utils/domain/gshl-performance-rating";
import { loadPeriodImpact } from "./period-impact";
import { HISTORICAL_DAY_IMPACT_POLICY } from "./player-day-impact";
import { rankUniformImpactSets } from "../../integrations/ranking/uniform-impact";
import {
  careerImpactKey,
  fitSeasonImpactReference,
  impactFields,
  scoreSeasonImpact,
} from "./uniform-impact";

const day = (
  id: string,
  weekId: string,
  date: string,
  team: string,
  G: number,
  pos = "C",
): DatabaseRecord => ({
  _id: id,
  seasonId: "s",
  playerId: "p",
  weekId,
  date,
  gshlTeamId: team,
  GP: 1,
  GS: pos === "BN" ? 0 : 1,
  posGroup: "F",
  dailyPos: pos,
  G,
});
const weeks = [
  {
    _id: "w1",
    seasonId: "s",
    startDate: "2025-01-01",
    endDate: "2025-01-07",
    weekType: "RS",
  },
  {
    _id: "w2",
    seasonId: "s",
    startDate: "2025-01-08",
    endDate: "2025-01-14",
    weekType: "RS",
  },
];
const exposure = {
  version: "owner-independent-nhl-calendar-exposure-v1",
  weeks: weeks.map((w) => ({
    weekId: w._id,
    startDate: w.startDate,
    endDate: w.endDate,
    meanGamesPerNhlTeam: 3,
  })),
};

test("weekly player value rates the pooled stat line rather than adding daily ratings", async () => {
  const days = [
    day("a", "w1", "2025-01-01", "t", 20),
    day("b", "w1", "2025-01-02", "t", 20),
  ];
  const scored = await scoreSeasonImpact({
    season: { _id: "s", categories: ["G"] },
    weeks,
    days,
    reference: await reference(),
    exposure,
    tables: {
      playerDayStatLines: days,
      playerWeekStatLines: [
        { _id: "pw", playerId: "p", weekId: "w1", gshlTeamId: "t" },
      ],
    },
  });
  const weekly = scored.scores.get("playerWeekStatLines")!.get("pw")!;
  const dailySum = [
    ...scored.scores.get("playerDayStatLines")!.values(),
  ].reduce((sum, d) => sum + d.Rating, 0);
  assert.equal(weekly.ratingAppearances, 2);
  assert.ok(weekly.Rating > 0);
  assert.ok(Math.abs(weekly.Rating - dailySum) > 1);
});
async function reference() {
  const api = await loadPeriodImpact();
  const appearance = (G: number) => ({
    role: "skater" as const,
    raw: { G },
    availableFields: ["G"],
  });
  return api.fitBlockContexts(
    [
      {
        matchupId: "old",
        startDate: "2024-01-01",
        endDate: "2024-01-07",
        calendarDays: 7,
        nhlGamesPerTeam: 3,
        categories: ["G"],
        home: { raw: { G: 2 }, appearances: [appearance(1), appearance(1)] },
        away: { raw: { G: 1 }, appearances: [appearance(1), appearance(0)] },
      },
    ],
    {
      ...HISTORICAL_DAY_IMPACT_POLICY,
      trainedBefore: "2025-01-01",
      contextModel: "schedule-kernel",
      exposureBandwidth: 0.15,
      referencePolicy: "retrospective-fixed",
    },
  );
}
test("period contributions use starter days rather than aggregate GP; daily bench potential remains rated", async () => {
  const days = [
    day("d1", "w1", "2025-01-01", "t", 1),
    day("d2", "w1", "2025-01-02", "t", 1, "Util"),
    day("bench", "w1", "2025-01-03", "t", 20, "BN"),
    day("d3", "w2", "2025-01-08", "t", 1),
  ];
  const result = await scoreSeasonImpact({
    season: { _id: "s", legacyId: "2", categories: ["G"] },
    weeks,
    days,
    reference: await reference(),
    exposure,
    tables: {
      playerDayStatLines: days,
      playerWeekStatLines: [
        {
          _id: "pw1",
          playerId: "p",
          weekId: "w1",
          gshlTeamId: "t",
          GP: 99,
          G: 999,
        },
        { _id: "pw2", playerId: "p", weekId: "w2", gshlTeamId: "t" },
      ],
      playerTotalStatLines: [{ _id: "pt", playerId: "p", seasonType: "RS" }],
      teamWeekStatLines: [
        { _id: "tw1", weekId: "w1", gshlTeamId: "t" },
        { _id: "tw2", weekId: "w2", gshlTeamId: "t" },
      ],
      teamSeasonStatLines: [{ _id: "ts", gshlTeamId: "t", seasonType: "RS" }],
    },
  });
  const pw1 = result.scores.get("playerWeekStatLines")!.get("pw1")!;
  assert.equal(pw1.ratingAppearances, 2);
  assert.equal(pw1.averageRating, Math.round((pw1.Rating / 2) * 1e5) / 1e5);
  assert.ok(result.scores.get("playerDayStatLines")!.get("bench")!.Rating > 0);
  const ptotal = result.scores.get("playerTotalStatLines")!.get("pt")!;
  assert.equal(ptotal.ratingAppearances, 3);
  assert.ok(
    Math.abs(
      ptotal.Rating -
        pw1.Rating -
        result.scores.get("playerWeekStatLines")!.get("pw2")!.Rating,
    ) < 2e-5,
  );
  const tw = result.scores.get("teamWeekStatLines")!;
  assert.ok(
    Math.abs(
      result.scores.get("teamSeasonStatLines")!.get("ts")!.Rating -
        tw.get("tw1")!.Rating -
        tw.get("tw2")!.Rating,
    ) < 2e-5,
  );
  assert.equal(
    result.careerTotals.get(
      careerImpactKey({ playerId: "p", seasonType: "RS" }, false),
    )!.appearances,
    3,
  );
});
test("within-week transfers are recombined for player totals; row identity works before insertion", async () => {
  const days = [
    day("a", "w1", "2025-01-01", "a", 1),
    day("b", "w1", "2025-01-02", "b", 1),
  ];
  const ref = await reference();
  const row = { playerId: "p", seasonType: "RS" };
  const result = await scoreSeasonImpact({
    season: { _id: "s", categories: ["G"] },
    weeks,
    days,
    reference: ref,
    exposure,
    tables: {
      playerTotalStatLines: [row],
      playerSplitStatLines: [
        { playerId: "p", gshlTeamId: "a", seasonType: "RS" },
        { playerId: "p", gshlTeamId: "b", seasonType: "RS" },
      ],
    },
  });
  assert.equal(result.scores.get("playerTotalStatLines")!.size, 1);
  assert.equal(result.scores.get("playerSplitStatLines")!.size, 2);
  const total = [...result.scores.get("playerTotalStatLines")!.values()][0]!;
  const api = await loadPeriodImpact();
  const expected = api.scoreBlock(
    {
      role: "skater",
      raw: { G: 2 },
      availableFields: ["G"],
      skaterAppearances: 2,
      goalieAppearances: 0,
    },
    ref,
    {
      categories: ["G"],
      weekDays: 7,
      nhlGamesPerTeam: 3,
      goalieMinimum: 2,
      blockKind: "replacement",
    },
  );
  assert.deepEqual(total, impactFields(100 * expected.value!, 2));
});
test("category masking preserves exact values and unique-category fallback stays isolated", async () => {
  const appearance = {
    role: "skater",
    raw: { G: 1, A: 2 },
    availableFields: ["G", "A"],
  };
  const side = { raw: { G: 2, A: 4 }, appearances: [appearance, appearance] };
  const source = {
    matchupId: "outside",
    weekId: "w1",
    seasonId: "outside",
    startDate: "2025-01-01",
    endDate: "2025-01-07",
    calendarDays: 7,
    categories: ["G", "A"],
    home: side,
    away: side,
  };
  const target = {
    ...source,
    matchupId: "target",
    weekId: "w2",
    seasonId: "target",
    startDate: "2025-01-08",
    endDate: "2025-01-14",
    categories: ["G", "SO"],
  };
  const inputs = { corpus: { matchups: [source, target] }, exposure };
  const all = await fitSeasonImpactReference(inputs, "target");
  const masked = await fitSeasonImpactReference(inputs, "target", ["G"]);
  const api = await loadPeriodImpact();
  for (const n of [1, 2, 3]) {
    const b = {
      role: "skater" as const,
      raw: { G: 3 },
      availableFields: ["G"],
      skaterAppearances: n,
      goalieAppearances: 0,
    };
    const o = {
      categories: ["G"],
      weekDays: 7,
      nhlGamesPerNhlTeam: 3,
      nhlGamesPerTeam: 3,
      goalieMinimum: 2,
      blockKind: "replacement" as const,
    };
    assert.deepEqual(
      api.scoreBlock(b, masked, o).categoryContributions,
      api.scoreBlock(b, all, o).categoryContributions,
    );
  }
  const categories = all.sides.map(
    (side) => (side as { categories: string[] }).categories,
  );
  assert.equal(categories.filter((c) => c.includes("G")).length, 2);
  assert.equal(categories.filter((c) => c.includes("SO")).length, 2);
});

test("missing production reference cannot fall back to a legacy score for a new row", async () => {
  const previous = process.env.GSHL_IMPACT_REFERENCE_CONFIG;
  process.env.GSHL_IMPACT_REFERENCE_CONFIG =
    ".local-data/nonexistent-uniform-impact-test-config.json";
  try {
    await assert.rejects(
      rankUniformImpactSets({
        playerDayStatLines: [{ seasonId: "new", Rating: 9 }],
      }),
      /refusing legacy GSHL rating/,
    );
  } finally {
    if (previous === undefined) delete process.env.GSHL_IMPACT_REFERENCE_CONFIG;
    else process.env.GSHL_IMPACT_REFERENCE_CONFIG = previous;
  }
});

test("empty rows have explicit finite zero total and average; invalid metadata is rejected", () => {
  assert.deepEqual(impactFields(0, 0), {
    Rating: 0,
    averageRating: 0,
    ratingVersion: "gshl-category-impact-v3",
    ratingAppearances: 0,
  });
  assert.throws(() => impactFields(Infinity, 1));
  assert.throws(() => impactFields(1, -1));
});

test("team blocks keep skater time and goalie offense out of team goalie/skater totals", async () => {
  const api = await loadPeriodImpact();
  const skater = {
    role: "skater" as const,
    raw: { G: 1, TOI: 900 },
    availableFields: ["G", "TOI"],
  };
  const goalie = {
    role: "goalie" as const,
    raw: { GA: 2, SV: 28, SA: 30, W: 1, SO: 0, TOI: 60 },
    availableFields: ["GA", "SV", "SA", "W", "SO", "TOI"],
  };
  const side = { raw: { G: 1, ...goalie.raw }, appearances: [skater, goalie] };
  const ref = api.fitBlockContexts(
    [
      {
        matchupId: "old",
        startDate: "2024-01-01",
        endDate: "2024-01-07",
        calendarDays: 7,
        nhlGamesPerTeam: 3,
        categories: ["G", "GAA"],
        home: side,
        away: side,
      },
    ],
    {
      ...HISTORICAL_DAY_IMPACT_POLICY,
      trainedBefore: "2025-01-01",
      contextModel: "schedule-kernel",
      exposureBandwidth: 0.15,
      referencePolicy: "retrospective-fixed",
    },
  );
  const skaterDay = { ...day("s", "w1", "2025-01-01", "t", 1), TOI: 900 };
  const goalieDay = {
    ...day("g", "w1", "2025-01-01", "t", 100, "G"),
    playerId: "goalie",
    posGroup: "G",
    ...goalie.raw,
  };
  const calculate = (days: DatabaseRecord[]) =>
    scoreSeasonImpact({
      season: { _id: "s", legacyId: "1", categories: ["G", "GAA"] },
      weeks,
      days,
      reference: ref,
      exposure,
      tables: {
        teamWeekStatLines: [{ _id: "tw", weekId: "w1", gshlTeamId: "t" }],
      },
    });
  const dirty = await calculate([skaterDay, goalieDay]);
  const clean = await calculate([
    { ...skaterDay, TOI: null },
    { ...goalieDay, G: null },
  ]);
  assert.deepEqual(
    dirty.scores.get("teamWeekStatLines")!.get("tw"),
    clean.scores.get("teamWeekStatLines")!.get("tw"),
  );
});

test("team day, week and season impact are independent of the actual opponent", async () => {
  const calculate = async (opponent: string, goals: number) => {
    const date = "2025-01-01";
    const team = { gshlTeamId: "t", weekId: "w1", date, GS: 2 };
    const { scores } = await scoreSeasonImpact({
      marketYear: 2026,
      season: {
        _id: "s",
        categories: [
          "G",
          "A",
          "P",
          "PPP",
          "SOG",
          "HIT",
          "BLK",
          "W",
          "GAA",
          "SVP",
        ],
      },
      weeks,
      days: [
        { ...day("s", "w1", date, "t", 2), A: 3, PPP: 2, SOG: 6 },
        {
          ...day("g", "w1", date, "t", 0, "G"),
          playerId: "goalie",
          posGroup: "G",
          W: 1,
          GA: 1,
          SV: 29,
          SA: 30,
          TOI: 60,
        },
        {
          ...day("other", "w1", date, opponent, goals),
          playerId: "opposing-skater",
          SOG: goals + 1,
        },
      ],
      tables: {
        teamDayStatLines: [{ ...team, _id: "td" }],
        teamWeekStatLines: [{ ...team, _id: "tw" }],
        teamSeasonStatLines: [
          { _id: "ts", gshlTeamId: "t", seasonType: "RS", GS: 2 },
        ],
      },
    });
    return [
      scores.get("teamDayStatLines")!.get("td")!,
      scores.get("teamWeekStatLines")!.get("tw")!,
      scores.get("teamSeasonStatLines")!.get("ts")!,
    ];
  };
  const ahead = await calculate("opponent-a", 0);
  assert.ok(
    ahead.every((row) => row.ratingAppearances === 2 && row.Rating !== 0),
  );
  assert.deepEqual(await calculate("opponent-a", 4), ahead);
  assert.deepEqual(await calculate("opponent-b", 3), ahead);
});

test("one goalie gets distinct team-day and player-day scores in the same run", async () => {
  const goalie = {
    ...day("g", "w1", "2025-01-01", "t", 0, "G"),
    posGroup: "G",
    W: 1,
    GA: 0,
    TOI: 60,
    SV: 29,
    SA: 29,
  };
  const { scores } = await scoreSeasonImpact({
    marketYear: 2026,
    season: {
      _id: "s",
      categories: [
        "G",
        "A",
        "P",
        "PPP",
        "SOG",
        "HIT",
        "BLK",
        "W",
        "GAA",
        "SVP",
      ],
    },
    weeks,
    days: [goalie],
    tables: {
      playerDayStatLines: [goalie],
      teamDayStatLines: [{ ...goalie, _id: "team" }],
      teamWeekStatLines: [{ _id: "week", weekId: "w1", gshlTeamId: "t" }],
    },
  });
  const team = scores.get("teamDayStatLines")!.get("team")!;
  assert.ok(Math.abs(team.Rating - 6.638308081946999) < 1e-10);
  assert.equal(team.averageRating, 6.63831);
  assert.equal(team.ratingVersion, "gshl-category-impact-v3-team-day-v3-2025");
  assert.equal(scores.get("playerDayStatLines")!.get("g")!.Rating, 10.57371);
  assert.equal(scores.get("teamWeekStatLines")!.get("week")!.Rating, -15.82941);
  const projected = projectGshlPerformanceRating(team, "teamDayStatLines");
  assert.equal(projected.categoryImpact, team.Rating);
  assert.deepEqual(
    projectGshlPerformanceRating(projected, "teamDayStatLines"),
    projected,
  );
});

test("market periods use only recorded starters and restore historical points", async () => {
  const days = [
    day("a", "w1", "2025-01-01", "t", 1),
    day("b", "w2", "2025-01-08", "t", 2),
    day("bench", "w1", "2025-01-02", "t", 5, "BN"),
  ];
  const options = {
    season: { _id: "s", categories: ["G", "A"] },
    weeks,
    days,
    marketYear: 2026,
    tables: {
      playerDayStatLines: days,
      playerWeekStatLines: [
        { _id: "w", weekId: "w1", playerId: "p", gshlTeamId: "t" },
      ],
      playerTotalStatLines: [
        { _id: "s", playerId: "p", seasonType: "RS", GS: 1 },
      ],
    },
  };
  const { scores } = await scoreSeasonImpact(options);
  const daily = scores.get("playerDayStatLines")!.get("a")!;
  assert.equal(daily.ratingVersion, "gshl-category-impact-v3-market-v1");
  assert.equal(
    daily.Rating,
    scores.get("playerWeekStatLines")!.get("w")!.Rating,
  );
  assert.equal(
    scores.get("playerTotalStatLines")!.get("s")!.ratingAppearances,
    1,
  );
  assert.ok(
    scores.get("playerDayStatLines")!.get("bench")!.Rating > daily.Rating,
  );
  const other = await scoreSeasonImpact({ ...options, days: days.slice(0, 1) });
  assert.deepEqual(
    other.scores.get("playerTotalStatLines"),
    scores.get("playerTotalStatLines"),
  );
});

test("playoff runs sum weekly blocks and leave regular seasons on the 26-week schedule", async () => {
  const run = async (weekType: string, GS: number) => {
    const days = [
      { ...day("a", "w1", "2025-01-01", "t", 2), SOG: 6 },
      { ...day("b", "w1", "2025-01-02", "t", 1), SOG: 5 },
      { ...day("c", "w2", "2025-01-08", "t", 3), SOG: 9 },
      { ...day("bench", "w2", "2025-01-09", "t", 5, "BN"), SOG: 9 },
    ];
    const row = { playerId: "p", gshlTeamId: "t", seasonType: weekType, GS };
    const { scores, careerTotals } = await scoreSeasonImpact({
      season: { _id: "s", categories: ["G", "SOG"] },
      weeks: weeks.map((w) => ({ ...w, weekType })),
      days,
      marketYear: 2026,
      tables: {
        playerWeekStatLines: [
          { ...row, _id: "w1", weekId: "w1" },
          { ...row, _id: "w2", weekId: "w2" },
        ],
        playerSplitStatLines: [{ ...row, _id: "split" }],
        playerTotalStatLines: [{ ...row, _id: "total" }],
      },
    });
    assert.equal(careerTotals.size, 1);
    const week = (id: string) => scores.get("playerWeekStatLines")!.get(id)!;
    return {
      weekly: [week("w1").Rating, week("w2").Rating],
      split: scores.get("playerSplitStatLines")!.get("split")!,
      total: scores.get("playerTotalStatLines")!.get("total")!,
    };
  };
  for (const type of ["PO", "LT"]) {
    const { weekly, split, total } = await run(type, 3);
    assert.ok(Math.abs(total.Rating - weekly[0]! - weekly[1]!) < 2e-5);
    assert.equal(total.ratingAppearances, 3);
    assert.equal(
      total.ratingVersion,
      "gshl-category-impact-v3-market-playoff-v1",
    );
    assert.deepEqual(split, total);
    // A season row recorded through the first week excludes the second.
    assert.equal((await run(type, 2)).total.Rating, weekly[0]);
  }
  const season = await run("RS", 3);
  assert.equal(season.total.ratingVersion, "gshl-category-impact-v3-market-v1");
  assert.ok(
    Math.abs(season.total.Rating - season.weekly[0]! - season.weekly[1]!) > 0.1,
  );
});

test("market days, weeks, splits and totals agree on aliases and counted workload", async () => {
  const days = [
    { ...day("a", "w1", "2025-01-01", "t", 0, " lw "), SOG: 8 },
    { ...day("b", "w1", "2025-01-02", "t", 0, "BN"), SOG: 12 },
    { ...day("c", "w2", "2025-01-08", "u", 0, "D"), posGroup: "D", SOG: 4 },
  ];
  const player = { playerId: "p", seasonType: "RS" };
  const team = { ...player, gshlTeamId: "t", GS: 1 };
  const run = (categories: string[]) =>
    scoreSeasonImpact({
      season: { _id: "s", categories },
      weeks,
      days,
      marketYear: 2026,
      tables: {
        playerDayStatLines: days,
        playerWeekStatLines: [{ ...team, _id: "w", weekId: "w1" }],
        playerSplitStatLines: [{ ...team, _id: "split" }],
        playerTotalStatLines: [{ ...player, _id: "total", GS: 2 }],
      },
    });
  const result = await run([" shots "]);
  assert.deepEqual(result, await run(["SOG"]));
  const { scores } = result;
  const daily = scores.get("playerDayStatLines")!.get("a")!;
  assert.ok(daily.Rating > 0);
  assert.deepEqual(scores.get("playerWeekStatLines")!.get("w"), daily);
  assert.equal(
    scores.get("playerSplitStatLines")!.get("split")!.ratingAppearances,
    1,
  );
  assert.equal(
    scores.get("playerTotalStatLines")!.get("total")!.ratingAppearances,
    2,
  );
});

test("populated days with missing or malformed GP cannot silently disappear", async () => {
  for (const GP of [null, "invalid", true]) {
    const days = [{ ...day("a", "w1", "2025-01-01", "t", 1, "BN"), GP }];
    await assert.rejects(
      scoreSeasonImpact({
        season: { _id: "s", categories: ["G"] },
        weeks,
        days,
        marketYear: 2026,
        tables: { playerDayStatLines: days },
      }),
      /Daily GP/,
    );
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  adjustForSpotStarts,
  contexts,
  efficiencyBlend,
  goalieImpact,
  rating,
  replacementMarket,
  skaterImpact,
  type Side,
} from "../../runtime/nhl-fantasy-impact";
import { preview, spearman, type PreviewInput } from "./nhl-fantasy-impact";

const side: Side = {
  G: 10,
  A: 20,
  P: 30,
  PPP: 5,
  SOG: 90,
  HIT: 45,
  BLK: 30,
  qualified: true,
  W: 2,
  TOI: 240,
  GA: 12,
  SV: 108,
  SA: 120,
};
const game = { id: "one", year: 2022, home: side, away: side, margin: 0 };
const sample = contexts([game]);
test("replacement depth and one-game obtainability independently change supply", () => {
  const rare = replacementMarket(1, [1, 1, 0, 0], 2);
  const deep = replacementMarket(1, [1, 1, 0.8, 0.8], 2);
  const reliable = replacementMarket(3, [3, 3, 0, 0], 2);
  assert.equal(rare.options, 2);
  assert.equal(rare.scarcity, 0.5);
  assert.equal(rare.obtainable, deep.obtainable);
  assert.equal(rare.scarcity, reliable.scarcity);
  assert.ok(deep.supply > rare.supply && reliable.supply > rare.supply);
  assert.equal(replacementMarket(0, [0, 0], 2).supply, 0);
});
test("spot starts discount concentrated peripherals while preserving linked scoring", () => {
  const market = {
    weights: [1, 1, 1, 1, 0.75, 0.75, 0.75],
    rates: [1, 1, 1, 1, 0.1, 0.1, 0.1],
    supply: Array(7).fill(1),
  };
  const specialist = [0, 0, 0, 0, 0, 10, 10];
  const balanced = [1, 1, 2, 0, 0, 10, 10];
  const adjusted = adjustForSpotStarts(specialist, market);
  assert.deepEqual(adjusted, [0, 0, 0, 0, 0, 3, 5.25]);
  for (const scope of ["lineup", "keeper"] as const)
    assert.deepEqual(
      adjustForSpotStarts(specialist, market, scope),
      [0, 0, 0, 0, 0, 3, 3],
    );
  assert.deepEqual(
    adjustForSpotStarts(balanced, market),
    [1, 1, 2, 0, 0, 7.5, 7.5],
  );
  assert.deepEqual(
    adjustForSpotStarts(specialist, {
      ...market,
      supply: Array(7).fill(0),
      weights: Array(7).fill(1),
    }),
    specialist,
  );
  const shots = adjustForSpotStarts([1, 0, 1, 1, 20, -4, 0], market);
  assert.deepEqual(shots, [1, 0, 1, 1, 12.75, -3, 0]);
  assert.ok(
    adjustForSpotStarts([0, 0, 0, 0, 0, 11, 10], market)[5] > adjusted[5],
  );
});
const goalie = {
  posGroup: "G" as const,
  playerId: "g",
  GP: 26,
  GS: 26,
  W: 13,
  GA: 78,
  TOI: 1560,
  SA: 780,
  SV: 702,
};

test("joint scoring respects tied categories and home advantage", () => {
  const goal = skaterImpact([1, 0, 1, 1, 1, 0, 0], sample);
  assert.deepEqual(goal.categories, [13, 0, 13, 13, 13, 0, 0, 0, 0, 0]);
  assert.equal(goal.wins, 13);
  assert.equal(skaterImpact([0, 0, 0, 0, 0, 0.5, 0], sample).wins, 6.5);
  assert.equal(skaterImpact([0, 0, 0, 0, 0, 0, -1], sample).wins, -13);
  assert.equal(
    skaterImpact([1, 0, 1, 1, 1, 0, 0], contexts([{ ...game, margin: 5 }]))
      .wins,
    0,
  );
});

test("pooled goalie ratios reward quality and penalize damage at equal usage", () => {
  assert.equal(goalieImpact(goalie, goalie, sample).wins, 0);
  const good = goalieImpact({ ...goalie, GA: 52, SV: 728 }, goalie, sample);
  const bad = goalieImpact({ ...goalie, GA: 104, SV: 676 }, goalie, sample);
  assert.ok(good.categories[8] > 0 && good.categories[9] > 0);
  assert.ok(bad.categories[8] < 0 && bad.categories[9] < 0);
  assert.equal(good.categories[7], 0);
  assert.ok(good.wins > 0 && bad.wins < 0);
});

test("two appearances avoid a forfeit even without a win", () => {
  const blank = {
    ...side,
    qualified: false,
    W: 0,
    TOI: 0,
    GA: 0,
    SA: 0,
    SV: 0,
  };
  const empty = contexts([{ ...game, home: blank, away: blank }]);
  const backup = { ...goalie, W: 0 };
  const regular = { ...backup, GP: 52, GA: 156, TOI: 3120, SA: 1560, SV: 1404 };
  const impact = goalieImpact(regular, backup, empty);
  assert.ok(impact.wins > 0);
  assert.equal(impact.categories[7], impact.categories[8]);
  assert.equal(impact.categories[8], impact.categories[9]);
});

test("bounded scale, limited short-stint extrapolation and tied ranks", () => {
  assert.deepEqual(
    [-1, 0, 1].map((x) => rating(x, 1)),
    [10, 50, 90],
  );
  assert.ok(rating(5, 1) <= 100 && rating(-5, 1) >= 0);
  assert.ok(efficiencyBlend({ ...goalie, GP: 1 }, 1) < 1.1);
  assert.equal(spearman([1, 1, 2], [3, 3, 2]), -1);
  assert.equal(spearman([1, 1], [2, 3]), null);
});

test("season replay is immutable and held-out scores cannot change a rating", async () => {
  const players: PreviewInput["seasons"][number]["players"] = [];
  for (const posGroup of ["F", "D"] as const) {
    for (let i = 0; i < 21; i++)
      players.push({
        ...side,
        posGroup,
        GP: 70,
        playerId: posGroup + i,
        G: i,
        P: i + 20,
      });
  }
  for (let i = 0; i < 7; i++)
    players.push({ ...goalie, playerId: "g" + i, W: 10 + i });
  const input = {
    games: [game, { ...game, id: "two", year: 2023 }],
    seasons: [{ year: 2023, teams: 2, players }],
  };
  const before = structuredClone(input);
  const first = (await preview(input)).folds[0];
  assert.deepEqual(input, before);
  input.games[1].margin = 6;
  const second = (await preview(input)).folds[0];
  assert.deepEqual(
    first.rows.map((x) => x.candidate),
    second.rows.map((x) => x.candidate),
  );
  assert.notDeepEqual(
    first.rows.map((x) => x.heldOutWins),
    second.rows.map((x) => x.heldOutWins),
  );
  assert.equal(first.rows.length, 49);
  assert.ok(
    first.model.spotStarts.weights[0] > first.model.spotStarts.weights[5],
  );
  assert.ok(
    first.model.spotStarts.supply[5] > first.model.spotStarts.supply[0],
  );
  for (const row of first.rows.filter((x) => x.pos === "G"))
    assert.equal(row.total, row.unadjustedTotal);
  await assert.rejects(
    preview({ ...input, games: [game, game] }),
    /duplicate matchup/,
  );
  await assert.rejects(preview({ ...input, games: [game] }), /Empty matchup/);
  players.push(players[0]);
  await assert.rejects(preview(input), /duplicate player/);
});

test("published NHL season path replays the reviewed complete-season scores", async () => {
  const { rankRowsWithRankingEngine } = await import("./ranking-engine");
  const rows = [
    {
      seasonId: "s",
      playerId: "first",
      posGroup: "F",
      GP: 82,
      G: 48,
      A: 90,
      P: 138,
      PPP: 54,
      SOG: 306,
      HIT: 40,
      BLK: 30,
    },
    {
      seasonId: "s",
      playerId: "second",
      posGroup: "F",
      GP: 72,
      G: 23,
      A: 13,
      P: 36,
      PPP: 12,
      SOG: 172,
      HIT: 339,
      BLK: 30,
    },
  ];
  const scored = await rankRowsWithRankingEngine(rows, {
    dataModelName: "PlayerNHL",
    mutate: false,
    dataContext: { seasonRows: [{ id: "s", year: 2026 }] },
  });
  assert.deepEqual(
    scored.map((x) => x.seasonRating),
    [96.28, 73.45],
  );
  assert.ok(!("seasonRating" in rows[0]));
});

test("GSHL follows the season category mask while NHL always uses modern scoring", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  const { positionalNhlRating } = await import("./period-grades");
  const early = marketForYear(2015, [
    "G",
    "A",
    "PM",
    "PIM",
    "PPP",
    "SOG",
    "HIT",
    "BLK",
    "W",
    "GAA",
    "SV",
    "SVP",
    "SO",
  ]);
  const modern = marketForYear(2026, [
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
  ]);
  for (const period of ["day", "week", "season"] as const) {
    const skater = (market: typeof early, stats: Record<string, number>) =>
      periodValue(stats, 1, 0, 0, market, period);
    assert.equal(skater(early, { P: 2 }), skater(early, {}));
    assert.ok(skater(early, { PM: 2, PIM: 4 }) > skater(early, {}));
    assert.equal(skater(modern, { PM: 2, PIM: 4 }), skater(modern, {}));
    assert.ok(skater(modern, { P: 2 }) > skater(modern, {}));
    const goalie = (market: typeof early, SO: number) =>
      periodValue(
        { GA: 0, SV: 32, SA: 32, TOI: 60, W: 1, SO },
        0,
        0,
        1,
        market,
        period,
      );
    assert.ok(goalie(early, 1) > goalie(early, 0));
    assert.equal(goalie(modern, 1), goalie(modern, 0));
  }
  const row = {
    GP: 80,
    posGroup: "F",
    G: 30,
    A: 40,
    P: 70,
    PPP: 20,
    SOG: 200,
    HIT: 70,
    BLK: 40,
  };
  assert.equal(
    positionalNhlRating(row, 2015),
    positionalNhlRating({ ...row, PM: 40, PIM: 150 }, 2015),
  );
  assert.ok(
    positionalNhlRating(row, 2015)! >
      positionalNhlRating({ ...row, P: 0 }, 2015)!,
  );
});

test("goalie category masks are independent of the appearance minimum", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  const market = marketForYear(2015, ["SO"], 2);
  const line = { GA: 0, SV: 32, SA: 32, TOI: 60, W: 1, SO: 1 };
  for (const scope of ["day", "week", "season"] as const) {
    const score = (stats: typeof line) =>
      periodValue(stats, 0, 0, 1, market, scope);
    assert.equal(score(line), score({ ...line, W: 0, SV: 0, GA: 10 }));
    assert.ok(score(line) > score({ ...line, SO: 0 }));
  }
  assert.equal(marketForYear(2015, ["SO", "SV"], 2).rules.minimum, 2);
  assert.equal(marketForYear(2015, ["W"], 1).rules.minimum, 1);
});

test("team days recover exceptional offense without changing player or weekly scoring", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  const market = marketForYear(2019, [
    "G",
    "A",
    "P",
    "PM",
    "PPP",
    "SOG",
    "HIT",
    "BLK",
    "W",
    "GAA",
    "SVP",
  ]);
  const line = { G: 11, A: 7, P: 18, PPP: 6, PM: 9, SOG: 32, HIT: 9, BLK: 3 };
  const score = (scope: Parameters<typeof periodValue>[5]) =>
    100 * periodValue(line, 7, 2, 0, market, scope);
  assert.ok(Math.abs(score("teamDay") - 26.71077946) < 1e-7);
  assert.ok(Math.abs(score("teamDayBase") - 24.26655863) < 1e-7);
  assert.ok(Math.abs(score("teamWeek") - 10.2264879) < 1e-7);
  const typical = { ...line, G: 2, A: 3, P: 5, PPP: 1 };
  assert.equal(
    periodValue(typical, 7, 2, 0, market, "teamDay"),
    periodValue(typical, 7, 2, 0, market, "teamDayBase"),
  );
  const historical = marketForYear(2016, [
    "G",
    "A",
    "PM",
    "PIM",
    "PPP",
    "SOG",
    "HIT",
    "BLK",
    "W",
    "GAA",
    "SVP",
  ]);
  const assistLine = {
    G: 4,
    A: 11,
    P: 15,
    PPP: 5,
    PM: 6,
    PIM: 14,
    SOG: 36,
    HIT: 18,
    BLK: 6,
  };
  const team = (P: number) =>
    100 * periodValue({ ...assistLine, P }, 8, 4, 0, historical, "teamDay");
  assert.ok(Math.abs(team(15) - 19.69604933) < 1e-7);
  assert.equal(team(15), team(0));
});

test("extra starts of equal quality never lower a goalie week", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  for (const year of [2016, 2022, 2025, 2027]) {
    const market = marketForYear(year);
    for (const [SV, GA] of [
      [30, 0],
      [32, 1],
      [28, 2],
    ] as const) {
      const values = [1, 2, 3, 4, 5].map(
        (n) =>
          100 *
          periodValue(
            { W: n, GA: GA * n, SV: SV * n, SA: (SV + GA) * n, TOI: 60 * n },
            0,
            0,
            n,
            market,
            "week",
          ),
      );
      // A saturated week can move by a fraction of its simulated ties.
      for (let i = 1; i < values.length; i++)
        assert.ok(values[i]! > values[i - 1]! - 0.15, values.join());
      assert.ok(values[4]! > values[1]!);
    }
  }
});

test("only seasons and lineups discount concentrated peripherals", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  const market = marketForYear(2025);
  const { spotStarts } = market.model;
  const score = (scope: Parameters<typeof periodValue>[5], supply: number[]) =>
    periodValue(
      { G: 0, A: 0, P: 0, PPP: 0, SOG: 1, HIT: 9, BLK: 0 },
      1,
      0,
      0,
      {
        ...market,
        model: { ...market.model, spotStarts: { ...spotStarts, supply } },
      },
      scope,
    );
  // Supply reaches the score directly only through the concentration discount.
  const none = spotStarts.supply.map(() => 0);
  for (const scope of ["day", "week"] as const)
    assert.equal(score(scope, spotStarts.supply), score(scope, none));
  for (const scope of ["season", "teamDay", "teamDayBase"] as const)
    assert.ok(score(scope, spotStarts.supply) < score(scope, none));
});

test("team-day goalie weights preserve historical saves and shutouts", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  const line = { W: 1, GA: 0, SV: 29, SA: 29, SO: 1, TOI: 60 };
  for (const [category, weight] of [
    ["W", 0.75],
    ["GAA", 0.6],
    ["SVP", 0.6],
    ["SV", 1],
    ["SO", 1],
  ] as const) {
    const market = marketForYear(2015, [category], 1);
    const original = periodValue(line, 0, 0, 1, market, "teamDayBase");
    assert.ok(original > 0);
    assert.ok(
      Math.abs(
        periodValue(line, 0, 0, 1, market, "teamDay") - original * weight,
      ) < 1e-10,
    );
  }
});

test("scheduled writes send only calibrated display fields", async () => {
  const { compactRatedRecord } = await import(
    "../../integrations/data/convex-store"
  );
  const ratingVersion = "gshl-category-impact-v3-market-v1";
  const row = { Rating: 8, ratingAppearances: 1, ratingVersion };
  const day = compactRatedRecord("PlayerDayStatLine", {
    ...row,
    performanceValue: 1,
  });
  assert.deepEqual(day, row);
  assert.deepEqual(
    compactRatedRecord("PlayerWeekStatLine", {
      ...row,
      performanceRating: 90,
      performanceRatingVersion: ratingVersion,
    }),
    row,
  );
  const graded = {
    ...row,
    performanceRating: 71.5,
    performanceRatingVersion: "gshl-position-v1",
  };
  const week = compactRatedRecord("PlayerWeekStatLine", graded);
  assert.equal(week.performanceRating, 71.5);
  assert.equal(week.performanceRatingVersion, "gshl-position-v1");
  assert.equal(week.Rating, 8);
  assert.equal(week.performanceValue, undefined);
  assert.throws(
    () =>
      compactRatedRecord("PlayerWeekStatLine", {
        ...graded,
        performanceRating: null,
      }),
    /Invalid positional grade/,
  );
  assert.deepEqual(compactRatedRecord("TeamWeekStatLine", row), row);
  assert.deepEqual(compactRatedRecord("PlayerDayStatLine", { G: 1 }), { G: 1 });
});

test("NHL grades require a known season year and valid goalie win probability", async () => {
  const { rankRowsWithRankingEngine } = await import("./ranking-engine");
  const { nhlSeasonRating } = await import("../../runtime/fantasy-market");
  const { positionalNhlRating } = await import("./period-grades");
  const row = { ...goalie, seasonId: "s" };
  const score = (season: { _id: string; id?: string; year?: number }) =>
    rankRowsWithRankingEngine([row], {
      dataModelName: "PlayerNHL",
      mutate: false,
      dataContext: { seasonRows: [season] },
    });
  await assert.rejects(score({ _id: "s" }), /Unknown NHL rating season/);
  const [rated] = await score({ _id: "s", id: "legacy", year: 2015 });
  assert.equal(rated!.seasonRating, positionalNhlRating(row, 2015));
  for (const W of [row.GP + 1, 1.5])
    assert.throws(
      () => positionalNhlRating({ ...row, W }, 2026),
      /Wins exceed|Invalid W/,
    );
  for (const W of [row.GP + 1, 1.5])
    assert.throws(() => nhlSeasonRating({ ...row, W }, 2026), /goalie wins/);
});

test("modern season impact matches NHL grades before GSHL calendar adjustments", async () => {
  const {
    marketForYear,
    nhlSeasonRating,
    nhlSeasonValue,
    periodValue,
    seasonAnchor,
  } = await import("../../runtime/fantasy-market");
  const categories = [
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
  ];
  const market = marketForYear(2026, categories);
  const skater = {
    GP: 68,
    G: 22,
    A: 33,
    P: 55,
    PPP: 16,
    SOG: 190,
    HIT: 80,
    BLK: 76,
  };
  for (const posGroup of ["F", "D", "G"]) {
    if (posGroup === "F") {
      const forward = { ...skater, posGroup };
      assert.equal(
        rating(nhlSeasonValue(forward, 2026, "keeper"), seasonAnchor),
        64.57,
      );
      assert.equal(nhlSeasonRating(forward, 2026), 65.42);
    }
    for (const stats of posGroup === "G"
      ? [
          { GP: 1, W: 1, TOI: 60, GA: 0, SA: 31, SV: 31 },
          { GP: 56, W: 32, TOI: 3300, GA: 142, SA: 1600, SV: 1458 },
        ]
      : [skater]) {
      const impact = periodValue(
        stats,
        posGroup === "F" ? stats.GP : 0,
        posGroup === "D" ? stats.GP : 0,
        posGroup === "G" ? stats.GP : 0,
        market,
        "season",
      );
      assert.equal(
        rating(impact, seasonAnchor),
        nhlSeasonRating({ ...stats, posGroup }, 2026),
      );
    }
  }
});

test("position grades score shortened NHL seasons over the weeks played", async () => {
  const { marketForYear, periodValue } = await import(
    "../../runtime/fantasy-market"
  );
  const { nhlSeasonGames, nhlSeasonWeeks, policy } = await import(
    "../../runtime/nhl-fantasy-impact"
  );
  assert.equal(nhlSeasonGames(2027), 84);
  assert.equal(nhlSeasonWeeks(2027), (policy.weeks * 84) / 82);
  const { periodGrade, periodScorer } = await import(
    "../../runtime/player-period-grade"
  );
  const { positionalNhlRating } = await import("./period-grades");
  const market = marketForYear(2025);
  const cut = (line: Record<string, number>, share: number) =>
    Object.fromEntries(Object.entries(line).map(([k, v]) => [k, v * share]));
  const pace = {
    F: { GP: 82, G: 35, A: 45, P: 80, PPP: 25, SOG: 260, HIT: 60, BLK: 40 },
    D: { GP: 82, G: 15, A: 45, P: 60, PPP: 20, SOG: 190, HIT: 80, BLK: 130 },
    G: { GP: 60, W: 36, TOI: 3540, SA: 1740, SV: 1595, GA: 145 },
  };
  for (const [position, stats] of Object.entries(pace))
    for (const year of [2013, 2020, 2021]) {
      const weeks = nhlSeasonWeeks(year);
      const share = weeks / policy.weeks;
      const score = (
        line: Record<string, number>,
        from = market,
        over?: number,
      ) =>
        100 *
        periodValue(
          line,
          position === "F" ? line.GP! : 0,
          position === "D" ? line.GP! : 0,
          position === "G" ? line.GP! : 0,
          from,
          "season",
          over,
        );
      const { G } = market.model;
      const scaled = {
        ...market,
        model: {
          ...market.model,
          G: {
            ...G,
            GP: G.GP * share,
            W: G.W * share,
            TOI: G.TOI * share,
            SA: G.SA * share,
            SV: G.SV * share,
            GA: G.GA * share,
          },
        },
      };
      const full = score(stats);
      const short = cut(stats, share);
      // Scaling a goalie line can break exact ties in the simulation.
      assert.ok(Math.abs(score(short, scaled, weeks) - full) < 0.2);
      assert.ok(score(short) < full - 2, `${position} ${year}`);
    }
  // Production grades use the same weeks. Full schedules are unchanged.
  const forward = { ...pace.F, posGroup: "F", GP: 50 };
  const raw = (year: number, weeks?: number) =>
    100 *
    periodValue(
      forward as never,
      50,
      0,
      0,
      marketForYear(year),
      "season",
      weeks,
    );
  assert.equal(
    positionalNhlRating(forward, 2021),
    periodGrade(
      { position: "F", impact: raw(2021, nhlSeasonWeeks(2021)) },
      "nhl",
    ),
  );
  assert.equal(periodScorer(2026)(forward, "nhl")!.impact, raw(2026));
  // The simulated goalie cannot appear more than four times a week.
  assert.throws(
    () => positionalNhlRating({ ...goalie, GP: 72 }, 2021),
    /NHL workload/,
  );
});

test("shortened NHL seasons keep the full-season scale at equal pace", async () => {
  const { marketForYear, nhlSeasonRating, seasonAnchor } = await import(
    "../../runtime/fantasy-market"
  );
  const { evaluate, nhlSeasonWeeks, policy, value } = await import(
    "../../runtime/nhl-fantasy-impact"
  );
  const { model, sample } = marketForYear(2025);
  const pace = {
    F: { GP: 82, G: 35, A: 45, P: 80, PPP: 25, SOG: 260, HIT: 60, BLK: 40 },
    D: { GP: 82, G: 15, A: 45, P: 60, PPP: 20, SOG: 190, HIT: 80, BLK: 130 },
    G: { GP: 60, W: 36, TOI: 3540, SA: 1740, SV: 1595, GA: 145 },
  };
  for (const [posGroup, stats] of Object.entries(pace))
    for (const year of [2013, 2020, 2021]) {
      const share = nhlSeasonWeeks(year) / policy.weeks;
      const cut = (line: Record<string, number>) =>
        Object.fromEntries(
          Object.entries(line).map(([k, v]) => [k, v * share]),
        );
      const score = (line: object, G: object, weeks?: number) =>
        rating(
          value(
            evaluate(
              { ...line, posGroup, playerId: "p" } as Parameters<
                typeof evaluate
              >[0],
              { ...model, G: { ...model.G, ...G } },
              sample,
              true,
              weeks,
            ),
            model.leverage,
          ),
          seasonAnchor,
        );
      const { playerId: _id, posGroup: _pos, ...reference } = model.G;
      const full = score(stats, {});
      const short = cut(stats);
      const equivalent = score(short, cut(reference), nhlSeasonWeeks(year));
      assert.ok(Math.abs(equivalent - full) < 0.011, `${posGroup} ${year}`);
      assert.ok(score(short, {}) < full - 2);
    }
  // The simulated goalie cannot appear more than four times a week.
  assert.throws(
    () => nhlSeasonRating({ ...goalie, GP: 72 }, 2021),
    /rating scope/,
  );
});

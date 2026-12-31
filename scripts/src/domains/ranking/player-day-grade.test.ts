import assert from "node:assert/strict";
import test from "node:test";
import {
  fitDayGrade,
  prepareDayGrades,
  type HistoricalDay,
  type PlayedDay,
} from "../../runtime/player-day-grade";
import { OFFICIAL_GOALIE_ACCOUNTING_EXCEPTIONS } from "../aggregation/official-goalie-accounting-exceptions";
import { playedDay } from "./player-day-grade";

const blank = { G: 0, A: 0, SOG: 0, HIT: 0, BLK: 0, PPP: 0 };
const skater = (G: number): PlayedDay => ({
  position: "F",
  raw: { ...blank, G, SOG: G + 1 },
});
const goalie = (GA: number, TOI = 60, SV = 30, W = 1): PlayedDay => ({
  position: "G",
  raw: { GA, SV, SA: GA + SV, TOI, W },
});
const history: HistoricalDay[] = [];
for (const year of [2023, 2024, 2025]) {
  for (let i = 0; i < 400; i++) {
    const n = i % 4;
    history.push(
      { ...skater(n), year },
      { ...skater(n + 1), position: "D", year },
      { ...goalie(n), year },
    );
  }
}
const score = fitDayGrade(2026, history);

test("inactive days are ungraded, bench and starting performances are equivalent", () => {
  assert.equal(playedDay({ posGroup: "G", GP: null }), null);
  assert.equal(playedDay({ posGroup: "D", GP: 0 }), null);
  const row = { ...blank, posGroup: "F", GP: "1", G: "1", SOG: "2", P: 77 };
  assert.deepEqual(
    score(playedDay({ ...row, dailyPos: "BN" })!),
    score(playedDay({ ...row, dailyPos: "LW", P: 1 })!),
  );
  assert.throws(() => playedDay({ ...row, GP: null }), /missing/);
  assert.throws(() => playedDay({ ...row, GP: 2 }), /zero or one/);
  assert.throws(() => playedDay({ ...row, posGroup: "RW" }), /position/);
});

test("own and awarded goals count without adding a fictitious shot", () => {
  for (const shots of [0, 1]) {
    const day = playedDay({
      ...blank,
      posGroup: "F",
      GP: 1,
      G: shots + 1,
      SOG: shots,
    })!;
    assert.equal(day.raw.SOG, shots);
    assert.ok(Number.isFinite(score(day).grade));
  }
});

test("only reviewed goalie games retain official shots through fitting and scoring", () => {
  for (const fact of OFFICIAL_GOALIE_ACCOUNTING_EXCEPTIONS) {
    const row = {
      posGroup: "G",
      date: fact.date,
      gameId: fact.gameId,
      nhlTeam: [fact.team],
      opp: "@" + fact.opponent,
      nhlPlayerId: fact.nhlPlayerId,
      ...fact.tuple,
    };
    const day = playedDay(row)!;
    assert.equal(day.raw.SA, fact.tuple.SA);
    assert.ok(Number.isFinite(score(day).grade));
    assert.throws(
      () => playedDay({ ...row, gameId: 1 }),
      /Inconsistent goalie/,
    );
    assert.throws(
      () => playedDay({ ...row, nhlPlayerId: 1 }),
      /Inconsistent goalie/,
    );
    assert.throws(
      () => playedDay({ ...row, date: "2000-01-01" }),
      /Inconsistent goalie/,
    );
    assert.throws(
      () => score({ ...day, raw: { ...day.raw, SA: day.raw.SA + 2 } }),
      /Inconsistent goalie/,
    );
  }
});

test("malformed source lines cannot silently become zero production", () => {
  for (const change of [
    { G: null },
    { PPP: 1 },
    { A: -1 },
    { SOG: 0.1 },
    { BLK: Infinity },
    { HIT: true },
  ]) {
    assert.throws(() =>
      playedDay({ ...blank, posGroup: "D", GP: 1, ...change }),
    );
  }
  for (const change of [
    { W: 2 },
    { TOI: 0 },
    { SA: 4 },
    { SV: undefined },
    { GA: -1 },
  ]) {
    assert.throws(() =>
      playedDay({ posGroup: "G", GP: 1, ...goalie(1).raw, ...change }),
    );
  }
});

test("equal position-relative performances have equal midranks across all three groups", () => {
  for (let i = 0; i < 4; i++) {
    const expected = [12.53, 37.51, 62.49, 87.47][i];
    for (const line of [
      skater(i),
      { ...skater(i + 1), position: "D" as const },
      goalie(3 - i),
    ]) {
      const result = score(line);
      assert.equal(result.positionalGrade, expected);
      if (line.position !== "G") assert.equal(result.grade, expected);
    }
  }
  assert.ok(score(skater(5)).grade < 100);
  assert.ok(score(goalie(7)).grade > 0);
});

test("one goalie slot carries three categories on both sides of the median", () => {
  const results = [3, 2, 1, 0].map((ga) => score(goalie(ga)));
  assert.deepEqual(
    results.map((r) => r.grade),
    [4.4, 31.13, 62.89, 92.03],
  );
  assert.deepEqual(
    results.map((r) => r.positionalGrade),
    [12.53, 37.51, 62.49, 87.47],
  );
  assert.ok(score(goalie(0, 60, 40)).grade >= results[3].grade);
  assert.ok(score(goalie(0, 60, 10)).grade <= results[3].grade);
  assert.ok(results[3].grade > score(skater(3)).grade);
  assert.ok(results[0].grade < score(skater(0)).grade);
});

test("full-game bonuses stay modest at the 75th and 90th percentiles", () => {
  // With 1,199 observations, unique games at ranks 900 and 1,080
  // have exact smoothed percentiles of 75 and 90.
  const sample = history.filter((day) => day.position !== "G");
  for (const [goals, count] of [
    [4, 899],
    [3, 1],
    [2, 179],
    [1, 1],
    [0, 119],
  ]) {
    for (let i = 0; i < count; i++) {
      sample.push({ ...goalie(goals), year: 2023 + (i % 3) });
    }
  }
  const rate = fitDayGrade(2026, sample);
  for (const [goals, percentile, expected] of [
    [3, 75, 77.82],
    [1, 90, 94.34],
  ]) {
    const result = rate(goalie(goals));
    assert.equal(result.positionalGrade, percentile);
    assert.equal(result.grade, expected);
  }
});

test("a median goalie game stays neutral regardless of active slot leverage", () => {
  const neutral = fitDayGrade(
    2026,
    history.map((day) =>
      day.position === "G" ? { ...goalie(2), year: day.year } : day,
    ),
  );
  assert.equal(neutral(goalie(2)).grade, 50);
});

test("slot leverage is bounded and preserves goalie ordering at equal workloads", () => {
  const lines = [];
  for (const win of [0, 1]) {
    for (const saves of [5, 20, 30, 45]) {
      for (let goals = 0; goals <= 6; goals++) {
        lines.push(score(goalie(goals, 60, saves, win)));
      }
    }
  }
  lines.sort((a, b) => a.positionalGrade - b.positionalGrade);
  let previous = 0;
  for (const { grade, positionalGrade } of lines) {
    assert.ok(grade >= previous && grade <= 100);
    assert.ok(Math.abs(grade - 50) >= Math.abs(positionalGrade - 50));
    assert.ok((grade - 50) * (positionalGrade - 50) >= 0);
    previous = grade;
  }
});

test("a win still helps, but a strong non-win can outrank a weaker win", () => {
  const fit = prepareDayGrades(2026, history);
  const original = fit(1);
  const neutral = fit(0);
  const win = goalie(1);
  const noWin = goalie(1, 60, 30, 0);
  assert.equal(neutral(noWin).grade, neutral(win).grade);
  assert.equal(original(noWin).value, score(noWin).value);
  assert.equal(original(win).value, score(win).value);
  assert.ok(score(win).grade > score(noWin).grade);
  assert.ok(score(noWin).grade > original(noWin).grade);
  assert.ok(score(noWin).grade > score(goalie(3)).grade);
  assert.deepEqual(original(skater(2)), score(skater(2)));
  for (const invalid of [-0.1, 1.1, NaN])
    assert.throws(() => fit(invalid), /weight/);
});

test("more production improves impact and identical lines ignore roster and input order", () => {
  const base = skater(1);
  for (const k of ["G", "A", "PPP", "SOG", "HIT", "BLK"]) {
    const raw = { ...base.raw, [k]: base.raw[k] + 1 };
    assert.ok(score({ ...base, raw }).value > score(base).value, k);
  }
  assert.ok(score(goalie(1)).value > score(goalie(1, 60, 30, 0)).value);
  assert.ok(score(goalie(1, 60, 40)).value > score(goalie(1)).value);
  const other = fitDayGrade(
    2026,
    [...history].reverse().concat([
      { ...skater(5), year: 2026 },
      { ...skater(0), year: 2022 },
    ]),
  );
  assert.deepEqual(other(base), score(base));
});

test("short goalie outings retain half the minutes adjustment below neutral", () => {
  for (const minutes of [0.1, 1, 5, 15, 29, 40, 55, 65]) {
    for (const ga of [0, 5]) {
      const result = score(goalie(ga, minutes, 1));
      const weight = Math.min(1, minutes / 55);
      const scale = result.grade < 50 ? (1 + weight) / 2 : weight;
      assert.ok(Math.abs(result.grade - 50) <= 50 * scale + 0.005);
      assert.ok(Number.isFinite(result.value));
    }
  }
  assert.ok(score(goalie(0, 5, 2)).grade < score(goalie(0)).grade);
});

test("incomplete cohorts fail closed", () => {
  assert.throws(() => fitDayGrade(2022, history), /prior-only/);
  assert.throws(() => fitDayGrade(2026, history.slice(0, 100)), /Insufficient/);
  assert.throws(
    () =>
      fitDayGrade(
        2026,
        history.map((d) => ({ ...d, year: 2024 })),
      ),
    /Missing/,
  );
});

test("changing only the official shot count invalidates the goalie impact cache", () => {
  const fact = OFFICIAL_GOALIE_ACCOUNTING_EXCEPTIONS.find(
    (entry) => entry.gameId === 2026020349,
  )!;
  const row = {
    posGroup: "G",
    date: fact.date,
    nhlTeam: [fact.team],
    opp: fact.opponent,
    nhlPlayerId: fact.nhlPlayerId,
    ...fact.tuple,
  };
  const inferred = playedDay({ ...row, SA: row.GA + row.SV })!;
  const official = playedDay(row)!;
  const cached = score(inferred);
  assert.notEqual(score(official).value, cached.value);
  assert.deepEqual(score(inferred), cached);
});

test("scheduled goalie grades round once and preserve short positive outings", async () => {
  const { currentDayFields } = await import(
    "../../integrations/ranking/current-day-grade"
  );
  for (const [GA, minutes, saves, expected] of [
    [5, 39.88, 16, 7.56], // Averaging rounded endpoints gives 7.57.
    [2, 20, 9, 23.47],
    [1, 28.33, 13, 53.57],
  ] as const) {
    assert.deepEqual(
      currentDayFields({
        posGroup: "G",
        GP: 1,
        ...blank,
        ...goalie(GA, minutes, saves, 0).raw,
      }),
      { performanceRating: expected, performanceRatingVersion: "gshl-day-v3" },
    );
  }
});

test("2027 frozen grades survive rating-only writes and display reads", async () => {
  // Rollover must never silently use the fallback scale.
  const { currentDayFields } = await import(
    "../../integrations/ranking/current-day-grade"
  );
  assert.throws(() => currentDayFields({ GP: 1 }, 2028), /reference for 2028/);
  assert.deepEqual(currentDayFields({ GP: 1 }, 2026), {});
  const { compactRatedRecord } = await import(
    "../../integrations/data/convex-store"
  );
  const { ratingOutputFields } = await import("./rating-output-fields");
  const { gshlPerformanceRating } = await import(
    "../../../../src/lib/utils/domain/gshl-performance-rating"
  );
  for (const [posGroup, expected] of [
    ["F", 1.1],
    ["D", 0.57],
    ["G", 90.1],
  ] as const) {
    const source = { posGroup, GP: "1", ...blank, ...goalie(1, 60, 34, 0).raw };
    const patch = ratingOutputFields({
      ...currentDayFields(source),
      Rating: 8,
      averageRating: 8,
      ratingAppearances: 1,
      ratingVersion: "gshl-category-impact-v3-market-v2",
    });
    const row = compactRatedRecord("PlayerDayStatLine", patch);
    assert.equal(row.performanceRatingVersion, "gshl-day-v3");
    assert.equal(row.Rating, 8);
    assert.equal(row.performanceValue, undefined);
    assert.equal(row.performanceRating, expected);
    const display = (GP: number, performanceRating: unknown) =>
      gshlPerformanceRating(
        { ...row, GP, performanceRating },
        "playerDayStatLines",
      );
    assert.equal(display(1, expected), expected);
    assert.equal(display(0, expected), null);
    assert.equal(display(1, null), null);
    assert.equal(display(1, 101), null);
    assert.throws(
      () =>
        compactRatedRecord("PlayerDayStatLine", {
          ...patch,
          performanceRating: 101,
        }),
      /Invalid player day/,
    );
  }
});

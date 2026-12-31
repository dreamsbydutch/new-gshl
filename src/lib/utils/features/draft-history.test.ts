import { GSHL_PERFORMANCE_RATING_VERSION as version } from "../domain/gshl-performance-rating";
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDraftHistoryPicks,
  draftNumber,
  draftKeepers,
  draftSeasonWindow,
} from "./draft-history";
import { draftOutcomeScore } from "../domain/draft-merit";
import { expectedDraftRating } from "./draft-slot-curve";
import { buildDraftRosterOutcomes } from "./draft-roster-outcomes";
import type {
  DraftPerformance,
  DraftResultInput,
} from "../../types/draft-history";

const picks: DraftResultInput[] = [
  {
    id: "1",
    playerId: "a",
    teamId: "ours",
    pick: 1,
    round: 1,
    isSigning: false,
  },
  {
    id: "2",
    playerId: "b",
    teamId: "other",
    pick: 2,
    round: 1,
    isSigning: false,
  },
  {
    id: "3",
    playerId: "c",
    teamId: "ours",
    pick: 3,
    round: 2,
    isSigning: false,
  },
  {
    id: "4",
    playerId: "d",
    teamId: "ours",
    pick: 4,
    round: 2,
    isSigning: false,
  },
  {
    id: "5",
    playerId: "e",
    teamId: "ours",
    pick: 5,
    round: "S",
    isSigning: true,
  },
];
const totals: DraftPerformance[] = [
  { playerId: "a", rating: 60, days: 100, position: "F" },
  { playerId: "b", rating: 100, days: 100, position: "G" },
  { playerId: "c", rating: 90, days: 100, position: "D" },
  { playerId: "e", rating: 125, days: 100, position: "F" },
];
const input = { picks, totals, splits: [], players: [], teamIds: ["ours"] };

void test("raw contribution cannot be displayed as a performance grade or compared to historical curves", () => {
  const result = buildDraftHistoryPicks({
    ...input,
    totals: totals.map((row) => ({
      ...row,
      rating: -250,
      ratingVersion: "gshl-category-impact-v3-market-v1",
    })),
    signingValues: new Map([
      ["5", { salary: 4_000_000, expectedRating: null, value: null }],
    ]),
  });
  for (const row of result.filter((row) => row.ratingVersion)) {
    assert.equal(row.expectedRating, null);
    assert.equal(row.surplusValue, null);
  }
  assert.equal(result[0]?.performanceRating, null);
  assert.equal(result.at(-1)?.salary, 4_000_000);
  assert.equal(
    buildDraftHistoryPicks(input)[0]?.expectedRating,
    expectedDraftRating(1, 4),
  );
});

void test("192 full-season roster days are 100% when playoff calendar ends before season metadata", () => {
  const calendar = {
    start: "2025-10-07",
    end: "2026-04-19",
    weeks: [
      { start: "2025-10-07", end: "2026-03-22", type: "RS" },
      { start: "2026-03-23", end: "2026-04-16", type: "PO" },
    ],
  };
  const window = draftSeasonWindow(calendar);
  const regularSeasonDays = draftSeasonWindow(calendar, "regular").days;
  assert.equal(regularSeasonDays, 167);
  const full = {
    playerId: "a",
    teamId: "ours",
    rating: 80,
    days: 192,
    position: "F",
  };
  const result = buildDraftHistoryPicks({
    ...input,
    totals: [full],
    splits: [{ ...full, days: 167 }],
    regularSeasonDays,
    seasonDays: window.days,
  });
  assert.equal(result[0]?.teamDaysPercent, 100);
  assert.equal(result[0]?.usagePercent, 100);
  assert.equal(window.end, "2026-04-16");
  const partial = buildDraftHistoryPicks({
    ...input,
    totals: [{ ...full, days: 96 }],
    splits: [{ ...full, days: 83 }],
    regularSeasonDays,
    seasonDays: window.days,
  });
  assert.equal(partial[0]?.teamDaysPercent, (83 / 167) * 100);
  const days = Array.from({ length: 192 }, (_, index) => ({
    date: new Date(Date.parse("2025-10-07T00:00:00Z") + index * 86_400_000)
      .toISOString()
      .slice(0, 10),
    playerId: "a",
    teamId: "ours",
  }));
  const outcomes = buildDraftRosterOutcomes({
    picks: [picks[0]!],
    start: window.start,
    end: window.end,
    today: "2026-09-22",
    days,
    contracts: [
      {
        playerId: "a",
        start: "2025-09-01",
        end: "2026-04-18",
        status: "Buyout",
      },
    ],
  });
  assert.equal(outcomes.get("1")?.label, "Full season");
});

void test("season window includes postseason and falls back to configured dates without weeks", () => {
  assert.deepEqual(
    draftSeasonWindow({ start: "2025-10-07", end: "2026-04-19", weeks: [] }),
    { start: "2025-10-07", end: "2026-04-19", days: 195 },
  );
  assert.equal(
    draftSeasonWindow({ start: null, end: null, weeks: [] }).days,
    null,
  );
  assert.deepEqual(
    draftSeasonWindow({
      start: "2025-10-07",
      end: "2026-04-19",
      weeks: [
        { start: "2025-10-07", end: "2026-03-22", type: "RS" },
        { start: "2026-03-23", end: "2026-04-16", type: "LT" },
        { start: "2026-05-01", end: "2026-05-20", type: "EX" },
      ],
    }),
    { start: "2025-10-07", end: "2026-04-16", days: 192 },
  );
});

void test("slot value uses the league draft pool and excludes signings", () => {
  const result = buildDraftHistoryPicks(input);
  assert.deepEqual(
    result.map((pick) => pick.id),
    ["1", "3", "4", "5"],
  );
  assert.equal(result[0]?.expectedRating, expectedDraftRating(1, 4));
  assert.equal(result[0]?.surplusValue, 60 - expectedDraftRating(1, 4)!);
  assert.equal(result[1]?.expectedRating, expectedDraftRating(3, 4));
  assert.ok((result[1]?.surplusValue ?? 0) > 0);
  assert.equal(result[3]?.surplusValue, null);
});

void test("team production and roster days stay separate from overall success", () => {
  const result = buildDraftHistoryPicks({
    ...input,
    seasonDays: 200,
    regularSeasonDays: 200,
    splits: [
      { playerId: "c", teamId: "other", rating: 90, days: 80, position: "D" },
      { playerId: "c", teamId: "ours", rating: 20, days: 20, position: "D" },
    ],
  });
  assert.equal(result[1]?.teamRating, 20);
  assert.equal(result[1]?.performanceRating, 90);
  assert.equal(result[1]?.days, 20);
  assert.equal(result[1]?.usageDays, 100);
  assert.equal(result[1]?.teamDaysPercent, 10);
  assert.equal(result[1]?.usagePercent, 50);
  assert.equal(result[2]?.surplusValue, null);
  assert.equal(result[2]?.days, null);
  assert.equal(result[2]?.teamDaysPercent, null);
  assert.equal(result[2]?.usagePercent, null);
  assert.equal(buildDraftHistoryPicks(input)[0]?.usagePercent, null);
});

void test("missing ratings stay ungraded; sparse seasons use historical expectations and zero is real", () => {
  assert.equal(draftNumber(null), null);
  assert.equal(draftNumber(""), null);
  assert.equal(draftNumber("0"), 0);
  assert.equal(draftNumber("bad"), null);
  assert.ok(
    buildDraftHistoryPicks({ ...input, totals: [] }).every(
      (pick) => pick.surplusValue === null,
    ),
  );
  const sparse = buildDraftHistoryPicks({
    ...input,
    totals: totals.slice(0, 1),
  });
  assert.equal(sparse[0]?.surplusValue, 60 - expectedDraftRating(1, 4)!);
  assert.equal(sparse[1]?.surplusValue, null);
  const result = buildDraftHistoryPicks({
    ...input,
    totals: totals.map((row) =>
      row.playerId === "a" ? { ...row, rating: 0 } : row,
    ),
  });
  assert.equal(result[0]?.performanceRating, 0);
  assert.equal(result[0]?.surplusValue, -expectedDraftRating(1, 4)!);
});

void test("inputs are not sorted or mutated and unselected slots remain visible", () => {
  const copy = structuredClone(input);
  const unselected = {
    id: "6",
    teamId: "ours",
    pick: 6,
    round: 3,
    isSigning: false,
  };
  const result = buildDraftHistoryPicks({
    ...input,
    picks: [...picks, unselected],
  });
  assert.equal(result.find((pick) => pick.id === "6")?.name, "Unselected pick");
  assert.equal(result.find((pick) => pick.id === "6")?.surplusValue, null);
  assert.deepEqual(input, copy);
});

void test("team usage covers the regular season and league usage includes playoffs", () => {
  const result = buildDraftHistoryPicks({
    ...input,
    seasonDays: 125,
    regularSeasonDays: 100,
    splits: [
      { playerId: "c", teamId: "ours", rating: 20, days: 20, position: "D" },
    ],
    postseasonTotals: [
      { playerId: "c", rating: 99, days: 25, position: "D" },
      { playerId: "d", days: 10, rating: null, position: "F" },
    ],
  });
  assert.equal(result[1]?.days, 20);
  assert.equal(result[1]?.usageDays, 125);
  assert.equal(result[1]?.teamDaysPercent, 20);
  assert.equal(result[1]?.usagePercent, 100);
  assert.equal(result[1]?.performanceRating, 90);
  assert.equal(result[1]?.teamRating, 20);
  assert.equal(
    result[1]?.surplusValue,
    buildDraftHistoryPicks(input)[1]?.surplusValue,
  );
  assert.equal(result[2]?.days, null);
  assert.equal(result[2]?.usageDays, 10);
  assert.equal(result[2]?.performanceRating, null);
});

void test("historical week calendar also corrects shifted season opening dates", () => {
  assert.deepEqual(
    draftSeasonWindow({
      start: "2023-10-13",
      end: "2024-04-21",
      weeks: [{ start: "2023-10-10", end: "2024-04-18", type: "RS" }],
    }),
    { start: "2023-10-10", end: "2024-04-18", days: 192 },
  );
});

void test("league performance grades set slot surplus independently of the owner filter", () => {
  const result = buildDraftHistoryPicks({
    ...input,
    totals: totals.map((row, i) => ({
      ...row,
      rating: [90, 60, 30, 100][i],
      ratingVersion: version,
    })),
  });
  assert.equal(result[0]?.surplusValue, 15);
  assert.equal(result[1]?.surplusValue, -15);
  assert.equal(result[2]?.surplusValue, null);
  assert.equal(result[3]?.surplusValue, null);
});

void test("keeper yield excludes renewals, other years and ambiguous signings", () => {
  const deal = {
    playerId: "p",
    drafted: true,
    start: "2026-10-01",
    years: 2,
    annualSalary: 3500000,
  };
  assert.deepEqual(
    [
      ...draftKeepers(2026, [
        deal,
        { ...deal, drafted: false },
        { ...deal, start: "2027-09-30" },
      ]),
    ],
    [["p", { years: 2, annualSalary: 3500000 }]],
  );
  assert.equal(draftKeepers(2026, [deal, deal]).size, 0);
  assert.deepEqual(draftOutcomeScore(20, 95), { steal: 90, bust: 0 });
  assert.deepEqual(draftOutcomeScore(-8, 10), { steal: 0, bust: 80 });
  assert.deepEqual(draftOutcomeScore(-1, 65), { steal: 0, bust: 0 });
});

void test("an owner-only draft uses the published league benchmark in grade units", () => {
  const [first] = buildDraftHistoryPicks({
    ...input,
    picks: picks.filter((p) => p.teamId === "ours"),
    totals: totals.map((t) => ({ ...t, ratingVersion: version })),
    expectedGrades: new Map([["1", 57.5]]),
  });
  assert.equal(first?.expectedRating, 57.5);
  assert.equal(first?.surplusValue, 2.5);
});

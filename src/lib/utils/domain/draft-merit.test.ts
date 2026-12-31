import {
  LEGACY_IMPACT_VERSION,
  MARKET_RATING_VERSION,
  PLAYER_SEASON_MARKET_VERSION,
  PLAYOFF_RATING_VERSION,
} from "./rating-versions";
import type {
  DraftClassReview,
  DraftPublishedGrade,
} from "../../types/draft-history";
import { draftHighlights } from "../features/draft-history";
import assert from "node:assert/strict";
import test from "node:test";
import {
  calderRanks,
  publicationScores,
  draftMerit,
  draftProgress,
  draftAlternatives,
  teamDraftGrades,
  calderScore,
  draftPublication,
  individualPickGrades,
  draftSnapshot,
  readDraftSnapshot,
  publishedPickRatings,
  scoreDraftPicks,
  slotExpectations,
} from "./draft-merit";

void test("a run of late hits cannot make the same production worth less later", () => {
  const totals = [20, 0, 5, 5, 80, 60, 0, -20];
  const curve = slotExpectations(totals, 2);
  assert.equal(curve.length, totals.length);
  assert(curve.every((x, i) => i === 0 || x <= curve[i - 1]!));
  const merit = draftMerit(
    totals.map((total, i) => ({ pick: i + 1, total, retained: total })),
    2,
  );
  assert(merit.get(4)! >= merit.get(3)!);
  assert(merit.get(7)! >= merit.get(2)!);
  const ties = draftMerit(
    totals.map((_, i) => ({ pick: i + 1, total: 0.1, retained: 0 })),
    2,
  );
  assert.deepEqual([...new Set(ties.values())], [50]);
  assert.deepEqual(slotExpectations([10, 8, 6, 4, 2], 2), [8, 7, 6, 5, 4]);
});

void test("pick scores use the full regular season pool before filtering the owner", () => {
  const picks = ["a", "b", "c", "d"].map((playerId, i) => ({
    _id: "pick" + i,
    playerId,
    gshlTeamId: i % 2 ? "away" : "home",
    pick: i + 1,
    isSigning: i === 3,
  }));
  const totals = picks.map((p, i) => ({
    playerId: p.playerId,
    seasonType: i === 2 ? "PO" : "RS",
    Rating: [10, 10, 500, 200][i],
  }));
  const splits = [
    { playerId: "a", seasonType: "RS", gshlTeamId: "home", Rating: 10 },
  ];
  const scores = scoreDraftPicks(picks, totals, splits, new Map(), 2);
  assert.equal(scores.length, 3);
  assert(scores[0]!.merit > scores[1]!.merit);
  assert.equal(scores[2]!.total, 0);
  const published = (scores[0]!.merit + scores[2]!.merit) / 2;
  const result = publishedPickRatings(scores, ["home"], published);
  assert.deepEqual([...result!.keys()], ["pick0", "pick2"]);
  assert.equal(
    publishedPickRatings(scores, ["home"], published + 1),
    undefined,
  );
  assert.equal(publishedPickRatings(scores, ["home"], null), undefined);
  const disputed = [
    ...picks,
    { ...picks[0]!, playerId: "other", _id: "other" },
  ];
  assert.equal(
    scoreDraftPicks(disputed, totals, splits, new Map(), 2).length,
    2,
  );
  assert.deepEqual(
    scoreDraftPicks(
      disputed,
      totals,
      splits,
      new Map([["home", new Set(["a"])]]),
      2,
    ),
    scores,
  );
});

void test("individual grades preserve the published award and keep outcomes out of expectations", () => {
  const picks = [1, 2, 3].map((pick, i) => ({
    pick,
    playerId: String(i),
    pickId: "p" + i,
    teamId: "t",
    merit: 50,
    total: 10,
    retained: 0,
  }));
  const forecasts = new Map([
    ["0", { rank: 3, impact: 5 }],
    ["1", { rank: 2, impact: 15 }],
    ["2", { rank: 1, impact: 50 }],
  ]);
  const grades = individualPickGrades(picks, 2027, forecasts);
  const best = grades.get("p2")!;
  assert.ok(best.day! > 80);
  assert.equal(best.production, 50);
  assert.equal(best.retention, 50);
  assert.ok(
    Math.abs(best.score - (0.2 * best.day! + 0.4 * best.surplus + 20)) < 1e-8,
  );
  const history = individualPickGrades(picks, 2027).get("p2")!;
  assert.equal(history.day, null);
  assert.equal(history.score, (0.4 * history.surplus + 20) / 0.8);
  assert.equal(individualPickGrades(picks, 2015).size, 0);
  const changed = individualPickGrades(
    picks.map((p) => ({ ...p, total: p.pick === 3 ? -300 : 1 })),
    2027,
    forecasts,
  );
  assert.equal(changed.get("p2")!.expected, best.expected);
  assert.equal(changed.get("p2")!.day, best.day);
  const snapshot = draftSnapshot(
    picks.map((p) => ({ ...p, grade: grades.get(p.pickId) })),
    "t",
  );
  const details = new Map<string, { score: number; day: number | null }>();
  const rows = picks.map((p) => ({ ...p, id: p.pickId, gshlTeamId: "t" }));
  assert.equal(readDraftSnapshot(snapshot, rows, "t", 49, details), undefined);
  assert.equal(details.size, 0);
  assert.equal(
    readDraftSnapshot(snapshot, rows, "t", 50, details)?.get("p2"),
    50,
  );
  assert.equal(details.get("p2")!.score, Number(best.score.toFixed(3)));
});

void test("Calder balances capital, production and repeated hits without changing pick credit", () => {
  const picks = ["a", "b", "b", "c"].map((teamId, i) => ({
    teamId,
    pickId: "p" + i,
    playerId: "x" + i,
    pick: i + 1,
    merit: 50,
    total: [90, 45, 45, 0][i]!,
    retained: 0,
    grade: {
      expected: [85, 25, 25, 5][i]!,
      variance: 100,
      day: null,
      score: 50,
      surplus: 50,
      production: 50,
      retention: 50,
    },
  }));
  const scores = teamDraftGrades(picks);
  const a = scores.get("a")!.components!,
    b = scores.get("b")!.components!;
  assert.equal(a.production, b.production);
  assert.ok(a.efficiency < b.efficiency && a.depth < b.depth);
  assert.equal(a.decisions, null);
  assert.equal(
    calderScore({ efficiency: 100, production: 0, depth: 0, decisions: null }),
    50,
  );
  assert.equal(
    calderScore({ efficiency: 100, production: 0, depth: 0, decisions: 25 }),
    45,
  );
  assert.deepEqual(scores, teamDraftGrades([...picks].reverse()));
  const rows = ["a", "b", "c", "d"].map((gshlTeamId) => ({
    gshlTeamId,
    performanceRating: 50,
    calderRating: 50,
    GMOYRating: 60,
  }));
  const published = draftPublication(
    rows,
    picks.map((p) => ({ ...p, expectedGrade: 63.5 })),
  );
  assert.equal(published[3]?.calderRating, null);
  assert.equal(published[3]?.calderRk, null);
  assert.equal(published[3]?.GMOYRating, 60);
  const winner = published[1]!;
  assert.equal(winner.calderRk, 1);
  assert.equal(winner.GMOYRating, 60 + 0.17 * (winner.calderRating! - 50));
  const owned = picks.map((p) => ({
    ...p,
    id: p.pickId,
    gshlTeamId: p.teamId,
  }));
  const review = {};
  const expectedGrades = new Map<string, number>();
  assert.equal(
    readDraftSnapshot(
      winner.draftMeritSnapshot,
      owned,
      "b",
      winner.calderRating,
      undefined,
      review,
      expectedGrades,
    )?.get("p1"),
    50,
  );
  assert.equal(expectedGrades.get("p1"), 63.5);
  assert.deepEqual(review, {
    calderBreakdown: b,
    classReview: { capital: 50, capitalRating: 50, day: null },
  });
  assert.equal(
    readDraftSnapshot(winner.draftMeritSnapshot, owned, "b", 50),
    undefined,
  );
  const frozen = teamDraftGrades(
    picks.map((p) => ({
      ...p,
      grade: { ...p.grade, day: p.teamId === "b" ? 90 : 10 },
    })),
  );
  assert.ok(frozen.get("b")!.components!.decisions! > 50);
  assert.ok(frozen.get("a")!.components!.decisions! < 50);
});

void test("draft decisions compare remaining alternatives at the selected position", () => {
  const board = new Map([
    ["a", { rank: 1, position: "D", impact: 60 }],
    ["b", { rank: 2, position: "D", impact: 50 }],
    ["c", { rank: 3, position: "D", impact: 35 }],
    ["g", { rank: 4, position: "G", impact: 80 }],
  ]);
  const selected = draftAlternatives(board, [
    { pick: 2, playerId: "a" },
    { pick: 1, playerId: "b" },
  ]);
  assert.equal(selected.get("b")?.alternativeGap, -10);
  assert.equal(selected.get("a")?.alternativeGap, 25);
  assert.equal(selected.size, 2);
});

void test("regular-season exposure follows the slowest published team and ignores playoffs", () => {
  const weeks = [
    {
      weekType: "RS",
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      gameDays: 10,
    },
    {
      weekType: "RS",
      startDate: "2026-01-11",
      endDate: "2026-01-20",
      gameDays: 10,
    },
    {
      weekType: "PO",
      startDate: "2026-01-21",
      endDate: "2026-01-30",
      gameDays: 10,
    },
  ];
  const progress = (today: string, days: number) =>
    draftProgress(weeks, [{ days }, { days: 20 }], today, "2026-01-30");
  assert.equal(progress("2026-01-01", 20), 0);
  assert.equal(progress("2026-01-06", 20), 0.25);
  assert.equal(progress("2026-01-11", 2), 0.1);
  assert.equal(progress("2026-01-16", 10), 0.5);
  assert.equal(progress("2026-01-20", 20), 0.95);
  assert.equal(progress("2026-01-21", 2), 0.1);
  assert.equal(progress("2026-01-21", 20), 1);
  assert.equal(draftProgress([], [], "2026-01-01", "2026-01-30"), 0);
  assert.equal(draftProgress([], [], "2026-02-01", "2026-01-30"), 1);
});

void test("early drafts keep capital and day grades, then phase in Calder and GM until final publication", () => {
  const teams = ["a", "b"].map((gshlTeamId) => ({
    gshlTeamId,
    performanceRating: 70,
    GMOYRating: 60,
    calderRating: 50,
  }));
  const picks = teams.map(({ gshlTeamId }, i) => ({
    id: gshlTeamId,
    gshlTeamId,
    playerId: gshlTeamId,
    pick: i + 1,
    frozenDraft: { rank: 2 - i, impact: 60 - i * 50 },
  }));
  function publish(progress: number, scale = progress) {
    const totals = teams.map(({ gshlTeamId }, i) => ({
      seasonType: "RS",
      playerId: gshlTeamId,
      Rating: (i ? 0 : 100) * scale,
    }));
    const scores = scoreDraftPicks(
      picks,
      totals,
      [],
      new Map(),
      2,
      2026,
      progress,
    );
    const row = draftPublication(teams, scores)[0]!;
    const individual = new Map<string, DraftPublishedGrade>();
    const review: { classReview?: DraftClassReview } = {};
    const legacy = readDraftSnapshot(
      row.draftMeritSnapshot,
      picks,
      "a",
      row.calderRating,
      individual,
      review,
    );
    assert.ok(legacy);
    return {
      row,
      grade: individual.get("a")!,
      review: review.classReview!,
      legacy,
    };
  }
  const early = publish(0.1),
    mid = publish(0.5),
    final = publish(1);
  for (const stage of [early, publish(0.249), publish(0.8, 0), publish(1, 0)]) {
    assert.equal(stage.row.calderRating, null);
    assert.equal(stage.row.calderRk, null);
    assert.equal(stage.row.GMOYRating, 60);
    assert.equal(stage.grade.score, undefined);
    assert.equal(stage.grade.insight, undefined);
    assert.equal(stage.legacy.size, 0);
    assert.equal(stage.review.day, final.review.day);
    assert.equal(stage.grade.day, final.grade.day);
  }
  assert.ok(publish(0.25).row.calderRating != null);
  assert.equal(mid.review.progress, 0.5);
  assert.equal(mid.review.capital, final.review.capital);
  assert.equal(mid.review.capitalRating, final.review.capitalRating);
  assert.equal(mid.grade.insight?.forecastDelta, 20);
  assert.ok(
    Math.abs(mid.grade.insight.expected * 2 - final.grade.insight!.expected) <
      0.002,
  );
  assert.equal(mid.grade.score, 50 + (final.grade.score! - 50) / 2);
  assert.equal(mid.row.calderRating, 50 + (final.row.calderRating! - 50) / 2);
  assert.equal(mid.row.GMOYRating, 60 + 0.17 * (mid.row.calderRating - 50));
  assert.equal(final.review.progress, undefined);
  assert.equal(mid.grade.insight?.provisional, true);
  assert.equal(final.grade.insight?.provisional, undefined);
  const highlights = (grade: DraftPublishedGrade) =>
    draftHighlights([
      { name: "a", insight: grade.insight } as Parameters<
        typeof draftHighlights
      >[0][number],
    ]);
  assert.equal(highlights(mid.grade).steal, null);
  assert.ok(highlights(final.grade).steal);
  assert.equal(
    readDraftSnapshot(early.row.draftMeritSnapshot, picks, "a", 50),
    undefined,
  );
  assert.equal(
    readDraftSnapshot(mid.row.draftMeritSnapshot, picks, "a", null),
    undefined,
  );
});

void test("draft publication combines migrated season markets only in compatible units", () => {
  const pick = {
    id: "one",
    playerId: "p",
    gshlTeamId: "a",
    pick: 1,
    isSigning: false,
  };
  const total = {
    playerId: "p",
    seasonType: "RS",
    Rating: 10,
    ratingVersion: MARKET_RATING_VERSION,
  };
  const score = (ratingVersion: string) =>
    publicationScores(
      [pick],
      [total],
      [{ ...total, gshlTeamId: "a", ratingVersion }],
      new Map(),
      ["a", "b"],
      2026,
    );
  assert.deepEqual(
    score(PLAYER_SEASON_MARKET_VERSION),
    score(MARKET_RATING_VERSION),
  );
  assert.throws(() => score(LEGACY_IMPACT_VERSION), /Mixed draft impact/);
  assert.throws(() => score(PLAYOFF_RATING_VERSION), /versioned signed/);
});

void test("Calder uses exact scores, efficiency, production, depth and stable IDs in order", () => {
  const grade = (
    efficiency: number,
    production: number,
    depth: number,
    score = 80,
  ) => ({
    score,
    components: { efficiency, production, depth, decisions: null },
  });
  const entries: ReturnType<typeof teamDraftGrades> = new Map([
    ["b", grade(50, 50, 50)],
    ["a", grade(50, 50, 50)],
    ["c", grade(50, 50, 51)],
    ["d", grade(50, 51, 0)],
    ["e", grade(51, 0, 0)],
    ["f", grade(0, 0, 0, 80 + 1e-10)],
  ]);
  entries.set("pending", { score: null });
  entries.set("zero", { score: 0 });
  const ranks = calderRanks(entries);
  assert.deepEqual([...ranks.keys()], ["f", "e", "d", "c", "a", "b", "zero"]);
  assert.deepEqual([...ranks.values()], [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(calderRanks(new Map([...entries].reverse())), ranks);
});

void test("draft publication fits grade expectations across teams before slicing owner snapshots", () => {
  const picks = ["a", "b", "a", "b"].map((gshlTeamId, i) => ({
    id: String(i),
    playerId: "p" + i,
    gshlTeamId,
    pick: i + 1,
    isSigning: false,
  }));
  const lines = picks.map(({ playerId, gshlTeamId }, i) => ({
    playerId,
    gshlTeamId,
    seasonType: "RS",
    Rating: 100 - i * 10,
    GS: 40,
    posGroup: "F",
    ratingVersion: MARKET_RATING_VERSION,
  }));
  const scores = publicationScores(
    picks,
    lines,
    lines,
    new Map(),
    ["a", "b"],
    2026,
  );
  assert.equal(scores.length, 4);
  assert.ok(
    scores.every(
      (p) =>
        p.expectedGrade != null &&
        p.expectedGrade >= 0 &&
        p.expectedGrade <= 100,
    ),
  );
});

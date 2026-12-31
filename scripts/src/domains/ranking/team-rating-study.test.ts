import assert from "node:assert/strict";
import test from "node:test";
import {
  draftMerit,
  enteringPowerIndex,
  matchupMerit,
  percentile,
  powerGrade,
  projectTeamPower,
  teamAwardCandidates,
  type AwardEvidence,
} from "./team-rating-study";

void test("power uses the opening snapshot then half a week of prior weight", () => {
  assert.equal(enteringPowerIndex(1, 0, 0, 0), 75);
  assert.ok(Math.abs(enteringPowerIndex(1, 0, 0, 1) - (50 + 25 / 3)) < 1e-10);
  assert.equal(enteringPowerIndex(0, 1, 1, 2), 70);
  assert.throws(() => enteringPowerIndex(0, 0, 0, -1));
});
void test("frozen power scale is centered and monotone through the extreme tails", () => {
  for (const n of [0, 1, 2, 3, 4, 5, 21]) {
    assert.equal(powerGrade(50, n), 50);
    let prev = -1;
    for (let i = -40; i <= 140; i += 0.25) {
      const next = powerGrade(i, n);
      // At the lower asymptote, tiny differences can round to the same float.
      assert(next >= prev);
      if (next > 50 / 3 + 1e-12) assert(next > prev);
      prev = next;
    }
    assert(powerGrade(120, n) > 80);
    assert(powerGrade(0, n) < 20);
  }
  assert.equal(powerGrade(50 - 1.664 * 25, 0).toFixed(2), "20.00");
  assert.equal(powerGrade(50 + 1.586 * 10.5, 5).toFixed(2), "80.00");
  assert.equal(powerGrade(50 + 0.754 * 10.5, 10).toFixed(2), "66.67");
  assert.throws(() => powerGrade(NaN, 1));
});
const sample = (id: string): AwardEvidence => ({
  id,
  standing: 1,
  performance: 70,
  defense: [5, 3],
  goalieWeeks: [60, 80],
  goalieSeason: [3, 4],
  bad: 2,
  alternatives: 5,
  missed: 2,
  starts: 30,
  openingRoster: 0,
  additionsImpact: 10,
  draft: 65,
});
void test("award evidence is order-independent, ties are equal and an absent draft is ineligible", () => {
  const a = sample("a"),
    b = { ...sample("b"), draft: null };
  const scores = teamAwardCandidates([a, b]);
  assert.deepEqual(scores, [...teamAwardCandidates([b, a])].reverse());
  assert.equal(scores[0]?.hart, scores[1]?.hart);
  assert.equal(scores[1]?.calder, null);
  assert.equal(percentile([5, 5], 5), 50);
  assert.throws(() => teamAwardCandidates([a, a]));
  assert.throws(() => teamAwardCandidates([a, { ...b, goalieWeeks: [] }]));
});
void test("Jack Adams halves the opening advantage and preserves tied adjusted gains", () => {
  for (const n of [12, 14, 16]) {
    const teams = Array.from({ length: n }, (_, i) => ({
      ...sample(String(i)),
      // Each pair starts tied. One finishes in each half of the league.
      openingRoster: i % (n / 2),
      performance: i,
      bad: i,
      alternatives: 3 * i,
    }));
    const scores = teamAwardCandidates(teams);
    for (const [i, score] of scores.entries()) {
      assert.equal(score.evidence.above, i < n / 2 ? 25 : 75);
      assert.equal(score.evidence.decisions, 50);
    }
    assert.deepEqual(scores, teamAwardCandidates(teams.reverse()).reverse());
  }
});

void test("defense, goalie forfeits, lineup misses and pickups affect the relevant races", () => {
  const a = sample("a"),
    b = {
      ...sample("b"),
      defense: [6, 4],
      goalieWeeks: [0, 80],
      missed: 4,
      additionsImpact: 9,
    };
  const scores = teamAwardCandidates([a, b]);
  const x = scores[0]!,
    y = scores[1]!;
  assert(
    x.norris < y.norris &&
      x.vezina > y.vezina &&
      x.jackAdams > y.jackAdams &&
      x.GMOY > y.GMOY,
  );
  assert.equal(x.hart, y.hart);
});
void test("GM weights acquisitions, draft, production and standings 56/17/17/10", () => {
  const [a, b] = teamAwardCandidates([
    { ...sample("a"), additionsImpact: 20, draft: 0 },
    { ...sample("b"), additionsImpact: 10, draft: 100 },
  ]);
  assert.equal(a!.GMOY.toFixed(2), "55.50");
  assert.equal(b!.GMOY.toFixed(2), "44.50");
  const [leader] = teamAwardCandidates([
    { ...sample("a"), performance: 80, standing: 2 },
    sample("b"),
  ]);
  assert.equal(leader!.GMOY.toFixed(2), "54.30");
});
void test("draft comparisons use pick order and refuse duplicate slots", () => {
  const picks = [
    { pick: 1, total: 3, retained: 1 },
    { pick: 8, total: 6, retained: 2 },
  ];
  assert.deepEqual(draftMerit(picks, 2), draftMerit([...picks].reverse(), 2));
  assert.throws(() => draftMerit([...picks, picks[0]!], 2));
});
void test("historical and future previews reward stronger teams while the migration week stays frozen", () => {
  const preview = (home: number, away: number, date = "2027-01-04") =>
    matchupMerit(home, away, 55, undefined, date).pre;
  assert.equal(preview(90, 50, "2026-12-28"), 64.75);
  assert.equal(preview(90, 50, "2026-12-21"), 65.25);
  assert.equal(preview(90, 50, "2015-03-23"), 65.25);
  assert.equal(preview(90, 50), 65.25);
  for (let home = 0; home <= 100; home++) {
    for (let away = 0; away <= 100; away++) {
      assert.equal(preview(home, away), preview(away, home));
      if (home < 100) assert(preview(home + 1, away) > preview(home, away));
    }
  }
});

void test("matchup preview never changes when actual results arrive", () => {
  const { pre } = matchupMerit(80, 50, 55);
  const close = matchupMerit(50, 80, 55, {
    homeGrade: 90,
    awayGrade: 75,
    margin: 1,
    categories: 10,
  });
  assert.equal(pre, close.pre);
  assert(
    close.grade >
      matchupMerit(50, 80, 55, {
        homeGrade: 90,
        awayGrade: 75,
        margin: 5,
        categories: 10,
      }).grade,
  );
  assert.equal(matchupMerit(80, 50, 55).realized, null);
});

void test("a cold start uses only the opening forecast and equal inputs remain tied", () => {
  const a = {
    id: "a",
    openingRoster: 1,
    ownerScore: 0,
    impact: [],
    expectedCategoryPoints: null,
  };
  const b = { ...a, id: "b", openingRoster: -1, expectedCategoryPoints: 7 };
  const opening = projectTeamPower([a, b])[0]!;
  assert.equal(opening.index, 75);
  assert.equal(opening.grade, powerGrade(75, 0));
  assert(opening.percentile > 80 && opening.grade < 80);
  assert.equal(projectTeamPower([a, { ...a, id: "b" }])[1]?.index, 50);
  assert.throws(() => projectTeamPower([a, { ...b, impact: [1] }]));
});
void test("four-week decay and neutral missing talent work without stored matchup scores", () => {
  const a = {
    id: "a",
    openingRoster: 0,
    ownerScore: 0,
    impact: [2, 0, 0, 0, 0],
    expectedCategoryPoints: null,
  };
  const b = { ...a, id: "b", impact: [0, 0, 0, 0, 1] };
  const c = { ...b, id: "c", impact: [0, 0, 0, 0, 2] };
  const rows = projectTeamPower([a, b, c]);
  assert.equal(rows[0]?.index, rows[1]?.index);
  assert(rows[2]!.grade > rows[0]!.grade);
});

void test("a playoff bye adds no evidence or preseason decay", () => {
  const a = {
    id: "a",
    openingRoster: 1,
    ownerScore: 0,
    impact: [1],
    expectedCategoryPoints: 4,
  };
  const b = { ...a, id: "b", openingRoster: 0, impact: [0] };
  const before = projectTeamPower([a, b]);
  const after = projectTeamPower([
    { ...a, impact: [1, null] },
    { ...b, impact: [0, null] },
  ]);
  assert.deepEqual(before, after);
});

import test from "node:test";
import assert from "node:assert/strict";
import { juniorUpdates, juniorTournament } from "./junior-tournament";
import type { InternationalGame } from "../../types/international";
import { juniorStarts } from "./world-junior-schedule";
const event = {
  league: { slug: "wjhc" },
  game_date: new Date(juniorStarts[0]!.start).toISOString(),
  home_team: { abbreviation: "CZE" },
  away_team: { abbreviation: "NOR" },
  status: "in_progress",
  box_score: {
    score: { home: { score: 2 }, away: { score: 1 } },
    progress: { status: "in_progress", clock_label: "10:10 2nd" },
  },
};
const final: InternationalGame = {
  id: "g",
  sourceRow: 1469,
  year: 2027,
  phase: "group",
  teamA: { team: "Czechia", score: 3, result: "W", points: 2 },
  teamB: { team: "Norway", score: 2, result: "L", points: 1 },
  note: null,
  ot: "OT",
};
void test("29 fixtures and ten games per group, live scores never change points", () => {
  const updates = juniorUpdates([
    event,
    { ...event, league: { slug: "other" } },
    { ...event, game_date: "2025-12-26" },
    { ...event, status: "final" },
  ]);
  assert.equal(updates.length, 1);
  const t = juniorTournament([], updates);
  assert.equal(t.games.length, 29);
  assert.deepEqual(
    t.pools.map((p) => p.games.length),
    [10, 10],
  );
  assert.equal(t.games[0]?.clock, "10:10 2nd");
  assert.deepEqual(t.games[0]?.scores, [2, 1]);
  assert.ok(t.pools.every((p) => p.rows.every((r) => !r.gp && !r.points)));
});
void test("saved finals override stale live updates and OT splits points", () => {
  const t = juniorTournament([final, final], juniorUpdates([event]));
  assert.equal(t.finished, 1);
  assert.equal(t.games[0]?.clock, undefined);
  assert.deepEqual(t.games[0]?.scores, [3, 2]);
  assert.deepEqual(
    t.pools[1]!.rows.slice(0, 2).map((r) => [r.team, r.points, r.ow, r.ol]),
    [
      ["Czechia", 2, 1, 0],
      ["Norway", 1, 0, 1],
    ],
  );
});
void test("semifinal winners and losers advance without changing group totals", () => {
  const t = juniorTournament(
    [
      { ...final, sourceRow: 1494, phase: "semi" },
      {
        ...final,
        sourceRow: 1495,
        phase: "semi",
        teamA: { ...final.teamA, team: "Finland" },
        teamB: { ...final.teamB, team: "Sweden" },
      },
    ],
    [],
  );
  assert.equal(t.games[28]?.home, "Czechia");
  assert.equal(t.games[28]?.away, "Finland");
  assert.equal(t.games[27]?.away, "Sweden");
  assert.ok(t.pools.every((p) => p.rows.every((r) => !r.gp)));
});

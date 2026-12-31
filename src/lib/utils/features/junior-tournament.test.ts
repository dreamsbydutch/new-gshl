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

function groupGame(
  sourceRow: number,
  teamA: string,
  scoreA: number,
  teamB: string,
  scoreB: number,
  ot: "OT" | "SO" | null = null,
): InternationalGame {
  const aWon = scoreA > scoreB;
  return {
    id: `g-${sourceRow}`,
    sourceRow,
    year: 2027,
    phase: "group",
    teamA: {
      team: teamA,
      score: scoreA,
      result: aWon ? "W" : "L",
      points: aWon ? (ot ? 2 : 3) : ot ? 1 : 0,
    },
    teamB: {
      team: teamB,
      score: scoreB,
      result: aWon ? "L" : "W",
      points: aWon ? (ot ? 1 : 0) : ot ? 2 : 3,
    },
    note: null,
    ot,
  };
}

void test("calculates 3-point outlooks and populates locked relegation game before prelims finish", () => {
  const finals17: InternationalGame[] = [
    groupGame(1469, "Czechia", 8, "Norway", 3),
    groupGame(1470, "Sweden", 2, "Finland", 5),
    groupGame(1471, "Canada", 7, "Switzerland", 3),
    groupGame(1472, "USA", 6, "Germany", 3),
    groupGame(1473, "Latvia", 1, "Czechia", 4),
    groupGame(1474, "Slovakia", 2, "Sweden", 5),
    groupGame(1475, "Switzerland", 3, "Norway", 2, "OT"),
    groupGame(1476, "Germany", 2, "Finland", 5),
    groupGame(1477, "Slovakia", 3, "USA", 4),
    groupGame(1478, "Canada", 8, "Latvia", 1),
    groupGame(1479, "Switzerland", 1, "Czechia", 4),
    groupGame(1480, "Finland", 1, "USA", 2, "OT"),
    groupGame(1481, "Norway", 1, "Canada", 7),
    groupGame(1482, "Sweden", 2, "Germany", 1),
    groupGame(1483, "Norway", 2, "Latvia", 3),
    groupGame(1484, "Germany", 2, "Slovakia", 3, "OT"),
    groupGame(1485, "Latvia", 3, "Switzerland", 7),
  ];
  const t = juniorTournament(finals17, []);
  const [groupA, groupB] = t.pools;
  const byTeamA = new Map(groupA!.rows.map((r) => [r.team, r]));
  const byTeamB = new Map(groupB!.rows.map((r) => [r.team, r]));

  assert.equal(t.games[20]?.home, "Germany");
  assert.equal(t.games[20]?.away, "Norway");

  assert.deepEqual(
    [byTeamA.get("USA")?.minRank, byTeamA.get("USA")?.maxRank, byTeamA.get("USA")?.status],
    [1, 3, "clinched"],
  );
  assert.deepEqual(
    [byTeamA.get("Finland")?.minRank, byTeamA.get("Finland")?.maxRank, byTeamA.get("Finland")?.status],
    [1, 3, "clinched"],
  );
  assert.deepEqual(
    [byTeamA.get("Sweden")?.minRank, byTeamA.get("Sweden")?.maxRank, byTeamA.get("Sweden")?.status],
    [1, 3, "clinched"],
  );
  assert.deepEqual(
    [byTeamA.get("Slovakia")?.minRank, byTeamA.get("Slovakia")?.maxRank, byTeamA.get("Slovakia")?.status],
    [4, 4, "clinched"],
  );
  assert.deepEqual(
    [byTeamA.get("Germany")?.minRank, byTeamA.get("Germany")?.maxRank, byTeamA.get("Germany")?.status],
    [5, 5, "relegation"],
  );

  assert.deepEqual(
    [byTeamB.get("Canada")?.minRank, byTeamB.get("Canada")?.maxRank, byTeamB.get("Canada")?.status],
    [1, 2, "clinched"],
  );
  assert.deepEqual(
    [byTeamB.get("Czechia")?.minRank, byTeamB.get("Czechia")?.maxRank, byTeamB.get("Czechia")?.status],
    [1, 2, "clinched"],
  );
  assert.deepEqual(
    [byTeamB.get("Switzerland")?.minRank, byTeamB.get("Switzerland")?.maxRank, byTeamB.get("Switzerland")?.status],
    [3, 3, "clinched"],
  );
  assert.deepEqual(
    [byTeamB.get("Latvia")?.minRank, byTeamB.get("Latvia")?.maxRank, byTeamB.get("Latvia")?.status],
    [4, 4, "clinched"],
  );
  assert.deepEqual(
    [byTeamB.get("Norway")?.minRank, byTeamB.get("Norway")?.maxRank, byTeamB.get("Norway")?.status],
    [5, 5, "relegation"],
  );

  const qf4A = t.crossover.find((m) => m.seedA === "4A");
  assert.equal(qf4A?.teamA, "Slovakia");
  assert.equal(qf4A?.lockedA, true);
  assert.equal(qf4A?.lockedB, false);
});

void test("3-0-0 start clinches top 3 early while partial relegation lock fills one side", () => {
  const earlyFinals: InternationalGame[] = [
    groupGame(1469, "Czechia", 5, "Norway", 1),
    groupGame(1473, "Latvia", 1, "Czechia", 4),
    groupGame(1479, "Switzerland", 1, "Czechia", 4),
  ];
  const t = juniorTournament(earlyFinals, []);
  const cze = t.pools[1]!.rows.find((r) => r.team === "Czechia");
  assert.equal(cze?.status, "clinched");
  assert.equal(cze?.maxRank, 3);
  assert.equal(t.games[20]?.home, undefined);
  assert.equal(t.games[20]?.away, undefined);

  const groupBLockedOnly: InternationalGame[] = [
    groupGame(1469, "Czechia", 8, "Norway", 3),
    groupGame(1471, "Canada", 7, "Switzerland", 3),
    groupGame(1473, "Latvia", 1, "Czechia", 4),
    groupGame(1475, "Switzerland", 3, "Norway", 2, "OT"),
    groupGame(1478, "Canada", 8, "Latvia", 1),
    groupGame(1479, "Switzerland", 1, "Czechia", 4),
    groupGame(1481, "Norway", 1, "Canada", 7),
    groupGame(1483, "Norway", 2, "Latvia", 3),
    groupGame(1485, "Latvia", 3, "Switzerland", 7),
  ];
  const partial = juniorTournament(groupBLockedOnly, []);
  assert.equal(partial.games[20]?.home, undefined);
  assert.equal(partial.games[20]?.away, "Norway");
});

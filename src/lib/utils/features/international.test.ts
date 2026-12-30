import assert from "node:assert/strict";
import test from "node:test";
import type { InternationalGame } from "../../types/international";
import { filterGames, teamRecords, edition, medalTable } from "./international";

const final: InternationalGame = {
  id: "final",
  year: 2026,
  phase: "gold",
  ot: "OT",
  note: null,
  teamA: { team: "Canada", score: 1, result: "L", points: 1 },
  teamB: { team: "USA", score: 2, result: "W", points: 2 },
};
const tie: InternationalGame = {
  ...final,
  id: "tie",
  year: 1972,
  phase: "summit",
  ot: null,
  teamA: { team: "Canada", score: 4, result: "T", points: 2 },
  teamB: { team: "Russia", score: 4, result: "T", points: 2 },
};

void test("filters match either side without changing the original order", () => {
  const games = Object.freeze([final, tie]);
  assert.deepEqual(filterGames(games, "", "", "USA", "Canada"), [final]);
  assert.deepEqual(filterGames(games, "1972", "summit", "Canada", ""), [tie]);
  assert.deepEqual(filterGames(games, "2026", "gold", "Russia", ""), []);
  assert.deepEqual(filterGames(games, "", "", "", ""), games);
});
void test("records retain archive points for ties and overtime losses", () => {
  const rows = teamRecords([final, tie]);
  assert.deepEqual(rows[0], {
    team: "Canada",
    gp: 2,
    wins: 0,
    losses: 1,
    ties: 1,
    gf: 5,
    ga: 6,
    diff: -1,
    points: 3,
    winPct: 0,
  });
  assert.equal(teamRecords([final, tie], "wins")[0]?.team, "USA");
  assert.equal(rows.find((r) => r.team === "Russia")?.points, 2);
  assert.deepEqual(teamRecords([]), []);
});
void test("identical results in a series count as separate games", () => {
  assert.equal(teamRecords([final, { ...final, id: "second" }])[0]?.wins, 2);
  assert.equal(edition("best-on-best", 1996), "1996 World Cup");
  assert.equal(edition("world-juniors", 1996), "1996 World Juniors");
});

void test("a series awards one podium only after a second win", () => {
  const win = { ...final, year: 1996 };
  const loss = {
    ...win,
    id: "loss",
    teamA: { ...win.teamA, result: "W" as const, score: 3 },
    teamB: { ...win.teamB, result: "L" as const },
  };
  assert.deepEqual(medalTable("best-on-best", [win, loss, tie]), []);
  assert.deepEqual(
    medalTable(
      "best-on-best",
      Object.freeze([win, loss, { ...win, id: "second" }, tie]),
    ),
    [
      { team: "USA", gold: [1996], silver: [], bronze: [] },
      { team: "Canada", gold: [], silver: [1996], bronze: [] },
    ],
  );
});

void test("early junior podiums are counted once per archived year, independent of senior results", () => {
  const junior = { ...tie, year: 1987, phase: "group" };
  const rows = medalTable("world-juniors", [junior, junior]);
  assert.deepEqual(
    rows.map((r) => r.team),
    ["Finland", "Czechia", "Sweden"],
  );
  assert.deepEqual(rows[0]?.gold, [1987]);
  assert.deepEqual(medalTable("best-on-best", [junior]), []);
});

void test("medal years are newest first and gold ranks ahead of multiple silvers", () => {
  const bronze = {
    ...final,
    phase: "bronze",
    teamA: { ...final.teamA, team: "France" },
    teamB: { ...final.teamB, team: "Finland" },
  };
  const rows = medalTable("world-juniors", [
    { ...final, year: 2025, teamB: { ...final.teamB, team: "Sweden" } },
    final,
    bronze,
  ]);
  assert.deepEqual(
    rows.map((r) => r.team),
    ["Sweden", "USA", "Canada", "Finland"],
  );
  assert.deepEqual(rows[2]?.silver, [2026, 2025]);
  assert.deepEqual(rows[3]?.bronze, [2026]);
});

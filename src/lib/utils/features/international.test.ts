import assert from "node:assert/strict";
import test from "node:test";
import type { InternationalGame } from "../../types/international";
import {
  competitionGames,
  archiveKeys,
  parseCompetition,
  filterGames,
  teamRecords,
  edition,
  editionView,
  medalTable,
  recordGrid,
  historyFinishes,
  tournamentHistory,
  tournamentGroups,
  playerTournamentHistory,
} from "./international";

void test("player history keeps same-year tournaments distinct and counts only confirmed play", () => {
  const cup = {
    competition: "best-on-best",
    year: 2016,
    team: "North America",
    status: "played",
    gamesPlayed: 3,
  } as const;
  const groups = playerTournamentHistory(
    Object.freeze([
      cup,
      {
        ...cup,
        competition: "world-championship",
        team: "Canada",
        gamesPlayed: 10,
      },
      { ...cup, year: 2025, team: "Canada", status: "rostered" },
      {
        ...cup,
        year: 2026,
        team: "Canada",
        status: "didNotPlay",
        gamesPlayed: 0,
      },
      { ...cup, year: 2022, team: "Canada" },
      {
        ...cup,
        year: 2015,
        team: "Canada",
        competition: "world-juniors",
        gpDisputed: true,
      },
      {
        ...cup,
        year: 2013,
        team: "Canada",
        competition: "u18",
        gamesPlayed: undefined,
        minimumGamesPlayed: 2,
      },
    ]),
  );
  assert.deepEqual(
    groups.map((g) => g.played),
    [1, 3],
  );
  assert.deepEqual(
    groups[0]?.rows.map((r) => [r.tournament, r.team, r.games]),
    [
      ["Men’s Olympics", "Canada", "Did not play"],
      ["4 Nations Face-Off", "Canada", "Roster only"],
      ["World Cup of Hockey", "North America", "3"],
    ],
  );
  assert.deepEqual(
    groups[1]?.rows.map((r) => r.games),
    ["10", "Played", "2+"],
  );
  assert.deepEqual(playerTournamentHistory([]), []);
});

void test("only the five Best-on-Best events share an archive", () => {
  const [best, championships] = tournamentGroups;
  assert.deepEqual(best.events, [
    "olympics",
    "world-cup",
    "four-nations",
    "canada-cup",
    "summit-series",
  ]);
  assert.deepEqual(championships.events, [
    "u18",
    "world-juniors",
    "world-championship",
  ]);
  for (const event of best.events)
    assert.deepEqual(archiveKeys(event), ["best-on-best"]);
  for (const event of championships.events)
    assert.deepEqual(archiveKeys(event), [event]);
});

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

void test("comparison records use the selected team's perspective and preserve group totals", () => {
  const game = { ...final, teamB: { ...final.teamB, team: "Germany" } };
  const { rows } = recordGrid([game, tie], "Canada", true);
  const germany = rows.find((r) => r.team === "Germany")!;
  assert.deepEqual(germany.cells[0], [0, 1, 0, 1, 2]);
  assert.deepEqual(germany.cells[2], [1, 0, 0, 2, 1]);
  assert.deepEqual(
    rows.find((r) => r.team === "Big Six")?.cells[1],
    [0, 1, 2, 5, 9, 10],
  );
  assert.deepEqual(
    recordGrid([game], "Germany", false).rows[0]?.cells[0],
    [1, 0, 0, 2, 1],
  );
});
void test("Summit Series wins exclude exhibitions and ties do not determine a winner", () => {
  const win = {
    ...tie,
    teamA: { ...final.teamB, team: "Canada" },
    teamB: { ...final.teamA, team: "Russia" },
  };
  const exhibition = { ...win, teamB: { ...win.teamB, team: "Sweden" } };
  const [row] = tournamentHistory("best-on-best", [tie, win, exhibition]);
  assert.deepEqual(
    row?.cells.flat().map((t) => t.label),
    ["Canada (1)", "Russia (0)", "Sweden"],
  );
  assert.deepEqual(tournamentHistory("best-on-best", [tie])[0]?.cells[0], []);
});
void test("semifinal losses without a bronze game remain unranked", () => {
  const semi = {
    ...final,
    phase: "semi",
    teamA: { ...final.teamA, team: "Sweden" },
  };
  const [row] = tournamentHistory("best-on-best", [semi, final]);
  assert.deepEqual(row?.cells[2], []);
  assert.equal(row?.cells[4]?.[0]?.team, "Sweden");
  assert.equal(row?.count, 3);
});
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

void test("the same year can host distinct competitions without duplicating senior results", () => {
  const archive = {
    "best-on-best": [tie, final],
    u18: [{ ...final, id: "junior" }],
  };
  assert.deepEqual(
    competitionGames("olympics", archive)?.map((g) => g.id),
    ["final"],
  );
  assert.deepEqual(competitionGames("best-on-best", archive), [final, tie]);
  assert.deepEqual(competitionGames("summit-series", archive), [tie]);
  assert.deepEqual(
    competitionGames("u18", archive)?.map((g) => g.id),
    ["junior"],
  );
  assert.equal(competitionGames("world-championship", archive), undefined);
  assert.equal(parseCompetition("constructor"), undefined);
  assert.equal(parseCompetition("four-nations"), "four-nations");
  assert.equal(
    edition("world-championship", 1972),
    "1972 Men’s World Championship",
  );
});

void test("Olympic records and medals only include NHL participation years", () => {
  const years = [1998, 2002, 2006, 2010, 2014, 2026];
  const archive = {
    "best-on-best": [...years, 1994, 2018, 2022].map((year) => ({
      ...final,
      year,
    })),
  };
  assert.deepEqual(archiveKeys("olympics"), ["best-on-best"]);
  for (const competition of ["olympics", "best-on-best"] as const) {
    const games = competitionGames(competition, archive) ?? [];
    assert.deepEqual(
      games.map((g) => g.year),
      [...years].reverse(),
    );
    assert.deepEqual(
      medalTable(competition, games)[0]?.gold,
      [...years].reverse(),
    );
  }
});

void test("standings podiums and series winners are scoped to their edition", () => {
  const game = {
    ...tie,
    phase: "group",
    teamA: { ...tie.teamA, team: "Czechia" },
    podium: ["Czechia", "Russia", "Sweden"],
  };
  assert.equal(
    tournamentHistory("world-championship", [game])[0]?.cells[0]?.[0]?.team,
    "Czechia",
  );
  assert.deepEqual(medalTable("world-cup", [{ ...final, year: 1996 }]), []);
  assert.equal(
    medalTable("canada-cup", [
      { ...final, year: 1984 },
      { ...final, year: 1984, id: "second" },
    ])[0]?.team,
    "USA",
  );
});

void test("World Juniors history omits semi/1st-rd exits and separates relegation winner and relegated", () => {
  assert.deepEqual(historyFinishes("world-juniors"), [
    "Champion",
    "Runner-up",
    "Third",
    "Fourth",
    "QF / Group exits",
    "Relegation winner",
    "Relegated",
  ]);
  const game = (
    id: string,
    year: number,
    phase: string,
    a: string,
    sa: number,
    pa: number,
    b: string,
    sb: number,
    pb: number,
    sourceRow = 1,
  ) => ({
    ...final,
    id,
    year,
    phase,
    sourceRow,
    teamA: { team: a, score: sa, result: sa > sb ? ("W" as const) : ("L" as const), points: pa },
    teamB: { team: b, score: sb, result: sb > sa ? ("W" as const) : ("L" as const), points: pb },
  });
  const rows2026 = tournamentHistory("world-juniors", [
    game("g", 2026, "gold", "Sweden", 4, 3, "Czechia", 2, 0),
    game("b", 2026, "bronze", "Canada", 6, 3, "Finland", 3, 0),
    game("q1", 2026, "quarter", "Sweden", 6, 3, "Latvia", 3, 0),
    game("r", 2026, "relegation", "Germany", 8, 3, "Denmark", 4, 0),
  ]);
  assert.deepEqual(
    rows2026[0]?.cells.map((c) => c.map((t) => t.team)),
    [
      ["Sweden"],
      ["Czechia"],
      ["Canada"],
      ["Finland"],
      ["Latvia"],
      ["Germany"],
      ["Denmark"],
    ],
  );
  // 2012 4-team relegation round: Latvia beat Denmark in OT so Latvia survives on H2H despite worse GD.
  const rows2012 = tournamentHistory("world-juniors", [
    game("c1", 2012, "group", "Switzerland", 5, 3, "Latvia", 3, 0, 1),
    game("c2", 2012, "group", "USA", 11, 3, "Denmark", 3, 0, 2),
    game("r1", 2012, "relegation", "Switzerland", 4, 2, "Denmark", 3, 1, 3),
    game("r2", 2012, "relegation", "USA", 12, 3, "Latvia", 2, 0, 4),
    game("r3", 2012, "relegation", "Latvia", 2, 2, "Denmark", 1, 1, 5),
    game("r4", 2012, "relegation", "Switzerland", 1, 0, "USA", 2, 3, 6),
  ]);
  assert.deepEqual(
    rows2012[0]?.cells[5]?.map((t) => t.team),
    ["USA", "Switzerland", "Latvia"],
  );
  assert.deepEqual(
    rows2012[0]?.cells[6]?.map((t) => t.team),
    ["Denmark"],
  );
  // 1992 single-group round robin: Switzerland finished last on H2H vs Germany and was relegated;
  // non-podium, non-relegated teams go into QF / Group exits.
  const rows1992 = tournamentHistory("world-juniors", [
    game("g1", 1992, "group", "Russia", 5, 3, "Sweden", 2, 0, 1),
    game("g2", 1992, "group", "Sweden", 4, 3, "USA", 2, 0, 2),
    game("g3", 1992, "group", "USA", 4, 3, "Finland", 2, 0, 3),
    game("g4", 1992, "group", "Finland", 5, 3, "Germany", 1, 0, 4),
    game("g5", 1992, "group", "Finland", 5, 3, "Switzerland", 1, 0, 5),
    game("g6", 1992, "group", "Canada", 8, 3, "Germany", 1, 0, 6),
    game("g7", 1992, "group", "Canada", 4, 3, "Finland", 2, 0, 7),
    game("g8", 1992, "group", "Germany", 6, 3, "Switzerland", 2, 0, 8),
    game("g9", 1992, "group", "Switzerland", 5, 3, "Canada", 4, 0, 9),
  ]);
  assert.deepEqual(
    rows1992[0]?.cells[4]?.map((t) => t.team),
    ["Canada", "Finland", "Germany"],
  );
  assert.deepEqual(rows1992[0]?.cells[5], []);
  assert.deepEqual(
    rows1992[0]?.cells[6]?.map((t) => t.team),
    ["Switzerland"],
  );
  // 2021 COVID tournament (no relegation): group-stage exits join QF exits; Relegated stays empty.
  const rows2021 = tournamentHistory("world-juniors", [
    game("g", 2021, "gold", "USA", 2, 3, "Canada", 0, 0),
    game("b", 2021, "bronze", "Finland", 4, 3, "Russia", 1, 0),
    game("q", 2021, "quarter", "Canada", 3, 3, "Czechia", 0, 0),
    game("gr", 2021, "group", "Canada", 10, 3, "Austria", 0, 0),
  ]);
  assert.deepEqual(
    rows2021[0]?.cells[4]?.map((t) => t.team),
    ["Czechia", "Austria"],
  );
  assert.deepEqual(rows2021[0]?.cells[6], []);
  // 1979 championship round: 4th team in championship phase goes to Fourth, not QF / Group exits.
  const rows1979 = tournamentHistory("world-juniors", [
    game("ch1", 1979, "championship", "Russia", 5, 3, "Czechia", 2, 0),
    game("ch2", 1979, "championship", "Sweden", 4, 3, "Finland", 2, 0),
    game("rel1", 1979, "relegation", "Canada", 6, 3, "Norway", 1, 0),
    game("rel2", 1979, "relegation", "USA", 5, 3, "Germany", 2, 0),
    game("rel3", 1979, "relegation", "Germany", 4, 3, "Norway", 1, 0),
  ]);
  assert.deepEqual(
    rows1979[0]?.cells[3]?.map((t) => t.team),
    ["Finland"],
  );
  assert.deepEqual(rows1979[0]?.cells[4], []);
  assert.deepEqual(
    rows1979[0]?.cells[6]?.map((t) => t.team),
    ["Norway"],
  );
});

void test("World Championship, U18 and Best-on-Best history tables omit Other teams", () => {
  assert.deepEqual(historyFinishes("u18"), historyFinishes("world-juniors"));
  assert.deepEqual(historyFinishes("world-championship"), [
    "Champion",
    "Runner-up",
    "Third",
    "Fourth",
    "Quarterfinal exits",
    "Group exits",
    "Relegation winner",
    "Relegated",
  ]);
  assert.deepEqual(historyFinishes("best-on-best"), [
    "Champion",
    "Runner-up",
    "Third",
    "Fourth",
    "Semifinal exits",
    "Quarterfinal exits",
    "Group / 1st rd exits",
  ]);
  const g = (
    id: string,
    year: number,
    phase: string,
    a: string,
    sa: number,
    pa: number,
    b: string,
    sb: number,
    pb: number,
  ) => ({
    ...final,
    id,
    year,
    phase,
    teamA: { team: a, score: sa, result: sa > sb ? ("W" as const) : ("L" as const), points: pa },
    teamB: { team: b, score: sb, result: sb > sa ? ("W" as const) : ("L" as const), points: pb },
  });
  // World Championship 2025: 2 groups -> last in each group relegated, others in Group exits.
  const wc2025 = tournamentHistory("world-championship", [
    g("ga1", 2025, "group", "Sweden", 5, 3, "Austria", 2, 0),
    g("ga2", 2025, "group", "Austria", 4, 3, "France", 1, 0),
    g("gb1", 2025, "group", "USA", 5, 3, "Norway", 2, 0),
    g("gb2", 2025, "group", "Norway", 4, 3, "Kazakhstan", 1, 0),
    g("q1", 2025, "quarter", "USA", 4, 3, "Finland", 1, 0),
    g("b", 2025, "bronze", "Sweden", 3, 3, "Denmark", 1, 0),
    g("f", 2025, "gold", "USA", 1, 3, "Switzerland", 0, 0),
  ]);
  assert.deepEqual(
    wc2025[0]?.cells.map((c) => c.map((t) => t.team)),
    [
      ["USA"],
      ["Switzerland"],
      ["Sweden"],
      ["Denmark"],
      ["Finland"],
      ["Austria", "Norway"],
      [],
      ["France", "Kazakhstan"],
    ],
  );
  // Best-on-Best 2025 (4 Nations): non-finalists go to Group / 1st rd exits.
  const bob2025 = tournamentHistory("best-on-best", [
    g("g1", 2025, "group", "Canada", 4, 3, "Sweden", 3, 0),
    g("g2", 2025, "group", "USA", 6, 3, "Finland", 1, 0),
    g("f", 2025, "gold", "Canada", 3, 3, "USA", 2, 0),
  ]);
  assert.deepEqual(
    bob2025[0]?.cells.map((c) => c.map((t) => t.team)),
    [["Canada"], ["USA"], [], [], [], [], ["Finland", "Sweden"]],
  );
});

void test("editionView splits groups, carryover relegation standings, and playoff rounds", () => {
  const g = (
    id: string,
    phase: string,
    a: string,
    sa: number,
    pa: number,
    b: string,
    sb: number,
    pb: number,
    sourceRow: number,
  ) => ({
    ...final,
    id,
    year: 2008,
    phase,
    sourceRow,
    teamA: { team: a, score: sa, result: sa > sb ? ("W" as const) : ("L" as const), points: pa },
    teamB: { team: b, score: sb, result: sb > sa ? ("W" as const) : ("L" as const), points: pb },
  });
  const layout = editionView([
    g("a1", "group", "Sweden", 4, 3, "Slovakia", 3, 0, 1),
    g("a2", "group", "Denmark", 3, 0, "Slovakia", 4, 3, 2),
    g("b1", "group", "USA", 5, 3, "Kazakhstan", 1, 0, 3),
    g("b2", "group", "Switzerland", 1, 0, "Kazakhstan", 3, 3, 4),
    g("r1", "relegation", "Slovakia", 5, 3, "Switzerland", 2, 0, 5),
    g("r2", "relegation", "Kazakhstan", 6, 3, "Denmark", 3, 0, 6),
    g("r3", "relegation", "Switzerland", 5, 3, "Denmark", 2, 0, 7),
    g("r4", "relegation", "Slovakia", 8, 3, "Kazakhstan", 0, 0, 8),
    g("q1", "quarter", "Canada", 4, 3, "Finland", 2, 0, 9),
    g("f5", "fifth", "Czechia", 5, 3, "Finland", 1, 0, 10),
    g("s1", "semi", "USA", 1, 0, "Canada", 4, 3, 11),
    g("br", "bronze", "USA", 2, 0, "Russia", 4, 3, 12),
    g("go", "gold", "Sweden", 2, 1, "Canada", 3, 2, 13),
  ]);
  assert.equal(layout.groups.length, 2);
  assert.equal(layout.groups[0]?.name, "Group A");
  assert.equal(layout.groups[1]?.name, "Group B");
  assert.deepEqual(
    layout.relegation?.rows.map((r) => [r.team, r.points]),
    [
      ["Slovakia", 9],
      ["Kazakhstan", 6],
      ["Switzerland", 3],
      ["Denmark", 0],
    ],
  );
  assert.equal(layout.playoffs?.quarters.length, 1);
  assert.equal(layout.playoffs?.semis.length, 1);
  assert.equal(layout.playoffs?.medals[0]?.phase, "gold");
  assert.equal(layout.playoffs?.medals[1]?.phase, "bronze");
  assert.equal(layout.playoffs?.placement[0]?.phase, "fifth");
});

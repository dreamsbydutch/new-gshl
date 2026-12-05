import assert from "node:assert/strict";
import test from "node:test";
import {
  recentGameTotals,
  combinePlayerGameLogs,
  fillMissedPlayerGames,
  playerGameLogColumns,
} from "./player-game-log";

void test("game logs use the logged season's scoring categories in standard order", () => {
  const seasons = [
    { year: "2027", categories: ["SV%", "BLK", "W", "GAA", "G", "HIT"] },
    { year: 2026, categories: ["SO", "PIM", "+/-", "A"] },
  ];
  assert.deepEqual(
    playerGameLogColumns(20262027, seasons, false).map((c) => c.field),
    ["G", "HIT", "BLK"],
  );
  assert.deepEqual(
    playerGameLogColumns(20252026, seasons, false).map((c) => c.field),
    ["A", "PM", "PIM"],
  );
  assert.deepEqual(
    playerGameLogColumns(20262027, seasons, true).map((c) => [
      c.field,
      c.index,
      c.precision ?? 0,
    ]),
    [
      ["W", 0, 0],
      ["GAA", 2, 2],
      ["SVP", 5, 3],
    ],
  );
  assert.deepEqual(
    playerGameLogColumns(20252026, seasons, true).map((c) => c.field),
    ["SO"],
  );
  assert.deepEqual(playerGameLogColumns(20242025, seasons, false), []);
});
const game = (gameId: number, gameDate: string) => ({
  gameId,
  gameDate,
  teamAbbrev: "FLA",
  opponentAbbrev: "TOR",
  homeRoadFlag: "H",
  goals: 0,
});

void test("missed games follow inferred team periods and exclude future/preseason games", () => {
  const log = {
    seasonId: 20252026,
    gameLog: [
      game(10, "2025-10-10"),
      game(15, "2025-10-20"),
      { ...game(20, "2025-11-10"), teamAbbrev: "DAL" },
    ],
  };
  const scheduled = (
    id: number,
    gameDate: string,
    team = "FLA",
    gameState = "OFF",
    gameType = 2,
  ) => ({
    id,
    season: 20252026,
    gameDate,
    gameState,
    gameType,
    homeTeam: { abbrev: team },
    awayTeam: { abbrev: "TOR" },
  });
  const result = fillMissedPlayerGames(log, [
    {
      games: [
        scheduled(1, "2025-10-01"),
        scheduled(11, "2025-10-15"),
        scheduled(12, "2025-11-11"),
        scheduled(18, "2025-11-09", "DAL"),
        scheduled(21, "2025-11-11", "DAL"),
        scheduled(22, "2025-11-12", "DAL", "FUT"),
        scheduled(23, "2025-11-13", "DAL", "OFF", 1),
        scheduled(10, "2025-10-10"),
      ],
    },
  ]);
  assert.deepEqual(
    result.gameLog.map((row) => row.gameId),
    [20, 15, 11, 10],
  );
  assert.equal(
    result.gameLog.find((row) => row.gameId === 11)?.didNotPlay,
    true,
  );
  assert.equal(
    result.gameLog.find((row) => row.gameId === 11)?.goals,
    undefined,
  );
  assert.equal(result.gameLog.find((row) => row.gameId === 10)?.goals, 0);
  assert.equal(log.gameLog.length, 3);
});

void test("no appearances produce no inferred missed games", () => {
  const log = { seasonId: 20252026, gameLog: [] };
  const schedules = [
    {
      games: [
        {
          id: 1,
          season: 20252026,
          gameDate: "2025-10-01",
          gameState: "FINAL",
          gameType: 2,
          homeTeam: { abbrev: "TOR" },
          awayTeam: { abbrev: "FLA" },
        },
      ],
    },
  ];
  assert.equal(fillMissedPlayerGames(log, schedules).gameLog.length, 0);
});
void test("current-season game log combines phases, deduplicates and sorts newest first", () => {
  const regular = {
    seasonId: 20252026,
    gameLog: [game(1, "2025-10-01"), game(2, "2026-04-01")],
  };
  const playoffs = {
    seasonId: 20252026,
    gameLog: [game(3, "2026-05-01"), game(2, "2026-04-01")],
  };
  assert.deepEqual(
    combinePlayerGameLogs(regular, playoffs).gameLog.map((row) => row.gameId),
    [3, 2, 1],
  );
  assert.equal(regular.gameLog[0]?.gameId, 1);
  assert.equal(
    combinePlayerGameLogs(regular, { seasonId: 20252026 }).gameLog.length,
    2,
  );
  assert.throws(() => combinePlayerGameLogs(regular, { seasonId: 20242025 }));
});
void test("recent performance includes 14 or 28 calendar days and pools goalie workload", () => {
  const games = [
    {
      ...game(1, "2026-11-17"),
      goalsAgainst: 4,
      shotsAgainst: 20,
      toi: "60:00",
    },
    {
      ...game(2, "2026-11-30"),
      goalsAgainst: 1,
      shotsAgainst: 10,
      toi: "30:00",
    },
    {
      ...game(3, "2026-11-16"),
      goalsAgainst: 0,
      shotsAgainst: 10,
      toi: "10:00",
    },
    { ...game(4, "2026-11-29"), didNotPlay: true },
    game(5, "2026-12-01"),
    game(6, "2026-11-02"),
  ];
  const short = recentGameTotals(games, "2026-11-30", 14);
  assert.equal(short.GP, 2);
  assert.equal(recentGameTotals(games, "2026-11-30", 7).GP, 1);
  assert.equal(recentGameTotals(games, "2026-11-30", "season").GP, 4);
  assert.equal(short.SVP, 25 / 30);
  assert.equal(short.GAA, (5 * 60) / 90);
  assert.equal(short.HIT, null);
  assert.equal(recentGameTotals(games, "2026-11-30", 28).GP, 3);
  assert.equal(recentGameTotals([], "2026-11-30", 14).SVP, null);
});

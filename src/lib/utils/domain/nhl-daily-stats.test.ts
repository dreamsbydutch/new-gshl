import assert from "node:assert/strict";
import test from "node:test";
import {
  isPowerPlayGoal,
  powerPlayPoints,
  readNhlDailyStats,
  readNhlDate,
  reconcileGoalieCounts,
} from "./nhl-daily-stats";

type Payload = Record<string, unknown>;
const DATE = "2026-10-24";

function source(
  games: Payload[],
  change: { boxscore?: Payload; playByPlay?: Payload } = {},
) {
  const requests: string[] = [];
  const read = async (resource: string): Promise<unknown> => {
    requests.push(resource);
    if (resource.startsWith("schedule/"))
      return { gameWeek: [{ date: DATE, games }] };
    const id = Number(resource.split("/")[1]);
    const shared = { id, gameDate: DATE, gameType: 2 };
    return resource.endsWith("boxscore")
      ? {
          ...shared,
          season: 20262027,
          gameState: "OFF",
          awayTeam: { id: 14, abbrev: "TBL", score: 0 },
          homeTeam: { id: 28, abbrev: "SJS", score: 2 },
          playerByGameStats: {},
          ...change.boxscore,
        }
      : { ...shared, plays: [], ...change.playByPlay };
  };
  return { read, requests };
}

void test("only regular-season games reach the stat import", async () => {
  const { read, requests } = source(
    [1, 2, 3, 4].map((type) => ({ id: type, gameType: type })),
  );
  const day = await readNhlDate(read, DATE);
  assert.equal(day.gameCount, 1);
  assert.equal(day.teamGames.length, 2);
  assert.deepEqual(requests.slice(1).sort(), [
    "gamecenter/2/boxscore",
    "gamecenter/2/play-by-play",
  ]);
});

void test("postponed games keep their state and need no game feeds", async () => {
  const { read, requests } = source([
    { id: 1, gameType: 2, gameScheduleState: "PPD" },
  ]);
  const day = await readNhlDate(read, DATE);
  assert.deepEqual(
    day.teamGames.map((game) => game.gameScheduleState),
    ["PPD", "PPD"],
  );
  assert.equal(requests.length, 1);
});

void test("missing schedule coverage is not an empty completed slate", async () => {
  await assert.rejects(
    readNhlDate(async () => ({}), DATE),
    /Missing NHL schedule coverage/,
  );
  await assert.rejects(
    readNhlDate(source([{ id: 1 }]).read, DATE),
    /Missing NHL game type/,
  );
});

void test("a failed or stale game feed refuses the whole date", async () => {
  for (const feed of ["boxscore", "play-by-play"]) {
    const { read } = source([{ id: 2, gameType: 2 }]);
    await assert.rejects(
      readNhlDate((resource) => {
        if (resource.endsWith(feed)) throw new Error("unavailable");
        return read(resource);
      }, DATE),
      /refusing partial stats/,
    );
  }
  for (const wrong of [{ id: 1 }, { gameDate: "2026-10-23" }, { gameType: 3 }])
    for (const change of [{ boxscore: wrong }, { playByPlay: wrong }])
      await assert.rejects(
        readNhlDate(source([{ id: 2, gameType: 2 }], change).read, DATE),
        /refusing partial stats/,
      );
});

void test("players with no ice time are excluded", async () => {
  const { read } = source([{ id: 2, gameType: 2 }], {
    boxscore: {
      playerByGameStats: {
        awayTeam: {
          forwards: [{ playerId: 7, toi: "00:00", goals: 1 }],
          goalies: [{ playerId: 8, toi: "00:00", saves: 32, shotsAgainst: 34 }],
        },
      },
    },
  });
  assert.deepEqual((await readNhlDate(read, DATE)).players, []);
});

void test("skater and goalie lines use the stored stat format", async () => {
  const { read } = source([{ id: 2, gameType: 2 }], {
    boxscore: {
      playerByGameStats: {
        homeTeam: {
          forwards: [
            {
              playerId: 7,
              name: { default: "A. Player" },
              position: "L",
              toi: "16:21",
              goals: 1,
              assists: 0,
              points: 1,
              plusMinus: -1,
              powerPlayGoals: 1,
              sog: 3,
              hits: 0,
              blockedShots: 2,
              pim: null,
            },
          ],
          goalies: [
            {
              playerId: 8,
              toi: "60:00",
              decision: "W",
              saves: 30,
              shotsAgainst: 30,
              goalsAgainst: 0,
            },
          ],
        },
      },
    },
    playByPlay: {
      rosterSpots: [
        {
          playerId: 8,
          teamId: 28,
          positionCode: "G",
          firstName: { default: "Test" },
          lastName: { default: "Goalie" },
        },
      ],
    },
  });
  const day = await readNhlDate(read, DATE);
  const [skater, goalie] = day.players;
  assert.ok(skater && goalie);
  assert.deepEqual(
    [skater.fullName, skater.positionCode, skater.posGroup, skater.TOI],
    ["A Player", "LW", "F", "16.35"],
  );
  assert.deepEqual(
    [skater.PM, skater.PIM, skater.PPP, skater.HIT, skater.SV],
    ["-1", "", "1", "0", ""],
  );
  assert.deepEqual([skater.opp, skater.score], ["TBL", "W,2-0"]);
  assert.deepEqual(
    [goalie.fullName, goalie.W, goalie.GAA, goalie.SVP, goalie.SO, goalie.G],
    ["Test Goalie", "1", "0.00000", "1.00000", "1", ""],
  );
  assert.equal(day.rosterPlayers[0]?.nhlTeam, "SJS");
});

void test("season rosters are read once, for the last date", async () => {
  const { read } = source([]);
  const requests: string[] = [];
  const stats = await readNhlDailyStats(
    async (resource) => {
      requests.push(resource);
      if (resource.startsWith("standings/"))
        return { standings: [{ teamAbbrev: { default: "TOR" } }] };
      if (resource.startsWith("roster/"))
        return { defensemen: [{ id: 5, positionCode: "D" }] };
      return read(resource);
    },
    [DATE],
    "20262027",
  );
  assert.deepEqual(stats.seasonRosterPlayers, [
    { nhlPlayerId: "5", nhlTeam: "TOR", positionCode: "D", posGroup: "D" },
  ]);
  assert.ok(requests.includes("roster/TOR/20262027"));
});

void test("an extra attacker does not create a power play", () => {
  for (const [situationCode, owner, expected] of [
    ["1551", 8, false],
    ["1541", 8, true],
    ["1451", 5, true],
    ["0651", 8, false],
    ["1560", 5, false],
    ["0641", 8, true],
    ["1460", 5, true],
    ["1541", 5, false],
    ["1331", 8, false],
  ] as const)
    assert.equal(
      isPowerPlayGoal(
        {
          typeDescKey: "goal",
          situationCode,
          details: { eventOwnerTeamId: owner },
        },
        8,
        5,
      ),
      expected,
      `${situationCode} for ${owner}`,
    );
  const plays = ["scoringPlayerId", "assist2PlayerId"].map((key) => ({
    typeDescKey: "goal",
    situationCode: "0651",
    details: { eventOwnerTeamId: 8, [key]: 8484984 },
  }));
  assert.equal(powerPlayPoints({ plays }, 8, 5).size, 0);
});

const counts = (shots: number, saves: number, goals: number) => ({
  shots,
  saves,
  goals,
});
const jarry = {
  playerId: 8477465,
  shotsAgainst: 30,
  saves: 25,
  goalsAgainst: 6,
  toi: "59:45",
  decision: "L",
};
const jarryGame = {
  date: DATE,
  gameId: 2026020176,
  team: "EDM",
  opponent: "TOR",
};

void test("reviewed goalie games apply only to the exact game and line", () => {
  assert.deepEqual(reconcileGoalieCounts(jarry, jarryGame), counts(30, 25, 6));
  for (const change of [
    { playerId: 1 },
    { shotsAgainst: 29 },
    { toi: "59:44" },
    { decision: "W" },
  ])
    assert.deepEqual(
      reconcileGoalieCounts({ ...jarry, ...change }, jarryGame),
      counts(31, 25, 6),
    );
  for (const change of [
    { date: "2026-10-25" },
    { gameId: 1 },
    { team: "TBL" },
    { opponent: "TBL" },
  ])
    assert.deepEqual(
      reconcileGoalieCounts(jarry, { ...jarryGame, ...change }),
      counts(31, 25, 6),
    );
});

void test("a reviewed correction replaces the published saves", () => {
  const row = {
    playerId: 8478872,
    shotsAgainst: 32,
    saves: 29,
    goalsAgainst: 4,
    toi: "61:44",
    decision: "W",
  };
  const game = {
    date: DATE,
    gameId: 2026020177,
    team: "UTA",
    opponent: "TBL",
  };
  assert.deepEqual(reconcileGoalieCounts(row, game), counts(32, 28, 4));
  assert.deepEqual(
    reconcileGoalieCounts(row, { ...game, gameId: 2026020178 }),
    counts(33, 29, 4),
  );
});

void test("wrong saves are repaired only when every other figure agrees", () => {
  const row = {
    shotsAgainst: 30,
    saves: 25,
    goalsAgainst: 6,
    savePctg: 0.8,
    evenStrengthShotsAgainst: "23/28",
    powerPlayShotsAgainst: "0/1",
    shorthandedShotsAgainst: "1/1",
  };
  assert.deepEqual(reconcileGoalieCounts(row), counts(30, 24, 6));
  for (const change of [
    { savePctg: 0.833333 },
    { savePctg: null },
    { powerPlayShotsAgainst: "0/2" },
    { shorthandedShotsAgainst: "malformed" },
    { shorthandedShotsAgainst: "2/1" },
  ])
    assert.deepEqual(
      reconcileGoalieCounts({ ...row, ...change }),
      counts(31, 25, 6),
    );
});

void test("ambiguous goalie counts are refused", () => {
  for (const row of [
    { shotsAgainst: 32, saves: 25, goalsAgainst: 6 },
    { saves: 25, goalsAgainst: 6 },
    { shotsAgainst: 30, saves: 32, goalsAgainst: -1 },
  ])
    assert.throws(() => reconcileGoalieCounts(row), /Uncorroborated/);
});

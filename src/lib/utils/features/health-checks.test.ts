import assert from "node:assert/strict";
import test from "node:test";
import type { HealthGame, HealthReport, StoredLine } from "@gshl-types";
import {
  compareDay,
  dataIssues,
  parseBoxScore,
  parseScoreboard,
  percent,
  rosterCapacity,
  rosterGrid,
  rosterState,
  standingsDifferences,
  statNumber,
} from "./health-checks";

const HOUR = 3_600_000;
const start = Date.parse("2026-12-30T00:00:00Z");
const categories = [
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GAA",
  "SVP",
];
const game = (id: number, state = "OFF") => ({
  id,
  gameType: 2,
  gameState: state,
  gameScheduleState: "OK",
  startTimeUTC: new Date(start).toISOString(),
  awayTeam: { abbrev: "OTT" },
  homeTeam: { abbrev: "MTL" },
});
const box = (id: number) => ({
  id,
  playerByGameStats: {
    awayTeam: {
      forwards: [
        {
          playerId: 1,
          name: { default: "A. Skater" },
          goals: 1,
          assists: 2,
          points: 3,
          sog: 4,
          hits: 0,
          blockedShots: 1,
          toi: "18:02",
        },
      ],
      defense: [],
      goalies: [
        {
          playerId: 2,
          name: { default: "B. Goalie" },
          decision: "W",
          goalsAgainst: 2,
          saves: 28,
          shotsAgainst: 30,
          toi: "60:00",
        },
        { playerId: 3, name: { default: "Backup" }, toi: "00:00" },
      ],
    },
    homeTeam: { forwards: [], defense: [], goalies: [] },
  },
});
const line = (over: Partial<StoredLine> = {}): StoredLine => ({
  playerId: "p1",
  name: "A. Skater",
  nhlId: "1",
  teamId: "t1",
  goalie: false,
  starter: true,
  played: true,
  updatedAt: start + 4 * HOUR,
  stats: { G: 1, A: 2, P: 3, SOG: 4, HIT: 0, BLK: 1, PPP: 1 },
  ...over,
});
const goalie = (over: Partial<StoredLine> = {}) =>
  line({
    playerId: "p2",
    name: "B. Goalie",
    nhlId: "2",
    goalie: true,
    stats: { W: 1, GA: 2, SV: 28, SA: 30 },
    ...over,
  });
const teamDay = {
  teamId: "t1",
  updatedAt: start + 4.1 * HOUR,
  stats: {
    G: 1,
    A: 2,
    P: 3,
    SOG: 4,
    HIT: 0,
    BLK: 1,
    PPP: 1,
    W: 1,
    GA: 2,
    SV: 28,
    SA: 30,
  },
};
function compare(
  rows: StoredLine[],
  {
    state = "OFF",
    now = start + 10 * HOUR,
    closed = false,
    teams = [teamDay],
  } = {},
) {
  const games = parseScoreboard(
    { currentDate: "2026-12-29", games: [game(7, state)] },
    "2026-12-29",
  );
  return compareDay({
    date: "2026-12-29",
    now,
    closed,
    categories,
    games,
    lines: games.flatMap((row) => parseBoxScore(box(row.id), row)),
    rows,
    teams,
  });
}

void test("empty stored values are not zeros", () => {
  assert.equal(statNumber(""), null);
  assert.equal(statNumber("0"), 0);
  assert.equal(statNumber(null), null);
  assert.equal(statNumber("2.5"), 2.5);
});

void test("matching stats and totals raise nothing", () => {
  const day = compare([line(), goalie()]);
  assert.equal(day.players, 2);
  assert.equal(day.checked, 10);
  assert.equal(day.differing, 0);
  assert.deepEqual(day.totals, []);
});

void test("reports the exact stat, both values and the missing lines", () => {
  const day = compare([
    line({ stats: { ...line().stats, HIT: 2 } }),
    goalie({ played: false, starter: false, stats: {} }),
  ]);
  assert.deepEqual(
    day.differences.map(({ name, stat, stored, official }) => [
      name,
      stat,
      stored,
      official,
    ]),
    [
      ["A. Skater", "HIT", 2, 0],
      ["B. Goalie", "Stat line", 0, 1],
    ],
  );
  assert.equal(day.differing, 5);
  assert.equal(day.missingLines, 1);
});

void test("flags a stat line for a player who did not play", () => {
  const ghost = line({
    playerId: "p9",
    name: "Ghost",
    nhlId: "9",
    starter: false,
  });
  assert.equal(
    compare([line(), goalie(), ghost]).differences[0]?.name,
    "Ghost",
  );
  // Another game on the slate may still add this player.
  assert.equal(
    compare([line(), goalie(), ghost], { state: "LIVE" }).differing,
    0,
  );
});

void test("live and just-finished games are not judged", () => {
  const empty = [line({ played: false, stats: {} })];
  for (const options of [
    { state: "LIVE", now: start + 2 * HOUR },
    { state: "OFF", now: start + 3 * HOUR },
  ]) {
    const day = compare(empty, { ...options, teams: [] });
    assert.equal(day.checked, 0);
    assert.deepEqual(day.inPlay, { players: 1, stored: 0, since: start });
  }
});

void test("bench stats stay out of team totals", () => {
  const bench = line({ playerId: "p3", nhlId: null, starter: false });
  assert.deepEqual(compare([line(), goalie(), bench]).totals, []);
  assert.deepEqual(
    compare([line(), goalie()], {
      teams: [{ ...teamDay, stats: { ...teamDay.stats, G: 2 } }],
    }).totals,
    [{ teamId: "t1", stat: "G", stored: 2, expected: 1 }],
  );
});

void test("a team row still being published is not a problem", () => {
  const now = start + 6 * HOUR;
  const rows = [line({ updatedAt: now - 60_000 }), goalie()];
  const stale = [{ ...teamDay, stats: { ...teamDay.stats, G: 0 } }];
  assert.deepEqual(compare(rows, { now, teams: stale }).totals, []);
  assert.equal(
    compare(rows, { now: now + HOUR, teams: stale }).totals.length,
    1,
  );
});

void test("the scoreboard must be for the requested day", () => {
  assert.throws(() =>
    parseScoreboard({ currentDate: "2026-12-28", games: [] }, "2026-12-29"),
  );
  assert.throws(() => parseScoreboard({ error: "down" }, "2026-12-29"));
  const postponed = { ...game(8), gameScheduleState: "PPD" };
  const exhibition = { ...game(9), gameType: 1 };
  assert.deepEqual(
    parseScoreboard(
      { currentDate: "2026-12-29", games: [postponed, exhibition] },
      "2026-12-29",
    ),
    [],
  );
});

void test("skips shot totals the NHL itself has wrong", () => {
  const value = box(7);
  value.playerByGameStats.awayTeam.goalies[0]!.shotsAgainst = 31;
  const [, keeper] = parseBoxScore(value, { id: 7 } as HealthGame);
  assert.deepEqual(keeper?.stats, { W: 1, GA: 2 });
});

const weeks = [
  { id: "w1", start: "2026-12-21", end: "2026-12-27", playoffs: false },
  { id: "w2", start: "2026-12-28", end: "2027-01-03", playoffs: true },
];
void test("roster grid separates missing, short, eliminated and future days", () => {
  const run = (from: string, to: string) => [[from, to]];
  const grid = rosterGrid({
    dates: [
      "2026-12-20",
      "2026-12-26",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
    ],
    capacity: 2,
    teams: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ],
    weeks,
    playoffTeams: new Map([["w2", new Set(["a", "b"])]]),
    tenures: [
      {
        teamId: "a",
        runs: [
          run("2026-12-21", "2026-12-29"),
          run("2026-12-21", "2026-12-26"),
        ],
      },
    ],
    through: "2026-12-29",
    counted: new Map([
      ["2026-12-30", new Map([["a", 2]])],
      ["2026-12-31", new Map()],
    ]),
    pendingDate: "2026-12-31",
  });
  assert.deepEqual(
    grid.teams.map((team) => team.counts),
    [
      [null, 2, 1, 2, null],
      [null, 0, 0, 0, null],
      [null, 0, null, null, null],
    ],
  );
  assert.equal(rosterState(0, 15), "missing");
  assert.equal(rosterState(13, 15), "short");
  assert.equal(rosterState(14, 15), "ok");
  assert.equal(rosterState(null, 15), "none");
  assert.equal(rosterCapacity(["C", "Util", "BN", "IRPlus", "IR+", "IR"]), 3);
});

void test("standings follow completed regular-season results", () => {
  const matchup = {
    weekId: "w1",
    homeTeamId: "a",
    awayTeamId: "b",
    homeScore: 6,
    awayScore: 4,
    homeWin: true,
    awayWin: false,
    tie: false,
    gameType: "RS",
    isComplete: true,
  };
  const check = (wins: number) =>
    standingsDifferences({
      weekIds: new Set(["w1"]),
      usesLegacyTies: false,
      matchups: [
        matchup,
        { ...matchup, isComplete: false },
        { ...matchup, weekId: "playoffs" },
      ],
      standings: [
        { teamId: "a", wins, losses: 0, ties: 0 },
        { teamId: "b", wins: 0, losses: 1, ties: 0 },
      ],
    });
  assert.deepEqual(check(1), []);
  assert.deepEqual(check(2), [{ teamId: "a", stored: "2-0", expected: "1-0" }]);
});

void test("one wrong value never reads as 100%", () => {
  assert.equal(percent(9999 / 10000), "99.9%");
  assert.equal(percent(1), "100%");
  assert.equal(percent(null), "-");
});

const report: HealthReport = {
  season: "2026-27",
  seasonId: "s",
  rosters: {
    dates: ["2026-12-29", "2026-12-30"],
    capacity: 15,
    teams: [{ id: "t1", name: "Ducks", counts: [15, 0] }],
  },
  standings: null,
  unscored: [],
  sources: [],
  nhlMs: null,
};
void test("issues name the day and team, and leave finalized weeks alone", () => {
  const wrong = compare([
    line({ stats: { ...line().stats, HIT: 2 } }),
    goalie(),
  ]);
  const issues = dataIssues([wrong], report);
  assert.deepEqual(
    issues.map((issue) => [issue.key, issue.severity]),
    [
      ["stats:2026-12-29", "critical"],
      ["totals:2026-12-29", "warning"],
      ["rosters:missing", "critical"],
    ],
  );
  assert.equal(issues[2]?.detail, "Ducks Dec 30.");
  assert.ok(
    !dataIssues([{ ...wrong, closed: true }], report).some((issue) =>
      issue.key.startsWith("stats:"),
    ),
  );
});

void test("live stats only count as behind an hour after puck drop", () => {
  const waiting = [line({ played: false, stats: {} })];
  const at = (hours: number) =>
    dataIssues(
      [
        compare(waiting, {
          state: "LIVE",
          now: start + hours * HOUR,
          teams: [],
        }),
      ],
      { ...report, rosters: { ...report.rosters, teams: [] } },
    ).map((issue) => issue.key);
  assert.deepEqual(at(0.9), []);
  assert.deepEqual(at(1.1), ["live:2026-12-29"]);
});

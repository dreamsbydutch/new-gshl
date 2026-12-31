import assert from "node:assert/strict";
import test from "node:test";
import type {
  GSHLTeam,
  Player,
  PlayerTotalStatLine,
  TeamSeasonStatLine,
} from "@gshl-types";
import {
  buildGSHLPlayerLeaderBoards,
  buildGSHLTeamLeaderBoards,
  formatGSHLLeaderValue,
} from "./gshl-leaders";

function makePlayerTotal(
  overrides: Partial<PlayerTotalStatLine>,
): PlayerTotalStatLine {
  return {
    id: "stat-1",
    seasonId: "season-1",
    gshlTeamIds: ["team-1"],
    playerId: "p-1",
    nhlPos: [],
    posGroup: "F",
    nhlTeam: "TOR",
    seasonType: "RS",
    days: "10",
    GP: "10",
    MG: "0",
    IR: "0",
    IRplus: "0",
    GS: "0",
    G: "0",
    A: "0",
    P: "0",
    PM: "0",
    PIM: "0",
    PPP: "0",
    SOG: "0",
    HIT: "0",
    BLK: "0",
    W: "0",
    GA: "0",
    GAA: "0",
    SV: "0",
    SA: "0",
    SVP: "0",
    SO: "0",
    TOI: "0",
    Rating: 0,
    ADD: "0",
    MS: "0",
    ...overrides,
  } as PlayerTotalStatLine;
}

void test("formats GSHL leader values by category", () => {
  assert.equal(formatGSHLLeaderValue("G", 42), "42");
  assert.equal(formatGSHLLeaderValue("GAA", 2.156), "2.16");
  assert.equal(formatGSHLLeaderValue("SVP", 0.9234), ".923");
  assert.equal(formatGSHLLeaderValue("Rating", 88.46), "88.5");
});

void test("ranks GSHL skaters and qualified goalies across categories", () => {
  const players = [
    { id: "p-1", fullName: "Connor McDavid", nhlTeam: "EDM" },
    { id: "p-2", fullName: "Auston Matthews", nhlTeam: "TOR" },
    { id: "g-1", fullName: "Connor Hellebuyck", nhlTeam: "WPG" },
    { id: "g-2", fullName: "Backup Goalie", nhlTeam: "MTL" },
  ] as Player[];
  const teams = [
    { id: "team-1", name: "Hubie", abbr: "HUB", logoUrl: "/hub.png" },
  ] as GSHLTeam[];
  const totals: PlayerTotalStatLine[] = [
    makePlayerTotal({
      id: "s-1",
      playerId: "p-1",
      nhlTeam: "EDM",
      GP: "20",
      G: "12",
      A: "25",
      P: "37",
      Rating: 91.2,
    }),
    makePlayerTotal({
      id: "s-2",
      playerId: "p-2",
      nhlTeam: "TOR",
      GP: "20",
      G: "18",
      A: "10",
      P: "28",
      Rating: 86.4,
    }),
    makePlayerTotal({
      id: "s-3",
      playerId: "g-1",
      posGroup: "G",
      nhlTeam: "WPG",
      GP: "20",
      W: "15",
      GAA: "2.10",
      SVP: "0.928",
      Rating: 89.0,
    }),
    makePlayerTotal({
      id: "s-4",
      playerId: "g-2",
      posGroup: "G",
      nhlTeam: "MTL",
      GP: "1",
      W: "1",
      GAA: "1.00",
      SVP: "0.970",
      Rating: 72.0,
    }),
  ];

  const boards = buildGSHLPlayerLeaderBoards(totals, players, teams, 5);
  const pointsBoard = boards.find(
    (b) => b.group === "skater" && b.stat === "P",
  );
  const goalsBoard = boards.find((b) => b.group === "skater" && b.stat === "G");
  const gaaBoard = boards.find((b) => b.group === "goalie" && b.stat === "GAA");

  assert.equal(pointsBoard?.entries[0]?.name, "Connor McDavid");
  assert.equal(goalsBoard?.entries[0]?.name, "Auston Matthews");
  assert.equal(gaaBoard?.entries[0]?.name, "Connor Hellebuyck");
  assert.equal(gaaBoard?.entries.length, 1);
});

void test("ranks GSHL team category leaders including ascending GAA", () => {
  const teams = [
    { id: "t-1", ownerId: "o-1", name: "Alpha", abbr: "ALP", logoUrl: "" },
    { id: "t-2", ownerId: "o-2", name: "Beta", abbr: "BET", logoUrl: "" },
  ] as GSHLTeam[];
  const stats = [
    {
      gshlTeamId: "t-1",
      GP: 50,
      G: 80,
      A: 120,
      P: 200,
      PPP: 50,
      SOG: 500,
      HIT: 300,
      BLK: 200,
      W: 25,
      GAA: 2.85,
      SVP: 0.905,
      Rating: 82.5,
      teamW: 8,
      teamL: 2,
      teamT: 0,
    },
    {
      gshlTeamId: "t-2",
      GP: 50,
      G: 70,
      A: 110,
      P: 180,
      PPP: 60,
      SOG: 480,
      HIT: 320,
      BLK: 210,
      W: 28,
      GAA: 2.25,
      SVP: 0.922,
      Rating: 85.1,
      teamW: 9,
      teamL: 1,
      teamT: 0,
    },
  ] as TeamSeasonStatLine[];

  const boards = buildGSHLTeamLeaderBoards(stats, teams, null, 5);
  assert.equal(boards.find((b) => b.stat === "P")?.entries[0]?.name, "Alpha");
  assert.equal(boards.find((b) => b.stat === "GAA")?.entries[0]?.name, "Beta");
  assert.equal(
    boards.find((b) => b.stat === "GAA")?.entries[0]?.formattedValue,
    "2.25",
  );
});

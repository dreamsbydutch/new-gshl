import assert from "node:assert/strict";
import test from "node:test";
import type { GSHLTeam, Player } from "@gshl-types";
import { rankQuickSearchMatches } from "./quick-search";

const SAMPLE_TEAMS = [
  {
    id: "t-1",
    name: "Toronto Sapphires",
    abbr: "TOR",
    ownerId: "o-1",
    seasonId: "s-1",
    ownerNickname: "Chris",
  },
  {
    id: "t-2",
    name: "Montreal Rubies",
    abbr: "MTL",
    ownerId: "o-2",
    seasonId: "s-1",
    ownerNickname: "Alex",
  },
] as unknown as GSHLTeam[];

const SAMPLE_PLAYERS = [
  {
    id: "p-1",
    fullName: "Tim Stützle",
    nhlTeam: "OTT",
    nhlPos: ["C"],
    ownerId: "o-1",
    overallRk: 25,
  },
  {
    id: "p-2",
    fullName: "Connor McDavid",
    nhlTeam: "EDM",
    nhlPos: ["C"],
    ownerId: "o-2",
    overallRk: 1,
  },
  {
    id: "p-3",
    fullName: "Connor Bedard",
    nhlTeam: "CHI",
    nhlPos: ["C"],
    ownerId: null,
    overallRk: 40,
  },
] as unknown as Player[];

void test("returns default teams and destinations when query is empty", () => {
  const results = rankQuickSearchMatches("", {
    players: SAMPLE_PLAYERS,
    teams: SAMPLE_TEAMS,
    seasonId: "s-1",
  });
  assert.equal(results.players.length, 0);
  assert.equal(results.teams.length, 2);
  assert.ok(results.destinations.length > 0);
});

void test("matches diacritics-insensitively and attaches GSHL team name", () => {
  const results = rankQuickSearchMatches("stutzle", {
    players: SAMPLE_PLAYERS,
    teams: SAMPLE_TEAMS,
    seasonId: "s-1",
  });
  assert.equal(results.players.length, 1);
  assert.equal(results.players[0]?.id, "p-1");
  assert.equal(results.players[0]?.gshlTeamName, "Toronto Sapphires");
});

void test("orders player ties by overallRk so top-ranked players surface first", () => {
  const results = rankQuickSearchMatches("connor", {
    players: SAMPLE_PLAYERS,
    teams: SAMPLE_TEAMS,
    seasonId: "s-1",
  });
  assert.deepEqual(
    results.players.map((p) => p.id),
    ["p-2", "p-3"],
  );
});

void test("matches teams by name, abbr, or owner and builds lockerroom href", () => {
  const results = rankQuickSearchMatches("sapphires", {
    players: SAMPLE_PLAYERS,
    teams: SAMPLE_TEAMS,
    seasonId: "s-1",
  });
  assert.equal(results.teams.length, 1);
  assert.equal(
    results.teams[0]?.href,
    "/lockerroom?view=roster&owner=o-1&season=s-1",
  );
});

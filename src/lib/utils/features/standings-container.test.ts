import { matchupWindow } from "../domain/matchup-window";
import { formatWeekLabel } from "../domain/week-label";
import assert from "node:assert/strict";
import test from "node:test";
import type { GSHLTeam, Matchup, Week } from "@gshl-types";
import {
  buildStandingsTeamGames,
  normalizeStandingsGameContext,
  restoreStandingsGameVenues,
  getStandingsViewDataRequirements,
  standingsMatchupSummary,
} from "./standings-container";

void test("standings matchup summary counts ties and handles unplayed seasons", () => {
  assert.deepEqual(standingsMatchupSummary(), {
    played: "-",
    winPercentage: "-",
    pointsPercentage: "-",
  });
  assert.deepEqual(standingsMatchupSummary({ teamW: 0, teamL: 0, teamT: 0 }), {
    played: 0,
    winPercentage: "-",
    pointsPercentage: "-",
  });
  assert.deepEqual(
    standingsMatchupSummary(
      { teamW: 3, teamL: 1, teamT: 2, teamHW: 1, teamHL: 1 },
      { usesLegacyTies: false },
    ),
    { played: 6, winPercentage: "50.0%", pointsPercentage: "50.0%" },
  );
});

const timestamp = new Date("2026-01-01T00:00:00.000Z");

function createTeam(id: string, name: string): GSHLTeam {
  return {
    id,
    seasonId: "season-1",
    franchiseId: `franchise-${id}`,
    name,
    abbr: name.slice(0, 3).toUpperCase(),
    logoUrl: null,
    isActive: true,
    yahooId: null,
    confId: null,
    confName: null,
    confAbbr: null,
    confLogoUrl: null,
    ownerId: null,
    ownerFirstName: null,
    ownerLastName: null,
    ownerNickname: null,
    ownerEmail: null,
    ownerOwing: null,
    ownerIsActive: true,
  };
}

function createWeek(id: string, weekNum: number): Week {
  return {
    id,
    seasonId: "season-1",
    weekNum,
    weekType: "RS",
    gameDays: 7,
    startDate: `2026-01-${String(weekNum).padStart(2, "0")}`,
    endDate: `2026-01-${String(weekNum + 1).padStart(2, "0")}`,
    isActive: false,
    isPlayoffs: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createMatchup(
  id: string,
  weekId: string,
  homeTeamId: string,
  awayTeamId: string,
  homeScore: number | null,
  awayScore: number | null,
): Matchup {
  const isComplete = homeScore != null && awayScore != null;
  return {
    id,
    seasonId: "season-1",
    weekId,
    homeTeamId,
    awayTeamId,
    gameType: "NC",
    homeScore,
    awayScore,
    isComplete,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

void test("buildStandingsTeamGames returns the three latest finals and available upcoming games", () => {
  const teams = [
    createTeam("team-a", "Aurora"),
    createTeam("team-b", "Bears"),
    createTeam("team-c", "Comets"),
  ];
  const weeks = [1, 2, 3, 4, 5].map((weekNum) =>
    createWeek(`week-${weekNum}`, weekNum),
  );
  const matchups = [
    createMatchup("game-1", "week-1", "team-a", "team-b", 7, 4),
    createMatchup("game-2", "week-2", "team-c", "team-a", 8, 6),
    createMatchup("game-3", "week-3", "team-a", "team-c", 9, 9),
    createMatchup("game-4", "week-4", "team-b", "team-a", null, null),
    createMatchup("game-5", "week-5", "team-a", "team-c", null, null),
  ];

  const result = buildStandingsTeamGames("team-a", matchups, weeks, teams);

  const olderResults = result.previousGames.map(
    ({ venueLabel: _venue, ...game }) => game,
  );
  assert.deepEqual(
    restoreStandingsGameVenues(olderResults, matchups, "team-a").map(
      (game) => game.venueLabel,
    ),
    ["v", "@", "v"],
  );

  assert.deepEqual(
    result.previousGames.map((game) => game.venueLabel),
    ["v", "@", "v"],
  );
  assert.deepEqual(
    result.upcomingGames.map((game) => game.venueLabel),
    ["@", "v"],
  );

  assert.deepEqual(
    result.previousGames.map((game) => [
      game.weekLabel,
      game.opponentName,
      game.resultLabel,
      game.resultTone,
    ]),
    [
      ["W1", "Bears", "W 7-4", "win"],
      ["W2", "Comets", "L 6-8", "loss"],
      ["W3", "Comets", "HW 9-9", "win"],
    ],
  );
  const awayEqualResult = buildStandingsTeamGames(
    "team-c",
    matchups,
    weeks,
    teams,
  );
  assert.deepEqual(
    awayEqualResult.previousGames.map((game) => [
      game.weekLabel,
      game.resultLabel,
      game.resultTone,
    ]),
    [
      ["W2", "W 8-6", "win"],
      ["W3", "HL 9-9", "loss"],
    ],
  );
  const legacyResult = buildStandingsTeamGames(
    "team-a",
    matchups,
    weeks,
    teams,
    undefined,
    [],
    true,
  );
  assert.deepEqual(
    legacyResult.previousGames.map((game) => [
      game.weekLabel,
      game.resultLabel,
      game.resultTone,
    ]),
    [
      ["W1", "W 7-4", "win"],
      ["W2", "L 6-8", "loss"],
      ["W3", "T 9-9", "tie"],
    ],
  );
  assert.deepEqual(
    normalizeStandingsGameContext(
      {
        id: "game-3",
        isComplete: true,
        venueLabel: "v",
        opponentLogoUrl: null,
        opponentName: "Comets",
        resultLabel: "T 9-9",
        resultTone: "tie",
        weekLabel: "W3",
      },
      false,
    ),
    {
      id: "game-3",
      isComplete: true,
      venueLabel: "v",
      opponentLogoUrl: null,
      opponentName: "Comets",
      resultLabel: "HW 9-9",
      resultTone: "win",
      weekLabel: "W3",
    },
  );
  assert.deepEqual(
    normalizeStandingsGameContext(
      {
        id: "game-3",
        isComplete: true,
        venueLabel: "@",
        opponentLogoUrl: null,
        opponentName: "Aurora",
        resultLabel: "T 9-9",
        resultTone: "tie",
        weekLabel: "W3",
      },
      false,
    ),
    {
      id: "game-3",
      isComplete: true,
      venueLabel: "@",
      opponentLogoUrl: null,
      opponentName: "Aurora",
      resultLabel: "HL 9-9",
      resultTone: "loss",
      weekLabel: "W3",
    },
  );
  assert.deepEqual(
    result.upcomingGames.map((game) => [
      game.weekLabel,
      game.opponentName,
      game.resultLabel,
    ]),
    [
      ["W4", "Bears", "@"],
      ["W5", "Comets", "vs"],
    ],
  );
});

void test("standings views subscribe only to their rendered datasets", () => {
  assert.deepEqual(getStandingsViewDataRequirements("overall"), {
    includeMatchups: false,
    includeSeasonStats: true,
    includeWeeklyStats: false,
    includeWeeks: false,
  });
  assert.deepEqual(getStandingsViewDataRequirements("power"), {
    includeMatchups: false,
    includeSeasonStats: true,
    includeWeeklyStats: true,
    includeWeeks: true,
  });
  assert.deepEqual(getStandingsViewDataRequirements("playoff"), {
    includeMatchups: true,
    includeSeasonStats: true,
    includeWeeklyStats: false,
    includeWeeks: false,
  });
  assert.deepEqual(getStandingsViewDataRequirements("awards"), {
    includeMatchups: false,
    includeSeasonStats: true,
    includeWeeklyStats: false,
    includeWeeks: false,
  });
  assert.equal(
    getStandingsViewDataRequirements("playoff", false).includeMatchups,
    false,
  );
});

void test("the standings window pins both season edges at each responsive width", () => {
  const games = Array.from({ length: 25 }, (_, i) => i + 1);
  for (const width of [3, 5, 7]) {
    for (let index = -1; index <= games.length; index++) {
      const { recent, upcoming } = matchupWindow(
        games.slice(0, Math.max(0, index)),
        games[index],
        games.slice(index + 1),
        width,
      );
      const start = Math.max(
        0,
        Math.min(index - Math.floor(width / 2), games.length - width),
      );
      assert.deepEqual(
        [...recent, ...(games[index] ? [games[index]] : []), ...upcoming],
        games.slice(start, start + width),
      );
    }
  }
});
void test("round labels follow the selected season calendar, including consolation games", () => {
  for (const regular of [18, 22]) {
    const weeks = Array.from({ length: regular + 3 }, (_, i) => ({
      weekNum: i + 1,
      weekType: i < regular ? "RS" : "PO",
    }));
    assert.deepEqual(
      weeks.slice(-3).map((w) => formatWeekLabel(w, weeks, "W", "LT")),
      ["QF", "SF", "F"],
    );
    assert.equal(formatWeekLabel(weeks[0]!, weeks, "W"), "W1");
  }
});

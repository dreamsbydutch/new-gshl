import { z } from "zod";
import type { Season } from "@gshl-types";
import { MATCHUP_CATEGORY_MAP } from "./matchup-details";

/** Match the NHL log's year, not the season selected elsewhere in the popup. */
export function playerGameLogColumns(
  seasonId: number,
  seasons: readonly {
    year: number | string;
    categories: Season["categories"];
  }[],
  goalie: boolean,
) {
  const season = seasons.find(
    (row) => Number(row.year) === Math.floor(seasonId / 10000),
  );
  return playerSeasonColumns(season?.categories ?? [], goalie);
}

export function playerSeasonColumns(
  active: readonly string[],
  goalie: boolean,
) {
  const categories = new Set(
    active.map((category) => {
      const key = category.trim().toUpperCase();
      return key === "SV%" ? "SVP" : key === "+/-" ? "PM" : key;
    }),
  );
  const keys = goalie
    ? (["W", "GA", "GAA", "SV", "SA", "SVP", "SO"] as const)
    : (["G", "A", "P", "PM", "PIM", "PPP", "SOG", "HIT", "BLK"] as const);
  return keys
    .map((key, index) => ({ ...MATCHUP_CATEGORY_MAP[key], index }))
    .filter((column) => categories.has(column.field));
}
const stat = z.number().finite().nullish();
export const PLAYER_GAME_LOG_REFRESH_SECONDS = 900;
export const playerGameLogSchema = z.object({
  seasonId: z.number().int(),
  gameLog: z
    .array(
      z.object({
        gameId: z.number().int(),
        didNotPlay: z.boolean().optional(),
        gameDate: z.string(),
        teamAbbrev: z.string().regex(/^[A-Z]{2,3}$/),
        opponentAbbrev: z.string().regex(/^[A-Z]{2,3}$/),
        homeRoadFlag: z.string(),
        commonName: z.object({ default: z.string() }).optional(),
        opponentCommonName: z.object({ default: z.string() }).optional(),
        goals: stat,
        assists: stat,
        points: stat,
        plusMinus: stat,
        pim: stat,
        powerPlayPoints: stat,
        shots: stat,
        hits: stat,
        blockedShots: stat,
        decision: z.string().nullish(),
        goalsAgainst: stat,
        shotsAgainst: stat,
        savePctg: stat,
        shutouts: stat,
        toi: z.string().nullish(),
      }),
    )
    .default([]),
});
export function combinePlayerGameLogs(current: unknown, other: unknown) {
  const first = playerGameLogSchema.parse(current);
  const second = playerGameLogSchema.parse(other);
  if (first.seasonId !== second.seasonId)
    throw new Error("NHL season mismatch");
  const games = new Map(
    [...first.gameLog, ...second.gameLog].map((game) => [game.gameId, game]),
  );
  return {
    seasonId: first.seasonId,
    gameLog: [...games.values()].sort(
      (a, b) => b.gameDate.localeCompare(a.gameDate) || b.gameId - a.gameId,
    ),
  };
}

const scheduleTeam = z.object({
  abbrev: z.string().regex(/^[A-Z]{2,3}$/),
  commonName: z.object({ default: z.string() }).optional(),
});
export const playerTeamScheduleSchema = z.object({
  games: z.array(
    z.object({
      id: z.number(),
      season: z.number(),
      gameType: z.number(),
      gameDate: z.string(),
      gameState: z.string(),
      homeTeam: scheduleTeam,
      awayTeam: scheduleTeam,
    }),
  ),
});

/** Infer missed games only between appearances in the same team stint. */
export function fillMissedPlayerGames(
  log: z.infer<typeof playerGameLogSchema>,
  schedules: z.infer<typeof playerTeamScheduleSchema>[],
) {
  const appearances = [...log.gameLog].sort(
    (a, b) => a.gameDate.localeCompare(b.gameDate) || a.gameId - b.gameId,
  );
  const periods: { team: string; start: string; end: string }[] = [];
  for (const game of appearances) {
    const last = periods.at(-1);
    if (last?.team === game.teamAbbrev) {
      last.end = game.gameDate;
    } else {
      periods.push({
        team: game.teamAbbrev,
        start: game.gameDate,
        end: game.gameDate,
      });
    }
  }
  const games = new Map(log.gameLog.map((game) => [game.gameId, game]));
  for (const schedule of schedules)
    for (const game of schedule.games) {
      if (
        game.season !== log.seasonId ||
        ![2, 3].includes(game.gameType) ||
        !["OFF", "FINAL"].includes(game.gameState) ||
        games.has(game.id)
      )
        continue;
      const period = periods.find(
        (period) =>
          game.gameDate >= period.start &&
          game.gameDate < period.end &&
          (game.homeTeam.abbrev === period.team ||
            game.awayTeam.abbrev === period.team),
      );
      if (!period) continue;
      const home = game.homeTeam.abbrev === period.team;
      const team = home ? game.homeTeam : game.awayTeam;
      const opponent = home ? game.awayTeam : game.homeTeam;
      games.set(game.id, {
        gameId: game.id,
        gameDate: game.gameDate,
        teamAbbrev: team.abbrev,
        opponentAbbrev: opponent.abbrev,
        commonName: team.commonName,
        opponentCommonName: opponent.commonName,
        homeRoadFlag: home ? "H" : "R",
        didNotPlay: true,
      });
    }
  return {
    ...log,
    gameLog: [...games.values()].sort(
      (a, b) => b.gameDate.localeCompare(a.gameDate) || b.gameId - a.gameId,
    ),
  };
}

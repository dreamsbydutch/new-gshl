import "server-only";
import {
  combinePlayerGameLogs,
  playerGameLogSchema,
  fillMissedPlayerGames,
  playerTeamScheduleSchema,
  PLAYER_GAME_LOG_REFRESH_SECONDS,
} from "@gshl-utils/features/player-game-log";
import { z } from "zod";
import {
  readNhlTeams,
  readNhlWeb,
  readPhysicalStats,
} from "./nhl-player-stats";
export async function getPlayerGameLog(
  playerId: string,
  regularSeason?: number,
) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  const get = (path: string) =>
    readNhlWeb(
      `player/${playerId}/game-log/${path}`,
      PLAYER_GAME_LOG_REFRESH_SECONDS,
      "NHL game log",
    );
  async function currentSeason() {
    const { standings } = z
      .object({
        standings: z.array(z.object({ seasonId: z.number().int() })).min(1),
      })
      .parse(await readNhlWeb("standings/now", 3600, "Current NHL season"));
    return standings[0]!.seasonId;
  }
  const seasonId = regularSeason ?? (await currentSeason());
  const result = regularSeason
    ? playerGameLogSchema.parse(await get(`${seasonId}/2`))
    : combinePlayerGameLogs(
        ...(await Promise.all([get(`${seasonId}/2`), get(`${seasonId}/3`)])),
      );
  if (result.gameLog.length && result.gameLog[0]?.savePctg == null) {
    try {
      const franchiseByCode = new Map<string, number>();
      for (const team of await readNhlTeams())
        if (team.franchiseId != null)
          franchiseByCode.set(team.triCode, team.franchiseId);

      const scopes = new Map<string, { franchiseId: number; phase: number }>();
      for (const game of result.gameLog) {
        const franchiseId = franchiseByCode.get(game.teamAbbrev);
        const phase = regularSeason ? 2 : Math.floor(game.gameId / 10000) % 100;
        if (franchiseId != null && (phase === 2 || phase === 3))
          scopes.set(`${franchiseId}:${phase}`, { franchiseId, phase });
      }

      const details = new Map<
        number,
        { hits?: number | null; blockedShots?: number | null }
      >();
      for (const scope of scopes.values())
        for (const row of await readPhysicalStats({
          ...scope,
          playerId: Number(playerId),
          minSeason: seasonId,
          maxSeason: seasonId,
          by: "gameId",
          revalidate: PLAYER_GAME_LOG_REFRESH_SECONDS,
        }))
          if (row.gameId != null)
            details.set(row.gameId, {
              hits: row.hits,
              blockedShots: row.blockedShots,
            });

      for (const game of result.gameLog) {
        const detail = details.get(game.gameId);
        if (detail) {
          game.hits = detail.hits;
          game.blockedShots = detail.blockedShots;
        }
      }
    } catch {
      /* Keep the game log available when supplemental stats are unavailable. */
    }
  }
  if (regularSeason) return result;
  const teams = [...new Set(result.gameLog.map((game) => game.teamAbbrev))];
  const schedules = await Promise.all(
    teams.map(async (team) => {
      try {
        return playerTeamScheduleSchema.parse(
          await readNhlWeb(
            `club-schedule-season/${team}/${seasonId}`,
            PLAYER_GAME_LOG_REFRESH_SECONDS,
            "NHL team schedule",
          ),
        );
      } catch {
        /* Retain played games if a team schedule is unavailable. */
      }
      return { games: [] };
    }),
  );
  return fillMissedPlayerGames(result, schedules);
}

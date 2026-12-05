import "server-only";
import {
  combinePlayerGameLogs,
  playerGameLogSchema,
  fillMissedPlayerGames,
  playerTeamScheduleSchema,
  PLAYER_GAME_LOG_REFRESH_SECONDS,
} from "@gshl-utils/features/player-game-log";
import { z } from "zod";
export async function getPlayerGameLog(
  playerId: string,
  regularSeason?: number,
) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  async function get(path: string) {
    const response = await fetch(
      `https://api-web.nhle.com/v1/player/${playerId}/game-log/${path}`,
      {
        next: { revalidate: PLAYER_GAME_LOG_REFRESH_SECONDS },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw new Error("NHL game log unavailable");
    return response.json() as Promise<unknown>;
  }
  async function currentSeason() {
    const seasonResponse = await fetch(
      "https://api-web.nhle.com/v1/standings/now",
      { next: { revalidate: 3600 }, signal: AbortSignal.timeout(10000) },
    );
    if (!seasonResponse.ok) throw new Error("Current NHL season unavailable");
    const { standings } = z
      .object({
        standings: z.array(z.object({ seasonId: z.number().int() })).min(1),
      })
      .parse(await seasonResponse.json());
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
      const params = new URLSearchParams({
        isAggregate: "false",
        isGame: "true",
        limit: "150",
        cayenneExp: `playerId=${playerId} and seasonId=${seasonId}`,
      });
      const response = await fetch(
        `https://api.nhle.com/stats/rest/en/skater/realtime?${params}`,
        {
          next: { revalidate: PLAYER_GAME_LOG_REFRESH_SECONDS },
          signal: AbortSignal.timeout(10000),
        },
      );
      if (response.ok) {
        const report = z
          .object({
            data: z.array(
              z.object({
                gameId: z.number(),
                hits: z.number().nullish(),
                blockedShots: z.number().nullish(),
              }),
            ),
          })
          .safeParse(await response.json());
        if (report.success)
          for (const game of result.gameLog) {
            const detail = report.data.data.find(
              (row) => row.gameId === game.gameId,
            );
            if (detail) {
              game.hits = detail.hits;
              game.blockedShots = detail.blockedShots;
            }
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
        const response = await fetch(
          `https://api-web.nhle.com/v1/club-schedule-season/${team}/${seasonId}`,
          {
            next: { revalidate: PLAYER_GAME_LOG_REFRESH_SECONDS },
            signal: AbortSignal.timeout(10000),
          },
        );
        if (response.ok)
          return playerTeamScheduleSchema.parse(await response.json());
      } catch {
        /* Retain played games if a team schedule is unavailable. */
      }
      return { games: [] };
    }),
  );
  return fillMissedPlayerGames(result, schedules);
}

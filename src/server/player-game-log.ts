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
      const teamsResponse = await fetch(
        "https://api.nhle.com/stats/rest/en/team",
        {
          next: { revalidate: 86400 },
          signal: AbortSignal.timeout(10000),
        },
      );
      const teamsParsed = teamsResponse.ok
        ? z
            .object({
              data: z.array(
                z.object({
                  franchiseId: z.number().nullable().optional(),
                  triCode: z.string(),
                }),
              ),
            })
            .safeParse(await teamsResponse.json())
        : null;
      const franchiseByCode = new Map<string, number>();
      if (teamsParsed?.success)
        for (const team of teamsParsed.data.data)
          if (team.franchiseId != null)
            franchiseByCode.set(team.triCode, team.franchiseId);

      const numericPlayerId = Number(playerId);
      const scopes = new Map<string, { franchiseId: number; phase: number }>();
      for (const game of result.gameLog) {
        const franchiseId = franchiseByCode.get(game.teamAbbrev);
        const phase = regularSeason
          ? 2
          : Math.floor(game.gameId / 10000) % 100;
        if (franchiseId != null && (phase === 2 || phase === 3))
          scopes.set(`${franchiseId}:${phase}`, { franchiseId, phase });
      }

      const pageSchema = z.object({
        total: z.number().int().nonnegative().optional(),
        data: z.array(
          z.object({
            playerId: z.number(),
            gameId: z.number(),
            hits: z.number().nullish(),
            blockedShots: z.number().nullish(),
          }),
        ),
      });

      const readPage = async (
        franchiseId: number,
        phase: number,
        start: number,
      ) => {
        const params = new URLSearchParams({
          isAggregate: "false",
          isGame: "true",
          start: String(start),
          limit: "100",
          sort: JSON.stringify([
            { property: "playerId", direction: "ASC" },
            { property: "gameId", direction: "ASC" },
          ]),
          cayenneExp: `franchiseId=${franchiseId} and gameTypeId=${phase} and seasonId<=${seasonId} and seasonId>=${seasonId}`,
        });
        const response = await fetch(
          `https://api.nhle.com/stats/rest/en/skater/realtime?${params}`,
          {
            next: { revalidate: PLAYER_GAME_LOG_REFRESH_SECONDS },
            signal: AbortSignal.timeout(10000),
          },
        );
        if (!response.ok) return null;
        const parsed = pageSchema.safeParse(await response.json());
        return parsed.success ? parsed.data : null;
      };

      const details = new Map<
        number,
        { hits?: number | null; blockedShots?: number | null }
      >();
      for (const { franchiseId, phase } of scopes.values()) {
        for (let start = 0; start < 5000; start += 100) {
          const page = await readPage(franchiseId, phase, start);
          if (!page) break;
          for (const row of page.data)
            if (row.playerId === numericPlayerId)
              details.set(row.gameId, {
                hits: row.hits,
                blockedShots: row.blockedShots,
              });
          const total = page.total ?? page.data.length;
          if (start + 100 >= total || !page.data.length) break;
        }
      }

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

import { z } from "zod";
const stat = z.number().finite().nullish();
export const PLAYER_GAME_LOG_REFRESH_SECONDS = 900;
export const playerGameLogSchema = z.object({
  seasonId: z.number().int(),
  gameLog: z
    .array(
      z.object({
        gameId: z.number().int(),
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

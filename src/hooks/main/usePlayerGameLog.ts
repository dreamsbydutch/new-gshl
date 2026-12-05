"use client";
import { useNHLResource } from "./useNHL";
import {
  playerGameLogSchema,
  PLAYER_GAME_LOG_REFRESH_SECONDS,
} from "@gshl-utils/features/player-game-log";
export function usePlayerGameLog(
  playerId?: string | null,
  regularSeason?: number,
) {
  return useNHLResource(
    playerId && /^\d{7}$/.test(playerId)
      ? `/api/nhl/player/${playerId}/game-log${regularSeason ? `?regularSeason=${regularSeason}` : ""}`
      : null,
    playerGameLogSchema,
    PLAYER_GAME_LOG_REFRESH_SECONDS,
  );
}

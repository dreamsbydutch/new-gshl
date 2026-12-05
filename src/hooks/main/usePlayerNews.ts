"use client";
import { useNHLResource } from "./useNHL";
import {
  playerNewsSchema,
  PLAYER_NEWS_REFRESH_SECONDS,
} from "@gshl-utils/features/player-news";
export function usePlayerNews(nhlApiId?: string | null) {
  return useNHLResource(
    nhlApiId && /^\d{7}$/.test(nhlApiId)
      ? `/api/nhl/player/${nhlApiId}/news`
      : null,
    playerNewsSchema,
    PLAYER_NEWS_REFRESH_SECONDS,
  );
}

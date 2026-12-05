"use client";
import { useNHLResource } from "./useNHL";
import {
  nhlPlayerProfileSchema,
  NHL_PLAYER_REFRESH_SECONDS,
} from "@gshl-utils/features/nhl-player-profile";

export function useNhlPlayerProfile(nhlApiId?: string | null) {
  return useNHLResource(
    nhlApiId && /^\d{7}$/.test(nhlApiId) ? `/api/nhl/player/${nhlApiId}` : null,
    nhlPlayerProfileSchema,
    NHL_PLAYER_REFRESH_SECONDS,
  );
}

export function useNhlPlayerStats(nhlApiId?: string | null, enabled = false) {
  return useNHLResource(
    enabled && nhlApiId && /^\d{7}$/.test(nhlApiId)
      ? `/api/nhl/player/${nhlApiId}?stats=true`
      : null,
    nhlPlayerProfileSchema,
    NHL_PLAYER_REFRESH_SECONDS,
  );
}

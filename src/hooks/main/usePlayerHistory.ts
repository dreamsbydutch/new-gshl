"use client";
import { useEffect, useState } from "react";
import { useConvex } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type {
  PlayerHistorySummary,
  PlayerHistoryActivity,
} from "@gshl-lib/types/player-history";

// History is a snapshot: reopening a tab within five minutes reuses the same promise,
// rather than creating subscriptions that rerun for every live stat refresh.
const cache = new Map<
  string,
  { at: number; value: Promise<PlayerHistorySummary | PlayerHistoryActivity> }
>();

export function usePlayerHistory(
  playerId: string,
  seasonId: string | undefined,
  enabled: boolean,
) {
  const client = useConvex();
  const key = `${playerId}:${seasonId ?? "summary"}`;
  const [state, setState] = useState<{
    key: string;
    data?: PlayerHistorySummary | PlayerHistoryActivity;
    error?: string;
  }>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let cached = cache.get(key);
    if (!cached || Date.now() - cached.at > 300000) {
      const value = seasonId
        ? client.query(api.playerHistory.activity, {
            playerId: playerId as Id<"players">,
            seasonId: seasonId as Id<"seasons">,
          })
        : client.query(api.playerHistory.summary, {
            playerId: playerId as Id<"players">,
          });
      if (cache.size >= 32) cache.delete(cache.keys().next().value!);
      cached = { at: Date.now(), value };
      cache.set(key, cached);
    }
    void cached.value
      .then((data) => {
        if (active) setState({ key, data });
      })
      .catch(() => {
        cache.delete(key);
        if (active)
          setState({
            key,
            error:
              "GSHL history could not be loaded. Close and reopen the profile to retry.",
          });
      });
    return () => {
      active = false;
    };
  }, [client, enabled, key, playerId, seasonId]);
  return {
    data: state?.key === key ? state.data : undefined,
    error: state?.key === key ? state.error : undefined,
    isLoading: enabled && (state?.key !== key || (!state.data && !state.error)),
  };
}

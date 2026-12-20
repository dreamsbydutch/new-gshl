"use client";
import { useEffect, useState } from "react";
import { useConvex } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type {
  PlayerTransaction,
  PlayerHistorySummary,
  PlayerHistoryActivity,
} from "@gshl-lib/types/player-history";

const transactionCache = new Map<
  string,
  { at: number; moves: PlayerTransaction[] }
>();

export function usePlayerTransactions(
  playerId: string,
  seasonIds: readonly string[],
) {
  const client = useConvex();
  const seasonKey = seasonIds.join(",");
  const key = playerId + ":" + seasonKey;
  const [state, setState] = useState<{
    key: string;
    moves: Record<string, PlayerTransaction[]>;
    failed: boolean;
    loading: boolean;
  }>();
  useEffect(() => {
    let active = true;
    const moves: Record<string, PlayerTransaction[]> = {};
    let failed = false;
    async function load() {
      for (const seasonId of seasonKey.split(",").filter(Boolean)) {
        if (!active) return;
        const cacheKey = playerId + ":" + seasonId;
        const cached = transactionCache.get(cacheKey);
        if (cached && Date.now() - cached.at < 300000) {
          moves[seasonId] = cached.moves;
          continue;
        }
        const entries: PlayerTransaction[] = [];
        let cursor: string | null = null;
        try {
          const indexed = await client.query(
            api.playerHistory.indexedTransactions,
            {
              playerId: playerId as Id<"players">,
              seasonId: seasonId as Id<"seasons">,
            },
          );
          if (indexed !== null) entries.push(...indexed);
          else
            do {
              const batch: {
                moves: PlayerTransaction[];
                cursor: string | null;
              } = await client.query(api.playerHistory.transactions, {
                playerId: playerId as Id<"players">,
                seasonId: seasonId as Id<"seasons">,
                cursor,
              });
              if (!active) return;
              entries.push(...batch.moves);
              cursor = batch.cursor;
            } while (cursor);
          moves[seasonId] = entries;
          if (transactionCache.size >= 256)
            transactionCache.delete(transactionCache.keys().next().value!);
          transactionCache.set(cacheKey, { at: Date.now(), moves: entries });
        } catch {
          if (!active) return;
          failed = true;
        }
        setState({ key, moves: { ...moves }, failed, loading: true });
      }
      if (active) setState({ key, moves, failed, loading: false });
    }
    void load();
    return () => {
      active = false;
    };
  }, [client, key, playerId, seasonKey]);
  return state?.key === key ? state : undefined;
}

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

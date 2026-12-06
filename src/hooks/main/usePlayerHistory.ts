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

export function usePlayerTransactions(playerId: string, seasonId?: string) {
  const client = useConvex();
  const [result, setResult] = useState<{
    playerId: string;
    seasonId: string;
    moves?: PlayerTransaction[];
    failed?: boolean;
  }>();
  useEffect(() => {
    if (!seasonId) return;
    let active = true;
    const season = seasonId;
    async function load() {
      const moves: PlayerTransaction[] = [];
      let cursor: string | null = null;
      do {
        const batch: { moves: PlayerTransaction[]; cursor: string | null } =
          await client.query(api.playerHistory.transactions, {
            playerId: playerId as Id<"players">,
            seasonId: season as Id<"seasons">,
            cursor,
          });
        if (!active) return;
        moves.push(...batch.moves);
        cursor = batch.cursor;
      } while (cursor);
      // Yahoo's padded transaction sequence breaks ties within a displayed date.
      moves.sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          b.transactionId.localeCompare(a.transactionId),
      );
      setResult({ playerId, seasonId: season, moves });
    }
    void load().catch(() => {
      if (active) setResult({ playerId, seasonId: season, failed: true });
    });
    return () => {
      active = false;
    };
  }, [client, playerId, seasonId]);
  return result?.playerId === playerId && result.seasonId === seasonId
    ? result
    : undefined;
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

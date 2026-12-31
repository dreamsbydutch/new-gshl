"use client";
import { useConvex, useConvexAuth } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import {
  juniorStarts,
  nextJuniorCheck,
  intervalMs,
} from "@gshl-utils/features/world-junior-schedule";
import type { JuniorSnapshot } from "@gshl-utils/features/junior-tournament";
import type { InternationalGame } from "@gshl-lib/types/international";

export function useJuniorScores() {
  const client = useConvex();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [data, setData] = useState<JuniorSnapshot>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (isLoading) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const results = new Map<number, InternationalGame>();
    let nextFetch = 0;
    let loading = false;
    let hiddenSince = Date.now();
    async function check() {
      clearTimeout(timer);
      if (controller.signal.aborted || document.hidden || loading) return;
      const now = Date.now();
      const next = nextJuniorCheck(now, [...results.keys()]);
      if (next === null) return;
      if (next > now || nextFetch > now) {
        const delay = Math.max(next, nextFetch) - now;
        if (delay <= 2147483647) timer = setTimeout(() => void check(), delay);
        return;
      }
      loading = true;
      nextFetch = now + intervalMs;
      try {
        const r = await fetch("/api/international/juniors", {
          signal: controller.signal,
        });
        if (controller.signal.aborted || r.status === 204) return;
        if (!r.ok) throw Error();
        const snapshot = (await r.json()) as JuniorSnapshot;
        if (controller.signal.aborted) return;
        for (const g of snapshot.finals)
          if (g.sourceRow) results.set(g.sourceRow, g);
        setData({ ...snapshot, finals: [...results.values()] });
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true);
          setData({ at: 0, updates: [], finals: [...results.values()] });
        }
      } finally {
        loading = false;
        if (!controller.signal.aborted) void check();
      }
    }
    function resume() {
      if (document.hidden) {
        hiddenSince = Date.now();
        clearTimeout(timer);
        return;
      }
      // A game may have ended while this tab was asleep.
      if (
        juniorStarts.some(
          ({ row, start }) =>
            !results.has(row) &&
            start + 14400000 > hiddenSince &&
            start + 14400000 <= Date.now(),
        )
      ) {
        void loadSaved();
      } else void check();
    }
    async function loadSaved() {
      let archiveFailed = false;
      try {
        if (!isAuthenticated) throw Error("Sign in required");
        const saved = await client.query(api.worldJuniors.latest, {
          after: 1468,
        });
        for (const game of saved) results.set(game.sourceRow, game);
      } catch {
        archiveFailed = true;
      }
      if (controller.signal.aborted) return;
      setFailed(archiveFailed);
      setData({ at: 0, finals: [...results.values()], updates: [] });

      void check();
    }
    document.addEventListener("visibilitychange", resume);
    void loadSaved();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [client, isLoading, isAuthenticated]);
  return { data, failed };
}

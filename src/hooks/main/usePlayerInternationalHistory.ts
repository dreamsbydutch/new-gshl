"use client";
import { useEffect, useState } from "react";
import type { PlayerInternationalHistoryResult as HistoryResult } from "@gshl-lib/types/international";

export function usePlayerInternationalHistory(
  playerId: string,
  enabled: boolean,
) {
  const [result, setResult] = useState<HistoryResult>();
  const current = result?.playerId === playerId ? result : undefined;
  useEffect(() => {
    if (!enabled || current) return;
    const controller = new AbortController();
    async function load() {
      const response = await fetch(
        "/api/international/players?playerId=" + encodeURIComponent(playerId),
        { signal: controller.signal },
      );
      if (!response.ok) {
        if (!controller.signal.aborted)
          setResult({
            playerId,
            error: response.status === 401 ? "auth" : "unavailable",
          });
        return;
      }
      const groups = (await response.json()) as HistoryResult["groups"];
      if (!controller.signal.aborted) setResult({ playerId, groups });
    }
    void load().catch(() => {
      if (!controller.signal.aborted)
        setResult({ playerId, error: "unavailable" });
    });
    return () => controller.abort();
  }, [enabled, playerId, current]);
  return { ...current, retry: () => setResult(undefined) };
}

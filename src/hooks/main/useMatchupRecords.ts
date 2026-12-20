"use client";
import { useEffect, useState } from "react";
import type { MatchupRecords } from "@gshl-lib/types/performance-records";
import { recordWindow } from "@gshl-utils/features/performance-records";

export function useMatchupRecords(
  matchupId: string,
  start?: string | null,
  end?: string | null,
) {
  const [clock, setClock] = useState(() => Date.now());
  const [result, setResult] = useState<{
    id: string;
    data: MatchupRecords | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [requested, setRequested] = useState<string | null>(null);
  const available = recordWindow(start, end, clock);
  const enabled = available && requested === matchupId;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setClock(Date.now());
    };
    const resume = () => {
      if (Date.now() - clock >= 300_000) refresh();
    };
    const timer = setTimeout(refresh, 300_000);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [clock]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch("/api/matchup/" + encodeURIComponent(matchupId) + "/records", {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Comparison unavailable");
        const data = (await response.json()) as MatchupRecords;
        if (!controller.signal.aborted) setResult({ id: matchupId, data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ id: matchupId, data: null });
      });
    return () => controller.abort();
  }, [matchupId, enabled, clock, attempt]);
  const current = enabled && result?.id === matchupId ? result : null;
  return {
    available,
    enabled,
    records: current?.data ?? null,
    loading: enabled && !current,
    error: current?.data === null,
    toggle: () => {
      setRequested(enabled && current?.data !== null ? null : matchupId);
      setResult(null);
      setAttempt((previous) => previous + 1);
      setClock(Date.now());
    },
  };
}

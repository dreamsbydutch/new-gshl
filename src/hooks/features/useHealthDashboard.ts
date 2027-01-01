"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HealthDashboard, UsageRange } from "@gshl-types";
import { useAppHealth } from "@gshl-hooks/main/useAppHealth";
import { useSiteHealth } from "@gshl-hooks/main/useSiteHealth";
import {
  healthIssues,
  healthTiles,
} from "@gshl-utils/features/health-dashboard";
import { cronHealth } from "@gshl-utils/features/health-usage";

const MINUTE = 60_000;
/** Opening the page starts a check when the last one is older than this. */
const STALE_MS = 20 * MINUTE;
const CHECK_TIMEOUT_MS = 10 * MINUTE;

export function useHealthDashboard(): HealthDashboard | null {
  const [range, setRange] = useState<UsageRange>("24h");
  const [now, setNow] = useState(() => Date.now());
  const { overview, usage, recent, runCheck } = useAppHealth(range);
  const { recent: today, site, probes, refresh } = useSiteHealth(range);
  const opened = useRef(false);
  const start = runCheck.mutate;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE / 2);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!overview || opened.current) return;
    opened.current = true;
    const { at, runningSince } = overview.check;
    if (!runningSince && Date.now() - (at ?? 0) > STALE_MS) start({});
  }, [overview, start]);

  const check = useCallback(() => {
    setNow(Date.now());
    refresh();
    start({});
  }, [refresh, start]);

  if (!overview) return null;
  const { runningSince } = overview.check;
  const crons = cronHealth(overview.collector, recent?.crons ?? [], now);
  const issues = healthIssues({
    overview,
    usage: recent,
    crons,
    site: today,
    probes,
    now,
  });
  return {
    now,
    overview,
    issues,
    crons,
    tiles: healthTiles({
      overview,
      usage: recent,
      crons,
      site: today,
      issues,
      now,
    }),
    usage,
    range,
    setRange,
    site,
    probes,
    checking:
      runCheck.isPending ||
      (runningSince !== null && now - runningSince < CHECK_TIMEOUT_MS),
    checkError: runCheck.error?.message ?? null,
    runCheck: check,
  };
}

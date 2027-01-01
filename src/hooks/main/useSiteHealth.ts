"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProbeResult, TrafficDashboard, TrafficRange } from "@gshl-types";
import { nhlSeasonStartYear } from "@gshl-utils/core/league-day";

const unavailable: TrafficDashboard = {
  traffic: { status: "error" },
  diagnostics: { status: "error" },
  requests: { status: "error" },
};
const limit = (signal: AbortSignal) =>
  AbortSignal.any([signal, AbortSignal.timeout(20_000)]);

async function readSite(
  range: TrafficRange,
  signal: AbortSignal,
): Promise<TrafficDashboard> {
  try {
    const response = await fetch("/api/admin/traffic?range=" + range, {
      cache: "no-store",
      signal,
    });
    return response.ok
      ? ((await response.json()) as TrafficDashboard)
      : unavailable;
  } catch {
    return unavailable;
  }
}

async function probe(
  label: string,
  route: string,
  signal: AbortSignal,
): Promise<ProbeResult> {
  const started = performance.now();
  try {
    const response = await fetch(route, { cache: "no-store", signal });
    await response.arrayBuffer();
    return {
      label,
      route: route.split("?")[0]!,
      ok: response.ok,
      status: response.status,
      ms: performance.now() - started,
    };
  } catch {
    return {
      label,
      route: route.split("?")[0]!,
      ok: false,
      status: null,
      ms: performance.now() - started,
    };
  }
}

/**
 * Website reports for the last day and for the selected range, plus one live
 * request to each main API.
 */
export function useSiteHealth(range: TrafficRange) {
  const [recent, setRecent] = useState<TrafficDashboard | null>(null);
  const [longer, setLonger] = useState<{
    range: TrafficRange;
    report: TrafficDashboard;
  } | null>(null);
  const [probes, setProbes] = useState<ProbeResult[] | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const year = nhlSeasonStartYear();
    const timed = limit(signal);
    void readSite("24h", timed).then((value) => {
      if (!signal.aborted) setRecent(value);
    });
    void Promise.all([
      probe(
        "NHL standings",
        `/api/nhl?view=standings&season=${year}${year + 1}`,
        timed,
      ),
      probe("Injury report", "/api/nhl/injuries", timed),
      probe("Sign-in keys", "/api/convex/jwks", timed),
    ]).then((value) => {
      if (!signal.aborted) setProbes(value);
    });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    if (range === "24h") return;
    const controller = new AbortController();
    const { signal } = controller;
    void readSite(range, limit(signal)).then((report) => {
      if (!signal.aborted) setLonger({ range, report });
    });
    return () => controller.abort();
  }, [range, revision]);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const site =
    range === "24h" ? recent : longer?.range === range ? longer.report : null;
  return { recent, site, probes, refresh };
}

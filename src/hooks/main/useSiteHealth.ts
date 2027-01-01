"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProbeResult, SiteHealth } from "@gshl-types";
import { nhlSeasonStartYear } from "@gshl-utils/core/league-day";

const unavailable: SiteHealth = {
  diagnostics: { status: "error" },
  requests: { status: "error" },
};

async function readSite(signal: AbortSignal): Promise<SiteHealth> {
  try {
    const response = await fetch("/api/admin/health?range=24h", {
      cache: "no-store",
      signal,
    });
    return response.ok ? ((await response.json()) as SiteHealth) : unavailable;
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

/** Visitor measurements, plus one live request to each main API. */
export function useSiteHealth() {
  const [site, setSite] = useState<SiteHealth | null>(null);
  const [probes, setProbes] = useState<ProbeResult[] | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const year = nhlSeasonStartYear();
    const timed = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
    void readSite(timed).then((value) => {
      if (!signal.aborted) setSite(value);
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
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { site, probes, refresh };
}

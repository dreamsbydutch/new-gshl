import "server-only";
import { env } from "@gshl-env";
import { diagnostics, requestReport } from "./posthog";
import type {
  TrafficDashboard,
  TrafficRange,
  TrafficReport,
} from "@gshl-types";
import {
  canTrack,
  readTrafficReport,
  trafficHost,
  trafficPeriod,
  previousPeriod,
  trafficQuery,
} from "@gshl-utils/features/web-traffic";

async function cloudflare(
  period: ReturnType<typeof trafficPeriod>,
  range: TrafficRange,
  compare = false,
): Promise<TrafficReport> {
  const account = env.GSHL_CLOUDFLARE_ACCOUNT_ID;
  const token = env.GSHL_CLOUDFLARE_ANALYTICS_API_TOKEN;
  if (
    !account ||
    !token ||
    !canTrack(trafficHost, env.GSHL_CLOUDFLARE_BEACON_TOKEN ?? "")
  )
    return { status: "unconfigured" };
  const time = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
  const variables = {
    account,
    host: trafficHost,
    start: time(period.start),
    end: time(period.end),
  };
  const signal = AbortSignal.timeout(12000);
  try {
    // Keep the trend available if an optional grouping is rejected.
    for (const groups of compare ? [false] : [true, false]) {
      const response = await fetch(
        "https://api.cloudflare.com/client/v4/graphql",
        {
          method: "POST",
          cache: "no-store",
          signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            query: trafficQuery(range === "24h", groups),
            variables,
          }),
        },
      );
      if (response.status === 401 || response.status === 403)
        return { status: "error", reason: "access" };
      if (response.status === 429) return { status: "error", reason: "rate" };
      if (response.status >= 500) return { status: "error", reason: "network" };
      if (!response.ok) continue;
      const report = readTrafficReport(await response.json(), period.dates);
      if (report.status === "ready") return report;
    }
  } catch {
    return { status: "error", reason: "network" };
  }
  return { status: "error", reason: "query" };
}

export async function loadTraffic(
  range: TrafficRange,
): Promise<TrafficDashboard> {
  const now = new Date();
  const period = trafficPeriod(now, range);
  const [traffic, collection, requests, prior] = await Promise.all([
    cloudflare(period, range),
    diagnostics(period.start, period.end, period.dates),
    requestReport(period.start, period.end),
    cloudflare(previousPeriod(now, range), range, true),
  ]);
  return {
    traffic,
    diagnostics: collection,
    requests,
    updatedAt: period.end,
    previous: prior.status === "ready" ? prior.days : undefined,
  };
}

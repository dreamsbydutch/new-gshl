import "server-only";
import { env } from "@gshl-env";
import { callConvex } from "@gshl-lib/data/convex-store";
import type {
  Diagnostics,
  TrafficDashboard,
  TrafficRange,
  TrafficReport,
} from "@gshl-types";
import {
  canTrack,
  readTrafficReport,
  trafficHost,
  trafficPeriod,
  trafficQuery,
} from "@gshl-utils/features/web-traffic";
import { summarizeDiagnostics } from "@gshl-utils/features/traffic-diagnostics";

async function cloudflare(
  period: ReturnType<typeof trafficPeriod>,
  range: TrafficRange,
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
    for (const groups of [true, false]) {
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

async function diagnostics(start: number, end: number): Promise<Diagnostics> {
  if (!env.CONVEX_SERVER_SECRET) return { status: "unconfigured" };
  try {
    const data = await callConvex<Parameters<typeof summarizeDiagnostics>[0]>(
      "query",
      "traffic:report",
      { start, end },
    );
    return summarizeDiagnostics(data, Boolean(env.GSHL_CONVEX_LOG_SECRET));
  } catch {
    return { status: "error" };
  }
}

export async function loadTraffic(
  range: TrafficRange,
): Promise<TrafficDashboard> {
  const period = trafficPeriod(new Date(), range);
  const [traffic, collection] = await Promise.all([
    cloudflare(period, range),
    diagnostics(period.start, period.end),
  ]);
  return { traffic, diagnostics: collection };
}

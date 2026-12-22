import "server-only";
import { env } from "@gshl-env";
import type { TrafficReport } from "@gshl-types";
import {
  canTrack,
  parseTraffic,
  trafficDates,
  trafficHost,
} from "@gshl-utils/features/web-traffic";

const query = `query Traffic($account: String!, $host: String!, $start: Date!, $end: Date!) {
  viewer {
    accounts(filter: {accountTag: $account}) {
      daily: rumPageloadEventsAdaptiveGroups(
        limit: 7
        filter: {date_geq: $start, date_leq: $end, requestHost: $host}
      ) {
        dimensions { date }
        count
        sum { visits }
      }
    }
  }
}`;

export async function loadTraffic(): Promise<TrafficReport> {
  const account = env.GSHL_CLOUDFLARE_ACCOUNT_ID;
  const token = env.GSHL_CLOUDFLARE_ANALYTICS_API_TOKEN;
  if (
    !account ||
    !token ||
    !canTrack(trafficHost, env.GSHL_CLOUDFLARE_BEACON_TOKEN ?? "")
  )
    return { status: "unconfigured" };
  const dates = trafficDates(new Date());
  try {
    const response = await fetch(
      "https://api.cloudflare.com/client/v4/graphql",
      {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          query,
          variables: {
            account,
            host: trafficHost,
            start: dates[0],
            end: dates[6],
          },
        }),
      },
    );
    if (response.ok) {
      const days = parseTraffic(await response.json(), dates);
      if (days) return { status: "ready", days };
    }
  } catch {
    // Never expose provider details or mistake failed requests for zero activity.
  }
  return { status: "error" };
}

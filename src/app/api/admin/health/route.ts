import {
  canReadTraffic,
  trafficPeriod,
} from "@gshl-utils/features/web-traffic";
import { auth } from "@gshl-auth";
import { diagnostics, requestReport } from "@gshl-server/posthog";
import type { SiteHealth } from "@gshl-types";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const session = await auth();
  if (!canReadTraffic(session?.user)) {
    return new Response(null, { status: session ? 403 : 401, headers });
  }
  const range = new URL(request.url).searchParams.get("range") ?? "24h";
  if (range !== "24h" && range !== "7d" && range !== "30d")
    return new Response(null, { status: 400, headers });
  const { start, end, dates } = trafficPeriod(new Date(), range);
  const [vitals, requests] = await Promise.all([
    diagnostics(start, end, dates),
    requestReport(start, end),
  ]);
  return Response.json({ diagnostics: vitals, requests } satisfies SiteHealth, {
    headers,
  });
}

import { captureDiagnostic } from "@gshl-server/posthog";
import { browserEvent } from "@gshl-utils/features/traffic-diagnostics";
import { requestEvent } from "@gshl-utils/features/request-timings";
import { trafficHost } from "@gshl-utils/features/web-traffic";

export async function POST(request: Request) {
  if (
    process.env.VERCEL_ENV !== "production" ||
    new URL(request.url).hostname !== trafficHost ||
    request.headers.get("origin") !== "https://" + trafficHost
  )
    return new Response(null, { status: 403 });
  const length = Number(request.headers.get("content-length"));
  if (
    !length ||
    length > 2048 ||
    request.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 400 });
  const event = browserEvent
    .or(requestEvent)
    .safeParse(await request.json().catch(() => null));
  if (!event.success) return new Response(null, { status: 400 });
  return new Response(null, { status: await captureDiagnostic(event.data) });
}

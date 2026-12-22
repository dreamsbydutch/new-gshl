import { callConvex } from "@gshl-lib/data/convex-store";
import { browserEvent } from "@gshl-utils/features/traffic-diagnostics";
import { trafficHost } from "@gshl-utils/features/web-traffic";
import { env } from "@gshl-env";

export async function POST(request: Request) {
  if (
    process.env.VERCEL_ENV !== "production" ||
    !env.CONVEX_SERVER_SECRET ||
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
  const event = browserEvent.safeParse(await request.json().catch(() => null));
  if (!event.success) return new Response(null, { status: 400 });
  try {
    const ok = await callConvex<boolean>("mutation", "traffic:record", {
      event: event.data,
    });
    return new Response(null, { status: ok ? 204 : 429 });
  } catch {
    return new Response(null, { status: 503 });
  }
}

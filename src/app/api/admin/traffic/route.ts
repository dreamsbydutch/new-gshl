import { canReadTraffic } from "@gshl-utils/features/web-traffic";
import { auth } from "@gshl-auth";
import { loadTraffic } from "@gshl-server/web-traffic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const session = await auth();
  if (!canReadTraffic(session?.user)) {
    return new Response(null, { status: session ? 403 : 401, headers });
  }
  const range = new URL(request.url).searchParams.get("range") ?? "7d";
  if (range !== "24h" && range !== "7d" && range !== "30d")
    return new Response(null, { status: 400, headers });
  return Response.json(await loadTraffic(range), { headers });
}

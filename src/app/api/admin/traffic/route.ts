import { canReadTraffic } from "@gshl-utils/features/web-traffic";
import { auth } from "@gshl-auth";
import { loadTraffic } from "@gshl-server/web-traffic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await auth();
  if (!canReadTraffic(session?.user)) {
    return new Response(null, { status: session ? 403 : 401, headers });
  }
  const report = await loadTraffic();
  return Response.json(report, {
    status: report.status === "error" ? 502 : 200,
    headers,
  });
}

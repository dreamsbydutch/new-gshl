import { auth } from "@gshl-auth";
import { leagueDay } from "@gshl-utils/core/league-day";
import { getInternationalRosterPool } from "@gshl-server/international-rosters";
export const maxDuration = 120;
export async function GET() {
  const session = await auth();
  if (!session?.user?.id || session.user.status !== "active")
    return new Response(null, { status: 401 });
  const now = new Date(leagueDay());
  const year = now.getUTCFullYear() - Number(now.getUTCMonth() < 6);
  try {
    return Response.json(await getInternationalRosterPool(year), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

import { auth } from "@gshl-auth";
import { callConvex } from "@gshl-lib/data/convex-store";
import type { InternationalAppearance } from "@gshl-lib/types/international";
import { playerTournamentHistory } from "@gshl-utils/features/international";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id || session.user.status !== "active")
    return new Response(null, { status: 401, headers });
  const playerId = new URL(request.url).searchParams.get("playerId");
  if (!playerId || !/^[a-z0-9]{32}$/.test(playerId))
    return new Response(null, { status: 400, headers });

  const rows = await callConvex<InternationalAppearance[]>(
    "query",
    "data:list",
    {
      table: "intlPlayerAppearances",
      where: { gshlPlayerId: playerId },
      fields: [
        "competition",
        "year",
        "team",
        "status",
        "gamesPlayed",
        "minimumGamesPlayed",
        "gpDisputed",
        "conflictingGamesPlayed",
      ],
      take: 101,
    },
  );
  if (rows.length > 100) return new Response(null, { status: 503, headers });
  return Response.json(playerTournamentHistory(rows), { headers });
}

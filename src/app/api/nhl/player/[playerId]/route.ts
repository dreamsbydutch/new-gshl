import { NextResponse } from "next/server";
import { getNhlPlayerProfile } from "@gshl-server/nhl-player-profile";
import { NHL_PLAYER_REFRESH_SECONDS } from "@gshl-utils/features/nhl-player-profile";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ playerId: string }> },
) {
  const { playerId } = await params;
  if (!/^\d{7}$/.test(playerId))
    return NextResponse.json(
      { error: "Invalid NHL player ID" },
      { status: 400 },
    );
  try {
    return NextResponse.json(
      await getNhlPlayerProfile(
        playerId,
        new URL(request.url).searchParams.get("stats") === "true",
      ),
      {
        headers: {
          "Cache-Control": `public, max-age=60, s-maxage=${NHL_PLAYER_REFRESH_SECONDS}, stale-while-revalidate=300`,
        },
      },
    );
  } catch {
    return NextResponse.json(
      { error: "NHL player information is temporarily unavailable" },
      { status: 502 },
    );
  }
}

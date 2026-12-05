import { NextResponse } from "next/server";
import { getPlayerNews } from "@gshl-server/player-news";
import { PLAYER_NEWS_REFRESH_SECONDS } from "@gshl-utils/features/player-news";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ playerId: string }> },
) {
  const { playerId } = await params;
  if (!/^\d{7}$/.test(playerId))
    return NextResponse.json(
      { error: "Invalid NHL player ID" },
      { status: 400 },
    );
  try {
    return NextResponse.json(await getPlayerNews(playerId), {
      headers: {
        "Cache-Control": `public, max-age=60, s-maxage=${PLAYER_NEWS_REFRESH_SECONDS}, stale-while-revalidate=300`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Player news is temporarily unavailable" },
      { status: 502 },
    );
  }
}

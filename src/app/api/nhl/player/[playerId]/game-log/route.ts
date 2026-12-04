import { NextResponse } from "next/server";
import { getPlayerGameLog } from "@gshl-server/player-game-log";
import { PLAYER_GAME_LOG_REFRESH_SECONDS } from "@gshl-utils/features/player-game-log";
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
    return NextResponse.json(await getPlayerGameLog(playerId), {
      headers: {
        "Cache-Control": `public, max-age=60, s-maxage=${PLAYER_GAME_LOG_REFRESH_SECONDS}, stale-while-revalidate=300`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Player game log is temporarily unavailable" },
      { status: 502 },
    );
  }
}

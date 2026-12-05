import "server-only";
import {
  PLAYER_NEWS_REFRESH_SECONDS,
  projectPlayerNews,
} from "@gshl-utils/features/player-news";
export async function getPlayerNews(playerId: string) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  const params = new URLSearchParams({
    "context.slug": "nhl",
    "tags.slug": `playerid-${playerId}`,
    $limit: "10",
  });
  const response = await fetch(
    `https://forge-dapi.d3.nhle.com/v2/content/en-us/stories?${params}`,
    {
      next: { revalidate: PLAYER_NEWS_REFRESH_SECONDS },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error("Player news unavailable");
  return projectPlayerNews(await response.json(), playerId);
}

import "server-only";
import {
  PLAYER_NEWS_REFRESH_SECONDS,
  projectPlayerNews,
} from "@gshl-utils/features/player-news";
import { fetchFeedJson } from "@gshl-utils/core/http";
export async function getPlayerNews(playerId: string) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  const params = new URLSearchParams({
    "context.slug": "nhl",
    "tags.slug": `playerid-${playerId}`,
    $limit: "10",
  });
  return projectPlayerNews(
    await fetchFeedJson(
      `https://forge-dapi.d3.nhle.com/v2/content/en-us/stories?${params}`,
      {
        next: { revalidate: PLAYER_NEWS_REFRESH_SECONDS },
        label: "Player news",
      },
    ),
    playerId,
  );
}

import { z } from "zod";
export const PLAYER_NEWS_REFRESH_SECONDS = 900;
export const playerNewsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      headline: z.string(),
      date: z.string(),
      url: z.string().url(),
    }),
  ),
});
const sourceSchema = z.object({
  items: z.array(
    z.object({
      _entityId: z.string(),
      slug: z.string().regex(/^[a-z0-9-]+$/),
      title: z.string(),
      headline: z.string().optional(),
      contentDate: z.string(),
      tags: z.array(z.object({ slug: z.string() })),
    }),
  ),
});
export function projectPlayerNews(value: unknown, playerId: string) {
  return {
    items: sourceSchema
      .parse(value)
      .items.filter((item) =>
        item.tags.some((tag) => tag.slug === `playerid-${playerId}`),
      )
      .sort((a, b) => b.contentDate.localeCompare(a.contentDate))
      .slice(0, 5)
      .map((item) => ({
        id: item._entityId,
        headline: item.headline ?? item.title,
        date: item.contentDate,
        url: `https://www.nhl.com/news/${item.slug}`,
      })),
  };
}

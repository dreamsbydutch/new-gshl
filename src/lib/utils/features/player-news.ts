import { z } from "zod";
export const PLAYER_NEWS_REFRESH_SECONDS = 900;
export const playerNewsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      headline: z.string(),
      date: z.string(),
      url: z.string().url(),
      imageUrl: z.string().url().optional(),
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
      thumbnail: z
        .object({ templateUrl: z.string().optional() })
        .nullish()
        .catch(null),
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
        imageUrl: newsImageUrl(item.thumbnail?.templateUrl),
      })),
  };
}

function newsImageUrl(template?: string): string | undefined {
  if (!template) return undefined;
  try {
    const url = new URL(
      template.replace("{formatInstructions}", "t_ratio16_9-size20"),
    );
    return url.protocol === "https:" && url.hostname === "media.d3.nhle.com"
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

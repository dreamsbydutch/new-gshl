import { z } from "zod";
import {
  NHL_STATS_API,
  NHL_WEB_API,
  fetchFeedJson,
} from "@gshl-utils/core/http";

const teamsSchema = z.object({
  data: z.array(
    z.object({
      id: z.number(),
      franchiseId: z.number().nullable().optional(),
      fullName: z.string(),
      triCode: z.string(),
    }),
  ),
});

const physicalPageSchema = z.object({
  total: z.number().int().nonnegative().optional(),
  data: z.array(
    z.object({
      playerId: z.number(),
      seasonId: z.number().optional(),
      gameId: z.number().optional(),
      hits: z.number().nullish(),
      blockedShots: z.number().nullish(),
    }),
  ),
});

export const readNhlWeb = (path: string, revalidate: number, label: string) =>
  fetchFeedJson(`${NHL_WEB_API}/${path}`, { next: { revalidate }, label });

/** Every NHL club with its franchise, or none when the list is unavailable. */
export async function readNhlTeams() {
  const body = await fetchFeedJson(`${NHL_STATS_API}/team`, {
    next: { revalidate: 86400 },
    label: "NHL teams",
  }).catch(() => null);
  const parsed = teamsSchema.safeParse(body);
  return parsed.success ? parsed.data.data : [];
}

/**
 * Hits and blocks for one skater with one franchise. The NHL lists the whole
 * franchise, so read pages and keep only the requested player.
 */
export async function readPhysicalStats(options: {
  playerId: number;
  franchiseId: number;
  phase: number;
  minSeason: number;
  maxSeason: number;
  by: "seasonId" | "gameId";
  revalidate: number;
}) {
  const { playerId, franchiseId, phase, minSeason, maxSeason, by } = options;
  const rows = [];
  for (let start = 0; start < 5000; start += 100) {
    const params = new URLSearchParams({
      isAggregate: "false",
      isGame: String(by === "gameId"),
      start: String(start),
      limit: "100",
      sort: JSON.stringify([
        { property: "playerId", direction: "ASC" },
        { property: by, direction: "ASC" },
      ]),
      cayenneExp: `franchiseId=${franchiseId} and gameTypeId=${phase} and seasonId<=${maxSeason} and seasonId>=${minSeason}`,
    });
    const page = physicalPageSchema.safeParse(
      await fetchFeedJson(`${NHL_STATS_API}/skater/realtime?${params}`, {
        next: { revalidate: options.revalidate },
        label: "NHL hits and blocks",
      }).catch(() => null),
    );
    if (!page.success) break;
    const { data, total = data.length } = page.data;
    rows.push(...data.filter((row) => row.playerId === playerId));
    if (start + 100 >= total || !data.length) break;
  }
  return rows;
}

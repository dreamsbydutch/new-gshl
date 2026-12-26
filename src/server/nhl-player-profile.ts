import "server-only";
import {
  NHL_PLAYER_REFRESH_SECONDS,
  projectNhlPlayerProfile,
} from "../lib/utils/features/nhl-player-profile";
import { z } from "zod";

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

export async function getNhlPlayerProfile(
  playerId: string,
  includeStats = false,
) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  const response = await fetch(
    `https://api-web.nhle.com/v1/player/${playerId}/landing`,
    {
      next: { revalidate: NHL_PLAYER_REFRESH_SECONDS },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error("NHL player unavailable");
  const teamsResponse = await fetch("https://api.nhle.com/stats/rest/en/team", {
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const teams = teamsResponse?.ok
    ? teamsSchema.safeParse(await teamsResponse.json())
    : null;
  const profile = projectNhlPlayerProfile(
    await response.json(),
    teams?.success ? teams.data.data : [],
  );
  if (includeStats && profile.position !== "G" && teams?.success) {
    const numericPlayerId = Number(playerId);
    const franchiseByName = new Map<string, number>();
    for (const team of teams.data.data)
      if (team.franchiseId != null)
        franchiseByName.set(team.fullName, team.franchiseId);

    const scopes = new Map<
      string,
      { franchiseId: number; phase: number; minSeason: number; maxSeason: number }
    >();
    for (const row of profile.seasonTotals) {
      if (row.gameTypeId !== 2 && row.gameTypeId !== 3) continue;
      const franchiseId = row.teamName?.default
        ? franchiseByName.get(row.teamName.default)
        : undefined;
      if (franchiseId == null) continue;
      const key = `${franchiseId}:${row.gameTypeId}`;
      const existing = scopes.get(key);
      if (existing) {
        existing.minSeason = Math.min(existing.minSeason, row.season);
        existing.maxSeason = Math.max(existing.maxSeason, row.season);
      } else {
        scopes.set(key, {
          franchiseId,
          phase: row.gameTypeId,
          minSeason: row.season,
          maxSeason: row.season,
        });
      }
    }

    const pageSchema = z.object({
      total: z.number().int().nonnegative().optional(),
      data: z.array(
        z.object({
          playerId: z.number(),
          seasonId: z.number(),
          hits: z.number().nullish(),
          blockedShots: z.number().nullish(),
        }),
      ),
    });

    const readPage = async (
      franchiseId: number,
      phase: number,
      minSeason: number,
      maxSeason: number,
      start: number,
    ) => {
      const params = new URLSearchParams({
        isAggregate: "false",
        isGame: "false",
        start: String(start),
        limit: "100",
        sort: JSON.stringify([
          { property: "playerId", direction: "ASC" },
          { property: "seasonId", direction: "ASC" },
        ]),
        cayenneExp: `franchiseId=${franchiseId} and gameTypeId=${phase} and seasonId<=${maxSeason} and seasonId>=${minSeason}`,
      });
      const response = await fetch(
        `https://api.nhle.com/stats/rest/en/skater/realtime?${params}`,
        {
          next: { revalidate: NHL_PLAYER_REFRESH_SECONDS },
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) return null;
      const parsed = pageSchema.safeParse(await response.json());
      return parsed.success ? parsed.data : null;
    };

    const statsByScopeSeason = new Map<
      string,
      { hits?: number | null; blockedShots?: number | null }
    >();
    for (const { franchiseId, phase, minSeason, maxSeason } of scopes.values()) {
      try {
        for (let start = 0; start < 5000; start += 100) {
          const page = await readPage(
            franchiseId,
            phase,
            minSeason,
            maxSeason,
            start,
          );
          if (!page) break;
          for (const row of page.data)
            if (row.playerId === numericPlayerId)
              statsByScopeSeason.set(
                `${franchiseId}:${phase}:${row.seasonId}`,
                {
                  hits: row.hits,
                  blockedShots: row.blockedShots,
                },
              );
          const total = page.total ?? page.data.length;
          if (start + 100 >= total || !page.data.length) break;
        }
      } catch {
        /* Base stats stay usable when supplemental reports are unavailable. */
      }
    }

    for (const row of profile.seasonTotals) {
      const franchiseId = row.teamName?.default
        ? franchiseByName.get(row.teamName.default)
        : undefined;
      if (franchiseId == null) continue;
      const detail = statsByScopeSeason.get(
        `${franchiseId}:${row.gameTypeId}:${row.season}`,
      );
      if (detail) {
        row.hits = detail.hits;
        row.blockedShots = detail.blockedShots;
      }
    }
  }
  return profile;
}

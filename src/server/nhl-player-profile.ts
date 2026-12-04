import "server-only";
import {
  NHL_PLAYER_REFRESH_SECONDS,
  projectNhlPlayerProfile,
} from "../lib/utils/features/nhl-player-profile";
import { z } from "zod";

const teamsSchema = z.object({
  data: z.array(
    z.object({ id: z.number(), fullName: z.string(), triCode: z.string() }),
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
  if (includeStats && profile.position !== "G") {
    const reports = await Promise.all(
      [2, 3].map(async (phase) => {
        try {
          const params = new URLSearchParams({
            isAggregate: "false",
            isGame: "false",
            limit: "100",
            cayenneExp: `playerId=${playerId} and gameTypeId=${phase}`,
          });
          const response = await fetch(
            `https://api.nhle.com/stats/rest/en/skater/realtime?${params}`,
            {
              next: { revalidate: NHL_PLAYER_REFRESH_SECONDS },
              signal: AbortSignal.timeout(10000),
            },
          );
          if (!response.ok) return [];
          const result = z
            .object({
              data: z.array(
                z.object({
                  seasonId: z.number(),
                  teamAbbrevs: z.string(),
                  hits: z.number().nullish(),
                  blockedShots: z.number().nullish(),
                }),
              ),
            })
            .safeParse(await response.json());
          return result.success
            ? result.data.data.map((row) => ({ ...row, phase }))
            : [];
        } catch {
          return [];
        }
      }),
    );
    for (const row of profile.seasonTotals) {
      const report = reports
        .flat()
        .find(
          (item) =>
            item.seasonId === row.season &&
            item.phase === row.gameTypeId &&
            row.teamLogo?.endsWith(`/${item.teamAbbrevs}_light.svg`),
        );
      if (report) {
        row.hits = report.hits;
        row.blockedShots = report.blockedShots;
      }
    }
    // Reports aggregate traded seasons; filter by team to recover each stint.
    const splitRequests = new Map<string, { teamId: number; phase: number }>();
    for (const row of profile.seasonTotals) {
      const aggregate = reports
        .flat()
        .find(
          (item) =>
            item.seasonId === row.season &&
            item.phase === row.gameTypeId &&
            item.teamAbbrevs.includes(","),
        );
      const team = teams?.success
        ? teams.data.data.find(
            (team) => team.fullName === row.teamName?.default,
          )
        : undefined;
      if (aggregate && team)
        splitRequests.set(`${team.id}:${row.gameTypeId}`, {
          teamId: team.id,
          phase: row.gameTypeId,
        });
    }
    await Promise.all(
      [...splitRequests.values()].map(async ({ teamId, phase }) => {
        try {
          const params = new URLSearchParams({
            isAggregate: "false",
            isGame: "false",
            limit: "100",
            cayenneExp: `playerId=${playerId} and gameTypeId=${phase} and teamId=${teamId}`,
          });
          const response = await fetch(
            `https://api.nhle.com/stats/rest/en/skater/realtime?${params}`,
            {
              next: { revalidate: NHL_PLAYER_REFRESH_SECONDS },
              signal: AbortSignal.timeout(10000),
            },
          );
          if (!response.ok) return;
          const result = z
            .object({
              data: z.array(
                z.object({
                  seasonId: z.number(),
                  hits: z.number().nullish(),
                  blockedShots: z.number().nullish(),
                }),
              ),
            })
            .safeParse(await response.json());
          const team = teams?.success
            ? teams.data.data.find((team) => team.id === teamId)
            : undefined;
          if (result.success && team)
            for (const row of profile.seasonTotals) {
              if (
                row.gameTypeId !== phase ||
                row.teamName?.default !== team.fullName
              )
                continue;
              const detail = result.data.data.find(
                (item) => item.seasonId === row.season,
              );
              if (detail) {
                row.hits = detail.hits;
                row.blockedShots = detail.blockedShots;
              }
            }
        } catch {
          /* Base stats stay usable when supplemental reports are unavailable. */
        }
      }),
    );
  }
  return profile;
}

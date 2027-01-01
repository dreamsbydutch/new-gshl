import "server-only";
import {
  NHL_PLAYER_REFRESH_SECONDS,
  projectNhlPlayerProfile,
} from "../lib/utils/features/nhl-player-profile";
import {
  readNhlTeams,
  readNhlWeb,
  readPhysicalStats,
} from "./nhl-player-stats";

export async function getNhlPlayerProfile(
  playerId: string,
  includeStats = false,
) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  const landing = await readNhlWeb(
    `player/${playerId}/landing`,
    NHL_PLAYER_REFRESH_SECONDS,
    "NHL player",
  );
  const teams = await readNhlTeams();
  const profile = projectNhlPlayerProfile(landing, teams);
  if (includeStats && profile.position !== "G" && teams.length) {
    const franchiseByName = new Map<string, number>();
    for (const team of teams)
      if (team.franchiseId != null)
        franchiseByName.set(team.fullName, team.franchiseId);

    const scopes = new Map<
      string,
      {
        franchiseId: number;
        phase: number;
        minSeason: number;
        maxSeason: number;
      }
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

    const statsByScopeSeason = new Map<
      string,
      { hits?: number | null; blockedShots?: number | null }
    >();
    for (const scope of scopes.values())
      for (const row of await readPhysicalStats({
        ...scope,
        playerId: Number(playerId),
        by: "seasonId",
        revalidate: NHL_PLAYER_REFRESH_SECONDS,
      }))
        statsByScopeSeason.set(
          `${scope.franchiseId}:${scope.phase}:${row.seasonId}`,
          { hits: row.hits, blockedShots: row.blockedShots },
        );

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

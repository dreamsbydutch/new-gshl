"use client";

import { lastNightDate } from "@gshl-utils/features/lineup-shame";
import { useTeamSeasonStats } from "../main/useTeam";
import { useLineupShameStats } from "../main/useLineupShameStats";
import { useLeagueToday } from "./useLeagueToday";

export function useLineupShame(seasonId: string) {
  const recentDate = useLeagueToday(lastNightDate);
  const rankings = useLineupShameStats(seasonId, recentDate);
  const { data: seasonStats } = useTeamSeasonStats({
    seasonId,
    enabled: Boolean(seasonId),
  });
  const addsByTeam = new Map<string, number>();
  for (const row of seasonStats) {
    if (row.ADD == null) continue;
    const adds = Number(row.ADD);
    if (Number.isFinite(adds))
      addsByTeam.set(
        row.gshlTeamId,
        (addsByTeam.get(row.gshlTeamId) ?? 0) + adds,
      );
  }
  return { ...rankings, addsByTeam };
}

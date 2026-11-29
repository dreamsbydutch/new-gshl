"use client";

import { useEffect, useState } from "react";
import { lastNightDate } from "@gshl-utils/features/lineup-shame";
import { useTeamSeasonStats } from "../main/useTeam";
import { useLineupShameStats } from "../main/useLineupShameStats";

export function useLineupShame(seasonId: string) {
  const [recentDate, setRecentDate] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => setRecentDate(lastNightDate(new Date()));
    refresh();
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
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

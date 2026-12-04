"use client";

import { useState } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import { usePlayersByIds } from "../main/usePlayer";
import { usePlayerStats } from "../main/usePlayerStats";
import { useSeasons } from "../main/useSeason";
import { useTeams } from "../main/useTeam";
import { useWeeks } from "../main/useWeek";
import { useContracts } from "../main/useContract";
import {
  useNhlPlayerProfile,
  useNhlPlayerStats,
} from "../main/useNhlPlayerProfile";

export function usePlayerProfile(
  playerId: string,
  context: PlayerProfileContext,
  tab = "overview",
) {
  const loadStats = ["overview", "stats", "performance"].includes(tab);
  const playerQuery = usePlayersByIds([playerId]);
  const seasons = useSeasons({ orderBy: { year: "desc" } });
  const [selectedSeason, setSelectedSeason] = useState(context.seasonId);
  const seasonId =
    selectedSeason ??
    seasons.data.find((season) => season.isActive && !season.nhlOnly)?.id ??
    seasons.data.find((season) => !season.nhlOnly)?.id;
  const contracts = useContracts({
    filters: { playerIds: [playerId], seasonIds: seasonId ? [seasonId] : [] },
    enabled: Boolean(seasonId) && tab === "overview",
  });
  const stats = usePlayerStats({
    playerId,
    seasonId,
    enabled: Boolean(seasonId) && loadStats,
    includeDaily: false,
    includeTotals: tab !== "performance",
    includeSplits: false,
  });
  const dayStats = usePlayerStats({
    playerId,
    seasonId: context.seasonId,
    weekId: context.weekId,
    enabled:
      Boolean(context.seasonId && context.weekId) && tab === "performance",
    includeWeekly: false,
    includeSplits: false,
    includeTotals: false,
  });
  const weeks = useWeeks({ seasonId, enabled: Boolean(seasonId) && loadStats });
  const teams = useTeams({
    seasonId,
    teamId: tab === "performance" ? context.teamId : undefined,
    enabled: Boolean(seasonId) && loadStats,
  });
  const player = playerQuery.data[0];
  const nhl = useNhlPlayerProfile(player?.nhlApiId);
  const nhlStats = useNhlPlayerStats(player?.nhlApiId, tab === "nhl");
  const seasonTotals = stats.totals;
  const weekly = [...stats.weekly].sort(
    (a, b) =>
      (weeks.data.find((week) => week.id === b.weekId)?.weekNum ?? 0) -
      (weeks.data.find((week) => week.id === a.weekId)?.weekNum ?? 0),
  );
  const contextualWeek =
    context.seasonId === seasonId ? context.weekId : undefined;
  return {
    player,
    nhl,
    nhlStats,
    contracts: contracts.data,
    seasons: seasons.data.filter((season) => !season.nhlOnly),
    seasonId,
    setSelectedSeason,
    seasonTotals,
    weekly,
    daily: dayStats.daily
      .filter(
        (row) =>
          row.weekId === contextualWeek &&
          (!context.teamId || row.gshlTeamId === context.teamId),
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
    focusedWeekly: weekly.filter(
      (row) =>
        row.weekId === contextualWeek &&
        (!context.teamId || row.gshlTeamId === context.teamId),
    ),
    weeks: weeks.data,
    teams: teams.data,
    isLoading:
      playerQuery.isLoading ||
      seasons.isLoading ||
      contracts.isLoading ||
      stats.status.isLoading ||
      dayStats.status.isLoading ||
      weeks.isLoading ||
      teams.isLoading,
  };
}

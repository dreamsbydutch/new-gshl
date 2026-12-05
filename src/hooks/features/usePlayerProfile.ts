"use client";

import { useState } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import { usePlayersByIds } from "../main/usePlayer";
import {
  usePlayerNhlStatsByPlayers,
  useSeasonNhlStats,
  usePlayerStats,
} from "../main/usePlayerStats";
import { useSeasons } from "../main/useSeason";
import {
  nhlSeasonPeerSnapshot,
  seasonPeerSnapshot,
} from "@gshl-utils/features/player-season-peers";
import {
  useNhlPlayerProfile,
  useNhlPlayerStats,
} from "../main/useNhlPlayerProfile";

export function usePlayerProfile(
  playerId: string,
  context: PlayerProfileContext,
  tab = "overview",
) {
  const loadStats = tab === "performance";
  const playerQuery = usePlayersByIds([playerId]);
  const seasons = useSeasons({ orderBy: { year: "desc" } });
  const [selectedSeason, setSelectedSeason] = useState(context.seasonId);
  const seasonId =
    selectedSeason ??
    seasons.data.find((season) => season.isActive && !season.nhlOnly)?.id ??
    seasons.data.find((season) => !season.nhlOnly)?.id;

  const stats = usePlayerStats({
    playerId: tab === "overview" ? undefined : playerId,
    seasonId,
    enabled: Boolean(seasonId) && (loadStats || tab === "overview"),
    includeDaily: false,
    includeWeekly: loadStats,
    includeTotals: tab === "overview",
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
  const player = playerQuery.data[0];
  const nhl = useNhlPlayerProfile(player?.nhlApiId);
  const nhlStats = useNhlPlayerStats(player?.nhlApiId, tab === "nhl");
  const nhlRatings = usePlayerNhlStatsByPlayers([playerId], tab === "nhl");
  const yearById = new Map(seasons.data.map((s) => [s.id, Number(s.year)]));
  const nhlSeasonRatings = new Map(
    nhlRatings.data.map((row) => [
      yearById.get(row.seasonId),
      row.seasonRating,
    ]),
  );
  const season = seasons.data.find((s) => s.id === seasonId);
  const nhlPeers = useSeasonNhlStats(tab === "overview" ? seasonId : undefined);
  const seasonTotals = stats.totals;
  const contextualWeek =
    context.seasonId === seasonId ? context.weekId : undefined;
  return {
    player,
    nhl,
    nhlStats,
    nhlSeasonRatings,
    nhlSnapshot:
      tab === "overview"
        ? nhlSeasonPeerSnapshot(nhlPeers.data, playerId, season)
        : null,
    snapshot:
      tab === "overview"
        ? seasonPeerSnapshot(seasonTotals, playerId, season)
        : null,
    seasons: seasons.data.filter((season) => !season.nhlOnly),
    seasonId,
    setSelectedSeason,
    daily: dayStats.daily
      .filter(
        (row) =>
          row.weekId === contextualWeek &&
          (!context.teamId || row.gshlTeamId === context.teamId),
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
    focusedWeekly: stats.weekly.filter(
      (row) =>
        row.weekId === contextualWeek &&
        (!context.teamId || row.gshlTeamId === context.teamId),
    ),
    isLoading:
      playerQuery.isLoading ||
      seasons.isLoading ||
      nhlPeers.isLoading ||
      stats.status.isLoading ||
      dayStats.status.isLoading,
  };
}

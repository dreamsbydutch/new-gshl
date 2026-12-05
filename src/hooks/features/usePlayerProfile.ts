"use client";

import { usePlayerGameLog } from "../main/usePlayerGameLog";
import { recentGameTotals } from "@gshl-utils/features/player-game-log";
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
  const regularSeason = season
    ? (Number(season.year) - 1) * 10000 + Number(season.year)
    : undefined;
  const recentLog = usePlayerGameLog(
    tab === "overview" && regularSeason ? player?.nhlApiId : undefined,
    regularSeason,
  );
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const end = season?.endDate ? new Date(season.endDate) : undefined;
  const endKey =
    end && Number.isFinite(end.getTime())
      ? end.toISOString().slice(0, 10)
      : today;
  const through = endKey < today ? endKey : today;
  const recent =
    recentLog.data && recentLog.data.seasonId === regularSeason
      ? {
          fortnight: recentGameTotals(recentLog.data.gameLog, through, 14),
          month: recentGameTotals(recentLog.data.gameLog, through, 28),
        }
      : null;
  const nhlPeers = useSeasonNhlStats(tab === "overview" ? seasonId : undefined);
  const seasonTotals = stats.totals;
  const contextualWeek =
    context.seasonId === seasonId ? context.weekId : undefined;
  return {
    player,
    nhl,
    nhlStats,
    nhlSeasonRatings,
    recent,
    recentLoading: recentLog.isLoading,
    recentError: recentLog.error,
    through,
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

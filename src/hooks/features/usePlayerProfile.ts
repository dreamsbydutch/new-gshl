"use client";
import { useLeagueToday } from "./useLeagueToday";

import { overviewSeasonGP } from "@gshl-utils/features/nhl-player-profile";
import { useTeams } from "../main/useTeam";
import { useContracts } from "../main/useContract";
import { isPlayingContract } from "@gshl-utils/domain/contracts";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { useNHLResource } from "../main/useNHL";
import { periodRanksSchema } from "@gshl-utils/features/nhl-period-ranks";
import { useState } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import { usePlayersByIds } from "../main/usePlayer";
import {
  usePlayerNhlStatsByPlayers,
  useSeasonNhlStats,
  usePlayerStats,
} from "../main/usePlayerStats";
import { useSeasons } from "../main/useSeason";
import { usePlayerGameLog } from "../main/usePlayerGameLog";
import {
  recentGameTotals,
  playerSeasonColumns,
} from "@gshl-utils/features/player-game-log";
import { nhlSeasonPeerSnapshot } from "@gshl-utils/features/player-season-peers";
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
    playerId,
    seasonId,
    enabled: Boolean(seasonId) && loadStats,
    includeDaily: false,
    includeWeekly: loadStats,
    includeTotals: false,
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
  const nhlStats = useNhlPlayerStats(
    player?.nhlApiId,
    tab === "nhl" || tab === "overview",
  );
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
  const today = useLeagueToday();
  const contracts = useContracts({
    enabled: tab === "overview",
    filters: { playerIds: [playerId] },
    sort: { by: "startDate", direction: "desc" },
  });
  const currentContract = contracts.data.find((c) => {
    const start = normalizeDateOnlyValue(c.startDate);
    const expiry = normalizeDateOnlyValue(c.expiryDate);
    return (
      isPlayingContract(c) &&
      start &&
      expiry &&
      start <= today &&
      today <= expiry
    );
  });
  const activeSeason = seasons.data.find((s) => s.isActive && !s.nhlOnly);
  const expiryDate = normalizeDateOnlyValue(currentContract?.expiryDate);
  const remainingContractYears =
    expiryDate && activeSeason
      ? Math.max(
          1,
          Number(expiryDate.slice(0, 4)) - Number(activeSeason.year) + 1,
        )
      : null;
  const currentTeams = useTeams({
    enabled: Boolean(currentContract?.ownerId && activeSeason),
    ownerId: currentContract?.ownerId,
    seasonId: activeSeason?.id,
  });
  const end = season?.endDate ? new Date(season.endDate) : undefined;
  const endKey =
    end && Number.isFinite(end.getTime())
      ? end.toISOString().slice(0, 10)
      : today;
  const through = !season?.isActive && endKey < today ? endKey : today;
  const nhlPeers = useSeasonNhlStats(tab === "overview" ? seasonId : undefined);
  const storedSnapshot =
    tab === "overview"
      ? nhlSeasonPeerSnapshot(nhlPeers.data, playerId, season)
      : null;
  const periodUrl =
    tab === "overview" &&
    player?.nhlApiId &&
    regularSeason &&
    (player.isActive || !season?.isActive)
      ? `/api/nhl/period-ranks?player=${player.nhlApiId}&season=${regularSeason}&group=${storedSnapshot?.position ?? player.posGroup}`
      : null;
  const base = periodUrl && `${periodUrl}&end=${through}`;
  const week = useNHLResource(base && base + "&days=7", periodRanksSchema, 60);
  const fortnight = useNHLResource(
    base && base + "&days=14",
    periodRanksSchema,
    60,
  );
  const month = useNHLResource(
    base && base + "&days=28",
    periodRanksSchema,
    60,
  );
  const fullSeason = useNHLResource(
    base && base + "&days=season",
    periodRanksSchema,
    60,
  );
  const position = storedSnapshot?.position ?? player?.posGroup;
  const log = usePlayerGameLog(
    base ? player?.nhlApiId : undefined,
    regularSeason,
  );
  const featured = nhl.data?.featuredStats;
  const officialGP =
    featured && featured.season === regularSeason
      ? featured.regularSeason?.subSeason?.gamesPlayed
      : null;
  const selectedLog = log.data?.seasonId === regularSeason ? log.data : null;
  const seasonTotals = selectedLog
    ? recentGameTotals(selectedLog.gameLog, today, "season")
    : null;
  const seasonGP = overviewSeasonGP(
    nhlStats.data?.seasonTotals ?? nhl.data?.seasonTotals ?? [],
    regularSeason,
    officialGP,
    storedSnapshot?.appearanceRank?.value,
    fullSeason.data?.metrics.GP?.value,
    seasonTotals?.GP,
  );
  const nhlSnapshot =
    season &&
    position &&
    (seasonGP != null ||
      storedSnapshot ||
      (base &&
        (fullSeason.data?.played !== false || !!log.data?.gameLog.length)))
      ? {
          position,
          categories: playerSeasonColumns(season.categories, position === "G"),
        }
      : null;
  const rows = (
    [
      ["Last week", 7, week.data],
      ["Last 2 weeks", 14, fortnight.data],
      ["Last 4 weeks", 28, month.data],
      ["Season", "season", fullSeason.data],
    ] as const
  ).map(([label, days, report]) => {
    const totals =
      days === "season"
        ? seasonTotals
        : selectedLog
          ? recentGameTotals(selectedLog.gameLog, through, days)
          : null;
    const fallback =
      days === "season" && !report?.played ? storedSnapshot : null;
    const knownGP =
      fallback?.appearanceRank?.value ?? report?.metrics.GP?.value;
    const useLog = totals && (knownGP == null || totals.GP > knownGP);
    const fields = [
      "GP" as const,
      ...(nhlSnapshot?.categories.map((c) => c.field) ?? []),
    ];
    return {
      label,
      played: useLog ? totals.GP > 0 : fallback ? true : report?.played,
      rating:
        days === "season" ? storedSnapshot?.rating : report?.metrics.Rating,
      metrics: fields.map((field) => {
        const metric = fallback
          ? field === "GP"
            ? fallback.appearanceRank
            : fallback.categories.find((c) => c.field === field)?.result
          : report?.metrics[field];
        const logged =
          totals && (totals.GP > 0 || field === "GP") ? totals[field] : null;
        let value = useLog ? logged : (metric?.value ?? logged);
        if (field === "GP" && days === "season") {
          value = seasonGP;
        }
        return {
          value,
          rank: !useLog && value === metric?.value ? metric?.rank : undefined,
          count: metric?.count,
        };
      }),
    };
  });
  const contextualWeek =
    context.seasonId === seasonId ? context.weekId : undefined;
  return {
    player,
    nhl,
    nhlStats,
    nhlSeasonRatings,
    currentContract,
    remainingContractYears,
    currentTeam: currentTeams.data[0],
    contractsLoading: contracts.isLoading || currentTeams.isLoading,
    rows,
    recentLoading:
      fullSeason.isLoading ||
      week.isLoading ||
      fortnight.isLoading ||
      month.isLoading,
    recentError:
      fullSeason.error ?? week.error ?? fortnight.error ?? month.error,
    through,
    periodUrl,
    trendStartDate: normalizeDateOnlyValue(season?.startDate),
    trendEndDate: normalizeDateOnlyValue(season?.endDate),
    nhlSnapshot,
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

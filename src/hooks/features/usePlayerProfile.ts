"use client";
import { useLeagueToday } from "./useLeagueToday";

import { overviewSeasonGP } from "@gshl-utils/features/nhl-player-profile";
import { useTeams } from "../main/useTeam";
import { useContracts } from "../main/useContract";
import { isPlayingContract } from "@gshl-utils/domain/contracts";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { useNHLResource } from "../main/useNHL";
import { rollingRanksSchema } from "@gshl-utils/features/nhl-period-ranks";
import { useState } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import { usePlayersByIds } from "../main/usePlayer";
import { usePlayerInternationalHistory } from "../main/usePlayerInternationalHistory";
import {
  usePlayerNhlStatsByPlayers,
  useSeasonNhlStats,
  usePeerRanks,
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
  compareRanks = false,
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
  const international = usePlayerInternationalHistory(
    playerId,
    tab === "international" && !!player,
  );
  const nhl = useNhlPlayerProfile(player?.nhlApiId);
  const nhlStats = useNhlPlayerStats(player?.nhlApiId, tab === "nhl");
  const nhlRatings = usePlayerNhlStatsByPlayers(
    [playerId],
    tab === "nhl" || tab === "overview",
  );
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
  const inProgress = (s?: { isActive: boolean; endDate: string }) =>
    !!s?.isActive && (normalizeDateOnlyValue(s.endDate) ?? "") >= today;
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
  const compareSeason =
    tab === "overview" && compareRanks ? seasonId : undefined;
  const selectedLine = nhlRatings.data.find(
    (row) => row.seasonId === seasonId && Number(row.GP) > 0,
  );
  const ranks = usePeerRanks(compareSeason, selectedLine?.posGroup);
  // Historical seasons without a published distribution retain the original calculation.
  const nhlPeers = useSeasonNhlStats(
    ranks.fields === null ? compareSeason : undefined,
  );
  const storedSnapshot =
    tab === "overview"
      ? nhlSeasonPeerSnapshot(
          compareSeason && ranks.fields === null
            ? nhlPeers.data
            : nhlRatings.data,
          playerId,
          season,
          compareSeason && ranks.fields !== null
            ? (ranks.fields ?? [])
            : undefined,
        )
      : null;
  const periodUrl =
    tab === "overview" &&
    player?.nhlApiId &&
    regularSeason &&
    (player.isActive || !season?.isActive)
      ? `/api/nhl/period-ranks?player=${player.nhlApiId}&season=${regularSeason}&group=${storedSnapshot?.position ?? player.posGroup}`
      : null;
  const base = periodUrl && `${periodUrl}&end=${through}`;
  const rolling = useNHLResource(
    compareRanks && base ? base + "&days=rolling" : null,
    rollingRanksSchema,
    900,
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
    seasonTotals?.GP,
  );
  const nhlSnapshot =
    season && position && (seasonGP != null || storedSnapshot || base)
      ? {
          position,
          categories: playerSeasonColumns(season.categories, position === "G"),
        }
      : null;
  const rows = (
    [
      ["Last week", 7, rolling.data?.week],
      ["Last 2 weeks", 14, rolling.data?.fortnight],
      ["Last 4 weeks", 28, rolling.data?.month],
      [inProgress(season) ? "Season to date" : "Season", "season", null],
    ] as const
  ).map(([label, days, report]) => {
    const totals =
      days === "season"
        ? seasonTotals
        : selectedLog
          ? recentGameTotals(selectedLog.gameLog, through, days)
          : null;
    const fallback = days === "season" ? storedSnapshot : null;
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
      ratingLabel: days === "season" ? "Season Grade" : "Position percentile",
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
          rank:
            compareRanks && !useLog && value === metric?.value
              ? metric?.rank
              : undefined,
          count: metric?.count,
        };
      }),
    };
  });
  const contextualWeek =
    context.seasonId === seasonId ? context.weekId : undefined;
  return {
    player,
    international,
    nhl,
    nhlStats,
    nhlSeasonRatings,
    inProgressNhlSeasonId:
      activeSeason && inProgress(activeSeason)
        ? `${Number(activeSeason.year) - 1}${activeSeason.year}`
        : undefined,
    currentContract,
    remainingContractYears,
    currentTeam: currentTeams.data[0],
    contractsLoading: contracts.isLoading || currentTeams.isLoading,
    rows,
    recentLoading: rolling.isLoading || log.isLoading,
    recentError:
      log.error ??
      (compareRanks &&
      !rolling.isLoading &&
      (!rolling.data?.week || !rolling.data.fortnight || !rolling.data.month)
        ? "Some recent NHL peer ranks are unavailable. Recent totals use the game log."
        : undefined),
    trendAvailable: compareRanks && !!rolling.data?.week,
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
      ranks.isLoading ||
      nhlPeers.isLoading ||
      stats.status.isLoading ||
      dayStats.status.isLoading,
  };
}

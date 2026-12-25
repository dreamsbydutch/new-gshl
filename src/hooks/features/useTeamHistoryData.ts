"use client";

import { useMemo, useState } from "react";
import {
  parseGameTypeValue,
  filterTeamHistorySeasons,
  parseIdValue,
  buildOwnerOptions,
  calculateWinLossRecord,
  GAME_TYPE_OPTIONS,
} from "@gshl-utils";
import type {
  UseTeamHistoryDataOptions,
  UseTeamHistoryDataResult,
} from "@gshl-types";
import { useTeamHistorySummary } from "@gshl-hooks";
import { historyResult } from "@gshl-utils/features/team-history";
import { useScheduleData } from "./useScheduleData";

/**
 * Hook for team history data with filtering controls.
 * Provides schedule data, filter states, and win/loss records for a team.
 *
 * @param options - Configuration options
 * @returns Team history data with filter states and computed values
 *
 * @example
 * ```tsx
 * const {
 *   schedule,
 *   winLossRecord,
 *   gameTypeValue,
 *   setGameTypeValue,
 *   isDataReady
 * } = useTeamHistoryData({ teamInfo: currentTeam });
 * ```
 */
export function useTeamHistoryData(
  options: UseTeamHistoryDataOptions,
): UseTeamHistoryDataResult {
  const { teamInfo } = options;

  const [venue, setVenue] = useState("");
  const [outcome, setOutcome] = useState("");
  const [gameTypeValue, setGameTypeValue] = useState("");
  const [ownerValue, setOwnerValue] = useState("");
  const [seasonSelection, setSelectedSeasonIds] = useState<string[] | null>(
    null,
  );

  const historyQuery = useTeamHistorySummary({
    ownerId: teamInfo.ownerId,
    enabled: Boolean(teamInfo.ownerId),
  });
  const { matchups: fullSchedule, seasons, teams, weeks } = historyQuery.data;

  const seasonOptions = useMemo(
    () => [...seasons].sort((a, b) => Number(b.year) - Number(a.year)),
    [seasons],
  );
  const selectedSeasonIds = useMemo(
    () => seasonSelection ?? seasonOptions.map((s) => s.id),
    [seasonSelection, seasonOptions],
  );

  const gameType = useMemo(
    () => parseGameTypeValue(gameTypeValue),
    [gameTypeValue],
  );

  const { data: unfilteredSchedule } = useScheduleData({
    ownerID: teamInfo.ownerId ?? undefined,
    gameType,

    allMatchups: fullSchedule,
    teams,
    weeks,
    seasons,
  });

  const filtered = useMemo(() => {
    const byId = new Map(teams.map((t) => [t.id, t]));
    return filterTeamHistorySeasons(
      unfilteredSchedule,
      selectedSeasonIds,
    ).filter((game) => {
      const home = byId.get(game.homeTeamId)?.ownerId === teamInfo.ownerId;
      return (
        (!venue || venue === (home ? "Home" : "Away")) &&
        (!outcome || outcome === historyResult(game, home))
      );
    });
  }, [
    teams,
    unfilteredSchedule,
    selectedSeasonIds,
    teamInfo.ownerId,
    venue,
    outcome,
  ]);

  const ownerOptions = useMemo(() => {
    return buildOwnerOptions(fullSchedule, teams, teamInfo);
  }, [fullSchedule, teams, teamInfo]);

  const { schedule, opponents } = useMemo(() => {
    const byId = new Map(teams.map((t) => [t.id, t.ownerId]));
    const opponentId = (g: (typeof filtered)[number]) =>
      byId.get(g.homeTeamId) === teamInfo.ownerId
        ? byId.get(g.awayTeamId)
        : byId.get(g.homeTeamId);
    const selected = parseIdValue(ownerValue);
    const opponents = ownerOptions
      .slice(1)
      .flatMap((option) => {
        const games = filtered.filter((g) => opponentId(g) === option[1]);
        const record = calculateWinLossRecord(
          games,
          teamInfo.ownerId ?? "",
          teams,
        );
        const played = record[0] + record[1] + record[2];
        return played
          ? [
              {
                name: option[0] ?? "",
                value: option.join(","),
                record: record.join("-"),
                played,
              },
            ]
          : [];
      })
      .sort((a, b) => b.played - a.played);
    return {
      schedule: selected
        ? filtered.filter((g) => opponentId(g) === selected)
        : filtered,
      opponents,
    };
  }, [teams, filtered, ownerValue, ownerOptions, teamInfo.ownerId]);

  const winLossRecord = useMemo(() => {
    if (teamInfo.ownerId == null) return [0, 0, 0] as [number, number, number];
    return calculateWinLossRecord(schedule, teamInfo.ownerId, teams);
  }, [schedule, teams, teamInfo.ownerId]);

  const isLoading = historyQuery.isLoading;
  const isDataReady = historyQuery.ready && !isLoading;

  return {
    seasonOptions,
    selectedSeasonIds,
    setSelectedSeasonIds,
    venue,
    setVenue,
    outcome,
    setOutcome,
    opponents,
    gameTypeValue,
    setGameTypeValue,
    ownerValue,
    setOwnerValue,

    // Options
    gameTypeOptions: GAME_TYPE_OPTIONS,
    ownerOptions,

    // Data
    schedule,
    teams,
    fullSchedule,
    winLossRecord,
    isDataReady,
    isLoading,
    error: null,
    ready: isDataReady,
  };
}

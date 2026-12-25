"use client";
import { useMemo, useState } from "react";
import { calculateWinLossRecord } from "@gshl-utils";
import {
  emptyHistoryFilters,
  filterOwnerMatchups,
} from "@gshl-utils/features/team-history";
import type {
  UseTeamHistoryDataOptions,
  UseTeamHistoryDataResult,
} from "@gshl-types";
import { useTeamHistorySummary } from "@gshl-hooks";
import { useLockerRoomTeamOptions } from "./useLockerRoomTeamOptions";
import { useScheduleData } from "./useScheduleData";

export function useTeamHistoryData({
  teamInfo,
}: UseTeamHistoryDataOptions): UseTeamHistoryDataResult {
  const [filters, setFilters] = useState(emptyHistoryFilters);
  const ownerId = teamInfo.ownerId ?? "";
  const { teamOptions, isLoading: catalogLoading } = useLockerRoomTeamOptions();
  const history = useTeamHistorySummary({ ownerId });
  const { matchups: fullSchedule, seasons, teams, weeks } = history.data;
  const { data: games } = useScheduleData({
    ownerID: ownerId,
    allMatchups: fullSchedule,
    teams,
    weeks,
    seasons,
  });
  const { groups, schedule } = useMemo(
    () =>
      filterOwnerMatchups(games, teams, seasons, ownerId, filters, teamOptions),
    [games, teams, seasons, ownerId, filters, teamOptions],
  );
  const winLossRecord = useMemo(
    () => calculateWinLossRecord(schedule, ownerId, teams),
    [schedule, ownerId, teams],
  );
  return {
    controls: {
      groups,
      filters,
      select: (key, values) =>
        setFilters((previous) => ({ ...previous, [key]: values })),
      toggle: (key, value) =>
        setFilters((previous) => {
          const values = previous[key];
          return {
            ...previous,
            [key]: values.includes(value)
              ? values.filter((v) => v !== value)
              : [...values, value],
          };
        }),
      reset: () => setFilters(emptyHistoryFilters),
    },
    schedule,
    teams,
    fullSchedule,
    winLossRecord,
    isDataReady: history.ready && !catalogLoading,
    isLoading: history.isLoading || catalogLoading,
    error: null,
    ready: history.ready && !catalogLoading,
  };
}

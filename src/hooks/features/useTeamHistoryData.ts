"use client";
import { useCallback, useMemo, useState } from "react";

import {
  buildHistorySchedule,
  emptyHistoryFilters,
  filterOwnerMatchups,
} from "@gshl-utils/features/team-history";
import type {
  HistoryFilterKey,
  UseTeamHistoryDataOptions,
  UseTeamHistoryDataResult,
} from "@gshl-types";
import { useTeamHistorySummary } from "@gshl-hooks";
import { useLockerRoomTeamOptions } from "./useLockerRoomTeamOptions";

export function useTeamHistoryData({
  teamInfo,
}: UseTeamHistoryDataOptions): UseTeamHistoryDataResult {
  const [filters, setFilters] = useState(emptyHistoryFilters);
  const ownerId = teamInfo.ownerId ?? "";
  const { teamOptions, isLoading: catalogLoading } = useLockerRoomTeamOptions();
  const history = useTeamHistorySummary({ ownerId });
  const { matchups: fullSchedule, seasons, teams } = history.data;
  const games = useMemo(
    () => buildHistorySchedule(history.data),
    [history.data],
  );
  const { groups, schedule, winLossRecord } = useMemo(
    () =>
      filterOwnerMatchups(games, teams, seasons, ownerId, filters, teamOptions),
    [games, teams, seasons, ownerId, filters, teamOptions],
  );
  const select = useCallback(
    (key: HistoryFilterKey, values: string[]) =>
      setFilters((previous) => ({ ...previous, [key]: values })),
    [],
  );
  const toggle = useCallback(
    (key: HistoryFilterKey, value: string) =>
      setFilters((previous) => {
        const values = previous[key];
        return {
          ...previous,
          [key]: values.includes(value)
            ? values.filter((v) => v !== value)
            : [...values, value],
        };
      }),
    [],
  );
  const reset = useCallback(() => setFilters(emptyHistoryFilters), []);
  const controls = useMemo(
    () => ({ groups, filters, select, toggle, reset }),
    [filters, groups, reset, select, toggle],
  );
  return {
    controls,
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

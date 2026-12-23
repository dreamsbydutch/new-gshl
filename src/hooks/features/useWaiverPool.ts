"use client";

import { useMemo, useState } from "react";
import { useWaivers } from "../main/useWaivers";
import { useNHLResource, useNHLSchedule } from "../main/useNHL";
import { useSeasonNhlStats } from "../main/usePlayerStats";
import { getTorontoDate } from "@gshl-utils/domain/contracts";
import { toNHLSeasonId } from "@gshl-utils/features/nhl";
import {
  type categoryPeriods,
  categoryReport,
  indexCategories,
  indexRosterRatings,
} from "@gshl-utils/features/roster-categories";
import {
  buildCurrentWeekDates,
  enrichWaiverPlayerTeams,
  filterWaiverPlayers,
  indexWeeklySchedule,
  sortWaiverPlayers,
  waiverColumns,
  nextWaiverSort,
} from "@gshl-utils/features/waivers";
import type { MarketPositionSlot } from "@gshl-lib/types/market-snapshot";
import type { WaiverSort, WaiverSortKey } from "@gshl-lib/types/waivers";

const PAGE_SIZE = 50;

export function useWaiverPool(
  seasonId: string,
  selectedPositions?: readonly MarketPositionSlot[],
) {
  const [search, setSearch] = useState("");
  const [requestedSort, setSort] = useState<WaiverSort>(() =>
    nextWaiverSort("overall"),
  );
  const [period, setPeriod] = useState<keyof typeof categoryPeriods>("season");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [addingPlayerId, setAddingPlayerId] = useState<string | null>(null);

  const waivers = useWaivers(seasonId, Boolean(seasonId));
  const { data } = waivers;
  const today = useMemo(() => getTorontoDate(new Date()), []);
  const week = useMemo(() => buildCurrentWeekDates(today), [today]);
  const nhlSeasonId = useMemo(() => {
    const now = new Date(`${today}T00:00:00Z`);
    return toNHLSeasonId(
      now.getUTCFullYear() + (now.getUTCMonth() >= 6 ? 1 : 0),
    );
  }, [today]);
  const scheduleQuery = useNHLSchedule(
    data?.players.length ? week.start : undefined,
    data?.players.length ? week.end : undefined,
    nhlSeasonId,
  );
  const { days: scheduleDays, remainingByTeam } = useMemo(
    () => indexWeeklySchedule(scheduleQuery.data, week.dates, today),
    [scheduleQuery.data, today, week.dates],
  );
  const season = useSeasonNhlStats(data?.players.length ? seasonId : undefined);
  const stats = useNHLResource(
    data?.players.length ? `/api/nhl/roster-categories?period=${period}` : null,
    categoryReport,
    300,
  );
  const ratingLookup = useMemo(
    () =>
      data?.players.length
        ? indexRosterRatings(period, season.data, stats.data ?? [])
        : undefined,
    [data?.players.length, period, season.data, stats.data],
  );
  const lookup = useMemo(() => indexCategories(stats.data ?? []), [stats.data]);

  const enrichedPlayers = useMemo(
    () =>
      enrichWaiverPlayerTeams(
        data?.players ?? [],
        season.data,
        stats.data ?? [],
      ),
    [data?.players, season.data, stats.data],
  );

  const base = useMemo(
    () =>
      filterWaiverPlayers(enrichedPlayers, {
        query: search,
        positions: selectedPositions,
      }),
    [enrichedPlayers, search, selectedPositions],
  );
  const columns = useMemo(() => waiverColumns(base), [base]);
  const sort = useMemo(() => {
    const key = requestedSort.key;
    if (
      key === "overall" ||
      key === "season" ||
      key === "name" ||
      (key === "games" ? scheduleDays.length > 0 : columns.includes(key))
    )
      return requestedSort;
    return nextWaiverSort("overall");
  }, [requestedSort, columns, scheduleDays.length]);
  const filteredPlayers = useMemo(
    () =>
      sortWaiverPlayers(base, sort.key, {
        direction: sort.direction,
        ratings: ratingLookup,
        period,
        remainingByTeam,
        lookup,
      }),
    [base, sort, ratingLookup, period, remainingByTeam, lookup],
  );

  const visiblePlayers = useMemo(
    () => filteredPlayers.slice(0, limit),
    [filteredPlayers, limit],
  );

  function updateSearch(value: string) {
    setSearch(value);
    setLimit(PAGE_SIZE);
  }

  function updateSort(value: WaiverSortKey) {
    setSort(nextWaiverSort(value, sort));
    setLimit(PAGE_SIZE);
  }

  function updatePeriod(value: keyof typeof categoryPeriods) {
    setPeriod(value);
    setLimit(PAGE_SIZE);
  }

  function loadMore() {
    setLimit((current) => current + PAGE_SIZE);
  }

  return {
    waivers,
    data,
    isLoading: waivers.isLoading,
    ratingsLoading: season.isLoading,
    stats,
    lookup,
    ratingLookup,
    search,
    setSearch: updateSearch,
    columns,
    sort,
    setSort: updateSort,
    period,
    setPeriod: updatePeriod,
    totalCount: data?.players.length ?? 0,
    filteredCount: filteredPlayers.length,
    visiblePlayers,
    hasMore: filteredPlayers.length > visiblePlayers.length,
    loadMore,
    canAdd: Boolean(data?.canAdd),
    viewerTeamName: data?.viewerTeamName ?? null,
    addingPlayerId,
    setAddingPlayerId,
    scheduleDays,
    remainingByTeam,
    scheduleUnavailable:
      Boolean(scheduleQuery.error) || scheduleQuery.data?.published === false,
  };
}

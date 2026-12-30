"use client";

import { useMemo } from "react";
import { useQueryRows } from "./useQueryRows";
import { combineQueryStates } from "@gshl-utils/core/query";
import { useQueries, useQuery } from "convex/react";
import type { RequestForQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type {
  PlayerCareerSplitStatLine,
  PlayerDayStatLine,
  PlayerNHLStatLine,
  PlayerSplitStatLine,
  PlayerTotalStatLine,
  PlayerWeekStatLine,
  UsePlayerStatsOptions,
  UsePlayerStatsResult,
} from "@gshl-types";

const EMPTY_DAY_STATS: PlayerDayStatLine[] = [];
const EMPTY_WEEK_STATS: PlayerWeekStatLine[] = [];
const EMPTY_SPLITS: PlayerSplitStatLine[] = [];
const EMPTY_TOTALS: PlayerTotalStatLine[] = [];
const EMPTY_CAREER_SPLITS: PlayerCareerSplitStatLine[] = [];
const EMPTY_NHL_STATS: PlayerNHLStatLine[] = [];
const EMPTY_RATINGS: FunctionReturnType<typeof api.frontend.nhlSeasonRatings> =
  [];

function state<T>(data: T[] | undefined, enabled: boolean) {
  return {
    data,
    isLoading: enabled && data === undefined,
  };
}

function normalizeTeamIds(teamIds: string[]) {
  return [...new Set(teamIds)].sort().join(",");
}

function parseTeamIds(teamIdsKey: string) {
  return teamIdsKey ? teamIdsKey.split(",") : [];
}

export function usePlayerStats(
  options: UsePlayerStatsOptions = {},
): UsePlayerStatsResult {
  const {
    playerId,
    seasonId,
    weekId,
    includeDaily = true,
    includeWeekly = true,
    includeSplits = true,
    includeTotals = true,
    enabled = true,
  } = options;
  const where: Record<string, unknown> = {};
  if (playerId) where.playerId = String(playerId);
  if (seasonId) where.seasonId = String(seasonId);
  if (weekId) where.weekId = String(weekId);
  const scoped = Object.keys(where).length > 0;
  const dailyEnabled = enabled && includeDaily && scoped;
  const weeklyEnabled = enabled && includeWeekly && scoped;
  const splitsEnabled =
    enabled && includeSplits && Boolean(playerId ?? seasonId);
  const totalsEnabled =
    enabled && includeTotals && Boolean(playerId ?? seasonId);

  const dailyResult = useQuery(
    api.frontend.playerDayStats,
    dailyEnabled ? { where } : "skip",
  );
  const weeklyResult = useQuery(
    api.frontend.playerWeekStats,
    weeklyEnabled ? { where } : "skip",
  );
  const splitWhere = { ...where };
  delete splitWhere.weekId;
  const splitsResult = useQuery(
    api.frontend.playerSplitStats,
    splitsEnabled ? { where: splitWhere } : "skip",
  );
  const totalsResult = useQuery(
    api.frontend.playerTotalStats,
    totalsEnabled ? { where: splitWhere } : "skip",
  );

  const daily = dailyResult as unknown as PlayerDayStatLine[] | undefined;
  const weekly = weeklyResult as unknown as PlayerWeekStatLine[] | undefined;
  const splits = splitsResult as unknown as PlayerSplitStatLine[] | undefined;
  const totals = totalsResult as unknown as PlayerTotalStatLine[] | undefined;
  const queries = {
    daily: state(daily, dailyEnabled),
    weekly: state(weekly, weeklyEnabled),
    splits: state(splits, splitsEnabled),
    totals: state(totals, totalsEnabled),
  };
  const status = combineQueryStates(...Object.values(queries));

  return {
    daily: daily ?? EMPTY_DAY_STATS,
    weekly: weekly ?? EMPTY_WEEK_STATS,
    splits: splits ?? EMPTY_SPLITS,
    totals: totals ?? EMPTY_TOTALS,
    ready: !status.isLoading,
    status,
    queries,
  };
}

export function useCareerSplits(
  options: { enabled?: boolean; teamIds?: string[] } = {},
) {
  const { enabled = true, teamIds = [] } = options;
  const teamIdsKey = normalizeTeamIds(teamIds);
  const uniqueTeamIds = useMemo(() => parseTeamIds(teamIdsKey), [teamIdsKey]);
  const result = useQuery(
    api.frontend.careerSplitsByTeams,
    enabled && uniqueTeamIds.length
      ? { teamIds: uniqueTeamIds as Id<"teams">[] }
      : "skip",
  );
  return {
    data:
      result === undefined
        ? EMPTY_CAREER_SPLITS
        : (result as unknown as PlayerCareerSplitStatLine[]),
    isLoading: enabled && uniqueTeamIds.length > 0 && result === undefined,
  };
}

export function usePlayerSplitsByTeams(
  options: { enabled?: boolean; teamIds?: string[] } = {},
) {
  const { enabled = true, teamIds = [] } = options;
  const teamIdsKey = normalizeTeamIds(teamIds);
  const uniqueTeamIds = useMemo(() => parseTeamIds(teamIdsKey), [teamIdsKey]);
  const queries = useMemo<RequestForQueries>(
    () =>
      enabled
        ? Object.fromEntries(
            uniqueTeamIds.map((teamId) => [
              teamId,
              {
                query: api.frontend.playerSplitStats,
                args: { where: { gshlTeamId: teamId } },
              },
            ]),
          )
        : {},
    [enabled, uniqueTeamIds],
  );
  const results = useQueries(queries);
  return useMemo(() => {
    const values = Object.values(results);
    const error = values.find(
      (value): value is Error => value instanceof Error,
    );

    return {
      data: values.flatMap((value) =>
        Array.isArray(value) ? (value as unknown as PlayerSplitStatLine[]) : [],
      ),
      isLoading: values.includes(undefined),
      error: error ?? null,
    };
  }, [results]);
}

export function usePlayerTotalsByPlayers(playerIds: string[], enabled = true) {
  const playerKey = enabled ? [...new Set(playerIds)].sort().join(",") : "";
  const queries = useMemo<RequestForQueries>(() => {
    const requests: RequestForQueries = {};
    if (!playerKey) return requests;
    const ids = playerKey.split(",");
    // Each ID expands to a career of season totals.
    for (let i = 0; i < ids.length; i += 20) {
      requests[i] = {
        query: api.frontend.playerTotalsByPlayers,
        args: { playerIds: ids.slice(i, i + 20) },
      };
    }
    return requests;
  }, [playerKey]);
  return useQueryRows<PlayerTotalStatLine>(queries);
}

export function usePlayerNhlStatsByPlayers(
  playerIds: string[],
  enabled = true,
) {
  const ids = useMemo(() => [...new Set(playerIds)].sort(), [playerIds]);
  const result = useQuery(
    api.frontend.playerNhlByPlayers,
    enabled && ids.length ? { playerIds: ids as Id<"players">[] } : "skip",
  );
  return {
    data:
      result === undefined
        ? EMPTY_NHL_STATS
        : (result as unknown as PlayerNHLStatLine[]),
    isLoading: enabled && ids.length > 0 && result === undefined,
  };
}

export function useRosterRankings(seasonId?: string) {
  return useQuery(
    api.frontend.rosterRankings,
    seasonId ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );
}

export function usePeerRanks(seasonId?: string, position?: string) {
  const enabled = Boolean(seasonId && position);
  const fields = useQuery(
    api.frontend.peerRanks,
    seasonId && position
      ? { seasonId: seasonId as Id<"seasons">, position }
      : "skip",
  );
  return { fields, isLoading: enabled && fields === undefined };
}

export function useSeasonNhlStats(seasonId?: string) {
  const result = useQuery(
    api.frontend.playerNhlStats,
    seasonId ? { where: { seasonId } } : "skip",
  );
  return {
    data:
      (result as unknown as PlayerNHLStatLine[] | undefined) ?? EMPTY_NHL_STATS,
    isLoading: Boolean(seasonId) && result === undefined,
  };
}

/** Compact league-wide grades, enough to rank any player. */
export function useSeasonRatings(seasonId?: string) {
  const data = useQuery(
    api.frontend.nhlSeasonRatings,
    seasonId ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );
  return {
    data: data ?? EMPTY_RATINGS,
    isLoading: Boolean(seasonId) && data === undefined,
  };
}

export function useLatestPlayerNhlStats(seasonId?: string, enabled = true) {
  const result = useQuery(
    api.frontend.latestPlayerNhlStats,
    enabled && seasonId ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );
  return {
    data:
      result === undefined
        ? EMPTY_NHL_STATS
        : (result as unknown as PlayerNHLStatLine[]),
    isLoading: enabled && Boolean(seasonId) && result === undefined,
  };
}

/** The previous scoring day may belong to the preceding matchup week. */
export function usePlayerDayStatsForDate(
  seasonId: string | null,
  date: string | null,
) {
  const rows = useQuery(
    api.frontend.playerDayStats,
    seasonId && date ? { where: { seasonId, date } } : "skip",
  );
  return (
    (rows as unknown as PlayerDayStatLine[] | undefined) ?? EMPTY_DAY_STATS
  );
}

export function usePlayerGameRatings(playerId: string, seasonId?: string) {
  const requests = useMemo((): RequestForQueries => {
    if (!seasonId) return {};
    const args = { where: { playerId, seasonId } };
    return {
      highlights: { query: api.frontend.playerDayHighlights, args },
      live: { query: api.frontend.playerDayStats, args },
    };
  }, [playerId, seasonId]);
  const { highlights, live } = useQueries(requests);
  const ratings = new Map<string, number>();
  for (const row of [highlights, live].flatMap((result) =>
    Array.isArray(result) ? (result as PlayerDayStatLine[]) : [],
  )) {
    if (
      typeof row.date === "string" &&
      typeof row.Rating === "number" &&
      Number(row.GP) > 0
    )
      ratings.set(row.date, row.Rating);
  }
  return {
    ratings,
    error: highlights instanceof Error || live instanceof Error,
  };
}

"use client";

import { useLayoutEffect, useMemo } from "react";
import {
  type RequestForQueries,
  useConvex,
  useMutation,
  useQuery,
} from "convex/react";
import { useQueryRows } from "./useQueryRows";
import { api } from "../../../convex/_generated/api";
import type {
  CollectionQueryResult,
  GSHLTeam,
  NHLTeam,
  Franchise,
  TeamDayStatLine,
  TeamWeekStatLine,
  TeamSeasonStatLine,
  UseTeamsOptions,
  UseNHLTeamsOptions,
  UseFranchisesOptions,
  UseTeamDayStatsOptions,
  UseTeamWeekStatsOptions,
  UseTeamSeasonStatsOptions,
} from "@gshl-types";

import type { Id } from "../../../convex/_generated/dataModel";

export function useSetArenaName(franchiseId: string) {
  const save = useMutation(api.frontend.setArenaName);
  return (arenaName: string) =>
    save({ franchiseId: franchiseId as Id<"franchises">, arenaName });
}

const seasonTeamsQuery = api.frontend.teams;
const seasonStatsQuery = api.frontend.teamSeasonStats;

const EMPTY_TEAMS: GSHLTeam[] = [];
const EMPTY_NHL_TEAMS: NHLTeam[] = [];
const EMPTY_FRANCHISES: Franchise[] = [];
const EMPTY_DAY_STATS: TeamDayStatLine[] = [];
const EMPTY_WEEK_STATS: TeamWeekStatLine[] = [];
const EMPTY_SEASON_STATS: TeamSeasonStatLine[] = [];

/** The legacy facade reshapes stored IDs/dates; keep its row assertion here. */
function useTeamCollection<T>(
  reference: typeof api.frontend.teams | typeof api.frontend.nhlTeams,
  options: UseTeamsOptions & UseTeamDayStatsOptions & UseTeamWeekStatsOptions,
  fallback: T[],
  statistics = false,
): CollectionQueryResult<T> {
  const { enabled = true, orderBy } = options;
  const where: Record<string, unknown> = {};
  if (options.teamId) where[statistics ? "gshlTeamId" : "id"] = options.teamId;
  if (options.seasonId) where.seasonId = options.seasonId;
  if (options.franchiseId) where.franchiseId = options.franchiseId;
  if (options.conferenceId) where.confId = options.conferenceId;
  if (options.weekId) where.weekId = options.weekId;
  if (options.seasonType) where.seasonType = options.seasonType;
  if (options.ownerId) where.ownerId = options.ownerId;
  if (options.isActive !== undefined) where.isActive = options.isActive;
  if (options.date)
    where.date =
      typeof options.date === "string"
        ? options.date
        : (options.date.toISOString().split("T")[0] ?? "");
  const result = useQuery(
    reference,
    enabled
      ? {
          ...(Object.keys(where).length ? { where } : {}),
          ...(orderBy ? { orderBy } : {}),
        }
      : "skip",
  );
  // Standings and schedule views repeatedly revisit these season-wide lists.
  const client = useConvex();
  const { seasonId, seasonType } = options;
  const retainSeasonList =
    enabled &&
    !orderBy &&
    (reference === seasonTeamsQuery || reference === seasonStatsQuery) &&
    Object.keys(where).every(
      (key) => key === "seasonId" || key === "seasonType",
    );
  // Keep the query live before Convex releases its watch in passive cleanup.
  useLayoutEffect(() => {
    if (!retainSeasonList || !seasonId) return;
    return () => {
      client.prewarmQuery({
        query: reference,
        args: { where: { seasonId, ...(seasonType ? { seasonType } : {}) } },
        extendSubscriptionFor: 90_000,
      });
    };
  }, [client, reference, retainSeasonList, seasonId, seasonType]);
  return {
    data: result === undefined ? fallback : (result as unknown as T[]),
    isLoading: enabled && result === undefined,
  };
}

export function useTeams(options: UseTeamsOptions = {}) {
  return useTeamCollection(seasonTeamsQuery, options, EMPTY_TEAMS);
}

export function useNHLTeams(options: UseNHLTeamsOptions = {}) {
  return useTeamCollection(api.frontend.nhlTeams, options, EMPTY_NHL_TEAMS);
}

export function useFranchises(options: UseFranchisesOptions = {}) {
  return useTeamCollection(api.frontend.franchises, options, EMPTY_FRANCHISES);
}

export function useTeamDayStats(options: UseTeamDayStatsOptions = {}) {
  return useTeamCollection(
    api.frontend.teamDayStats,
    options,
    EMPTY_DAY_STATS,
    true,
  );
}

export function useTeamWeekStats(options: UseTeamWeekStatsOptions = {}) {
  return useTeamCollection(
    api.frontend.teamWeekStats,
    options,
    EMPTY_WEEK_STATS,
    true,
  );
}

export function useTeamSeasonStats(options: UseTeamSeasonStatsOptions = {}) {
  return useTeamCollection(seasonStatsQuery, options, EMPTY_SEASON_STATS, true);
}

/** Standings use bounded subscriptions and an indexed row per season team. */
export function useOwnerSeasonStats(
  teams: readonly Pick<GSHLTeam, "id" | "seasonId">[],
) {
  const requests = useMemo<RequestForQueries>(() => {
    const ids = [...new Map(teams.map((team) => [team.id, team])).values()];
    const batches: RequestForQueries = {};
    for (let offset = 0; offset < ids.length; offset += 40)
      batches[String(offset)] = {
        query: api.frontend.ownerSeasonStandings,
        args: {
          teams: ids.slice(offset, offset + 40).map(({ id, seasonId }) => ({
            teamId: id as Id<"teams">,
            seasonId: seasonId as Id<"seasons">,
          })),
        },
      };
    return batches;
  }, [teams]);
  return useQueryRows<
    Pick<
      TeamSeasonStatLine,
      | "gshlTeamId"
      | "teamW"
      | "teamL"
      | "teamT"
      | "teamHW"
      | "teamHL"
      | "conferenceRk"
      | "overallRk"
      | "wildcardRk"
      | "powerRk"
    >
  >(requests);
}

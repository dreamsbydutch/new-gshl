"use client";

import { useLayoutEffect } from "react";
import { useConvex, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useMatchups } from "./useMatchups";
import { useWeeks } from "./useWeek";
import { useTeams, useTeamSeasonStats } from "./useTeam";
import {
  buildStandingsTeamGames,
  normalizeStandingsGameContext,
} from "@gshl-utils/features/standings-container";
import type {
  StandingsTeamCardViewModel,
  UseStandingsTeamDetailOptions,
} from "@gshl-types";

export function useStandingsPowerHistory(
  seasonId?: string | null,
  enabled = true,
) {
  const shouldQuery = enabled && Boolean(seasonId);
  const result = useQuery(
    api.standings.powerHistory,
    shouldQuery ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );

  const client = useConvex();
  // Keep the query live before Convex releases its watch in passive cleanup.
  useLayoutEffect(() => {
    if (!(shouldQuery && seasonId)) return;
    return () => {
      client.prewarmQuery({
        query: api.standings.powerHistory,
        args: { seasonId: seasonId as Id<"seasons"> },
        extendSubscriptionFor: 90_000,
      });
    };
  }, [client, seasonId, shouldQuery]);

  return {
    data: result,
    isLoading: shouldQuery && result === undefined,
    error: null,
  };
}

export function useStandingsTeamDetail(
  options: UseStandingsTeamDetailOptions = {},
): {
  data: StandingsTeamCardViewModel | null | undefined;
  isLoading: boolean;
  error: null;
} {
  const {
    enabled = true,
    seasonId,
    teamId,
    today,
    usesLegacyTies = false,
  } = options;
  const shouldQuery = enabled && Boolean(seasonId) && Boolean(teamId);
  const ids = shouldQuery
    ? { seasonId: seasonId as Id<"seasons">, teamId: teamId as Id<"teams"> }
    : null;
  const snapshot = useQuery(api.standings.teamDetail, ids ?? "skip");
  // Older deployments accept only IDs. A dated snapshot also signals that
  // the server supports refreshing an open card across Toronto midnight.
  const refreshDay =
    ids && today && snapshot?.asOfDay && snapshot.asOfDay !== today;
  const refreshed = useQuery(
    api.standings.teamDetail,
    refreshDay ? { ...ids, today } : "skip",
  );
  const result = refreshDay && refreshed !== undefined ? refreshed : snapshot;

  // Older snapshots can omit opponents needed at season boundaries. Rebuild their window
  // from the same season collections used by the standings and schedule pages.
  const legacy = Boolean(
    shouldQuery && result && (result.scheduleWindowSize ?? 0) < 7,
  );
  const scope = { seasonId, enabled: legacy };
  const matchups = useMatchups(scope);
  const weeks = useWeeks(scope);
  const teams = useTeams(scope);
  const stats = useTeamSeasonStats({ ...scope, seasonType: "RS" });
  const loadingSchedule =
    matchups.isLoading || weeks.isLoading || teams.isLoading || stats.isLoading;
  const rawData =
    legacy && result && teamId && !loadingSchedule
      ? {
          ...result,
          categoryRanks: result.categoryRanks.map((category) => ({
            ...category,
            isLast:
              category.isLast ??
              (category.rank != null &&
                category.rank > 1 &&
                category.rank ===
                  (category.rankedTeams ?? teams.data.length)),
          })),
          ...buildStandingsTeamGames(
            teamId,
            matchups.data,
            weeks.data,
            teams.data,
            today,
            stats.data,
            usesLegacyTies,
          ),
        }
      : result;
  const data = rawData
    ? {
        ...rawData,
        previousGames: rawData.previousGames.map((game) =>
          normalizeStandingsGameContext(game, usesLegacyTies),
        ),
        currentGame: rawData.currentGame
          ? normalizeStandingsGameContext(rawData.currentGame, usesLegacyTies)
          : rawData.currentGame,
      }
    : rawData;
  return {
    data,
    isLoading: (shouldQuery && result === undefined) || loadingSchedule,
    error: null,
  };
}

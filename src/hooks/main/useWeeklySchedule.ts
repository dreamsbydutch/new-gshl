"use client";

import type { FunctionReturnType } from "convex/server";
import { needsMatchupRanks } from "@gshl-utils/features/weekly-schedule";
import { useMemo } from "react";
import { useQueries, useQuery, type RequestForQueries } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type {
  UseWeeklyScheduleSummaryOptions,
  WeeklyScheduleSummary,
} from "@gshl-types";

const EMPTY_WEEKLY_SCHEDULE: WeeklyScheduleSummary = {
  matchups: [],
  teams: [],
};

/** Loads the bounded public projection for one season/week schedule. */
export function useWeeklyScheduleSummary({
  seasonId,
  weekId,
  enabled = true,
}: UseWeeklyScheduleSummaryOptions) {
  const hasScope = enabled && Boolean(seasonId && weekId);
  const result = useQuery(
    api.schedule.weeklySchedule,
    hasScope
      ? {
          seasonId: seasonId as Id<"seasons">,
          weekId: weekId as Id<"weeks">,
        }
      : "skip",
  );

  return {
    data: result ?? EMPTY_WEEKLY_SCHEDULE,
    isLoading: hasScope && result === undefined,
    error: null,
  };
}

export function useScoreboard(
  seasonId: string,
  weekIds: string[],
  referenceDate: string,
) {
  // Home rebuilds the week array each render. Convex useQueries needs a
  // stable request object even while the initial clock and weeks are loading.
  const weekKey = weekIds.join(",");
  const args = useMemo(
    () => ({
      seasonId: seasonId as Id<"seasons">,
      weekIds: weekKey ? (weekKey.split(",") as Id<"weeks">[]) : [],
    }),
    [seasonId, weekKey],
  );
  const enabled = Boolean(seasonId && weekKey && referenceDate);
  const schedule = useQuery(api.schedule.scoreboard, enabled ? args : "skip");
  const requests = useMemo((): RequestForQueries => {
    const missing = schedule
      ?.filter((row) => needsMatchupRanks(row.matchups))
      .map((row) => row.weekId);
    if (!enabled || !missing?.length) return {};
    return {
      power: {
        query: api.frontend.scoreboardPower,
        args: { ...args, weekIds: missing, referenceDate },
      },
    };
  }, [enabled, args, referenceDate, schedule]);
  const result: unknown = useQueries(requests).power;
  const power =
    result instanceof Error
      ? undefined
      : (result as
          | FunctionReturnType<typeof api.frontend.scoreboardPower>
          | undefined);
  return {
    isLoading: enabled && schedule === undefined,
    forWeek: (weekId?: string) => ({
      data:
        schedule?.find((row) => row.weekId === weekId) ?? EMPTY_WEEKLY_SCHEDULE,
      powerRankings: power?.find((row) => row.weekId === weekId)?.power,
    }),
  };
}

/** The scroller needs scores and ranks, but never team usage totals. */
export function useWeekStrip(seasonId: string, weekId: string) {
  const rows = useQuery(
    api.schedule.scoreboard,
    seasonId && weekId
      ? {
          seasonId: seasonId as Id<"seasons">,
          weekIds: [weekId as Id<"weeks">],
        }
      : "skip",
  );
  return {
    data: rows?.[0] ?? EMPTY_WEEKLY_SCHEDULE,
    isLoading: rows === undefined,
  };
}

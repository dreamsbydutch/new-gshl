"use client";

import { useMemo } from "react";
import { useWeeks } from "../main";
import { usePowerRankingsPreview } from "../main/usePowerRankings";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { useLeagueToday } from "./useLeagueToday";
import { resolveMatchupCategories } from "@gshl-utils";
import { useTeamScheduleData } from "./useTeamScheduleData";

export function useTeamScheduleView() {
  const scheduleData = useTeamScheduleData();
  const today = useLeagueToday();
  const { data: weeks } = useWeeks({
    seasonId: scheduleData.selectedSeasonId ?? undefined,
    enabled: Boolean(
      scheduleData.selectedSeasonId && scheduleData.selectedOwnerId,
    ),
  });
  const weeksById = useMemo(
    () => new Map(weeks.map((week) => [week.id, week])),
    [weeks],
  );
  const futureWeeks = new Set(
    scheduleData.matchups
      .filter(({ matchup, week }) => {
        const start = normalizeDateOnlyValue(
          weeksById.get(matchup.weekId)?.startDate ?? week?.startDate,
        );
        return start !== null && start > today;
      })
      .map(({ matchup }) => matchup.weekId),
  );
  // Upcoming weeks share the latest published rankings for this season.
  const futureWeek = futureWeeks.values().next().value;
  const { data: rankings } = usePowerRankingsPreview(
    futureWeek ? (scheduleData.selectedSeasonId ?? undefined) : undefined,
    8,
    futureWeek,
  );
  const currentRanks = new Map(
    rankings?.entries.map((entry) => [entry.team.id, entry.rank]),
  );
  const matchups = scheduleData.matchups.map((row) =>
    futureWeeks.has(row.matchup.weekId)
      ? {
          ...row,
          matchup: {
            ...row.matchup,
            homeRank: currentRanks.get(row.matchup.homeTeamId) ?? null,
            awayRank: currentRanks.get(row.matchup.awayTeamId) ?? null,
          },
        }
      : row,
  );
  const matchupCategories = useMemo(
    () => resolveMatchupCategories(scheduleData.seasonCategories),
    [scheduleData.seasonCategories],
  );

  return {
    ...scheduleData,
    matchups,
    matchupCategories,
    weeksById,
    today,
  };
}

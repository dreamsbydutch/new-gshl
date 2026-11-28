"use client";

import { useMemo } from "react";
import { useWeeks } from "../main";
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
  const matchupCategories = useMemo(
    () => resolveMatchupCategories(scheduleData.seasonCategories),
    [scheduleData.seasonCategories],
  );

  return {
    ...scheduleData,
    matchupCategories,
    weeksById,
    today,
  };
}

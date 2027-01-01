"use client";

import { useMemo } from "react";
import { formatWeekLabel } from "@gshl-utils/domain/week-label";
import { useScoreboard } from "../main/useWeeklySchedule";
import { useWeeks } from "../main";
import { useLeagueToday } from "./useLeagueToday";
import {
  describeWeekTiming,
  orderHomeMatchups,
  resolveWeekPhase,
} from "@gshl-utils/features/home-dashboard";
import { selectWeekForReferenceDate } from "@gshl-utils/domain/schedule";
import { formatShortDate, normalizeDateOnlyValue } from "@gshl-utils/core/date";

/** Home follows today's week, independently of the schedule's saved selection. */
export function useHomeScoreboard(seasonId: string, ownerTeamId?: string) {
  const today = useLeagueToday();
  const referenceDate = useMemo(() => new Date(`${today}T12:00:00`), [today]);

  const weeks = useWeeks({ seasonId });
  const week = selectWeekForReferenceDate({
    weeks: weeks.data,
    referenceDate,
  });
  const weekIndex = weeks.data.findIndex((entry) => entry.id === week?.id);
  const previousWeek = weekIndex > 0 ? weeks.data[weekIndex - 1] : null;
  const nextWeek = weekIndex >= 0 ? weeks.data[weekIndex + 1] : null;
  const groupWeeks = [previousWeek, week, nextWeek];
  const scoreboard = useScoreboard(
    seasonId,
    groupWeeks.flatMap((w) => (w ? [w.id] : [])),
    today,
  );
  const start = normalizeDateOnlyValue(week?.startDate);
  const end = normalizeDateOnlyValue(week?.endDate);
  const phase = resolveWeekPhase(start, end, today);

  return {
    matchupGroups: groupWeeks
      .map((w) => ({ week: w, ...scoreboard.forWeek(w?.id) }))
      .flatMap(({ week: matchupWeek, data, powerRankings }) => {
        if (!matchupWeek || !data.matchups.length) return [];
        const startsAt = normalizeDateOnlyValue(matchupWeek.startDate);
        const endsAt = normalizeDateOnlyValue(matchupWeek.endDate);
        return [
          {
            powerRankings,
            matchups: orderHomeMatchups(data.matchups, ownerTeamId),
            week: matchupWeek,
            weekLabel: formatWeekLabel(matchupWeek, weeks.data),
            teams: data.teams,
            phase: resolveWeekPhase(startsAt, endsAt, today),
            timing: describeWeekTiming(startsAt, endsAt, today),
            isCurrentWeek: matchupWeek.id === week?.id,
          },
        ];
      }),
    week,
    phase,
    dateLabel:
      start && end ? `${formatShortDate(start)} – ${formatShortDate(end)}` : "",
    isLoading: weeks.isLoading,
    isScheduleLoading: scoreboard.isLoading,
    error: weeks.error,
  };
}

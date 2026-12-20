"use client";
import { leagueDay } from "@gshl-utils/core/league-day";

import { formatWeekLabel } from "@gshl-utils/domain/week-label";
import { useEffect, useState } from "react";
import { usePowerRankingsPreview } from "../main/usePowerRankings";
import { useWeeks, useWeeklyScheduleSummary } from "../main";
import { orderHomeMatchups } from "@gshl-utils/features/home-dashboard";
import { selectWeekForReferenceDate } from "@gshl-utils/domain/schedule";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";

/** Home follows today's week, independently of the schedule's saved selection. */
export function useHomeScoreboard(seasonId: string, ownerTeamId?: string) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    refresh();
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const weeks = useWeeks({ seasonId });
  const week = now
    ? selectWeekForReferenceDate({ weeks: weeks.data, referenceDate: now })
    : null;
  const weekIndex = weeks.data.findIndex((entry) => entry.id === week?.id);
  const previousWeek = weekIndex > 0 ? weeks.data[weekIndex - 1] : null;
  const nextWeek = weekIndex >= 0 ? weeks.data[weekIndex + 1] : null;
  const previousSchedule = useWeeklyScheduleSummary({
    seasonId,
    weekId: previousWeek?.id ?? null,
  });
  const schedule = useWeeklyScheduleSummary({
    seasonId,
    weekId: week?.id ?? null,
  });
  const nextSchedule = useWeeklyScheduleSummary({
    seasonId,
    weekId: nextWeek?.id ?? null,
  });
  const previousPower = usePowerRankingsPreview(
    previousWeek ? seasonId : undefined,
    16,
    previousWeek?.id,
  );
  const currentPower = usePowerRankingsPreview(
    week ? seasonId : undefined,
    16,
    week?.id,
  );
  const nextPower = usePowerRankingsPreview(
    nextWeek ? seasonId : undefined,
    16,
    nextWeek?.id,
  );
  const today = now ? leagueDay(now) : "";
  const start = normalizeDateOnlyValue(week?.startDate);
  const end = normalizeDateOnlyValue(week?.endDate);
  const phase =
    start && today < start
      ? "upcoming"
      : end && today > end
        ? "completed"
        : "current";
  const formatDay = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  return {
    matchupGroups: [
      {
        week: previousWeek,
        data: previousSchedule.data,
        powerRankings: previousPower.data,
      },
      { week, data: schedule.data, powerRankings: currentPower.data },
      {
        week: nextWeek,
        data: nextSchedule.data,
        powerRankings: nextPower.data,
      },
    ].flatMap(({ week: matchupWeek, data, powerRankings }) => {
      if (!matchupWeek || !data.matchups.length) return [];
      const startsAt = normalizeDateOnlyValue(matchupWeek.startDate);
      const endsAt = normalizeDateOnlyValue(matchupWeek.endDate);
      const matchupPhase =
        startsAt && today < startsAt
          ? "upcoming"
          : endsAt && today > endsAt
            ? "completed"
            : "current";
      return [
        {
          powerRankings,
          matchups: orderHomeMatchups(
            data.matchups,
            powerRankings?.entries ?? [],
            ownerTeamId,
          ),
          week: matchupWeek,
          weekLabel: formatWeekLabel(matchupWeek, weeks.data),
          teams: data.teams,
          phase: matchupPhase,
          isCurrentWeek: matchupWeek.id === week?.id,
        },
      ];
    }),
    week,
    phase,
    dateLabel: start && end ? `${formatDay(start)} – ${formatDay(end)}` : "",
    isLoading: !now || weeks.isLoading,
    isScheduleLoading:
      previousSchedule.isLoading ||
      schedule.isLoading ||
      nextSchedule.isLoading,
    error:
      weeks.error ??
      previousSchedule.error ??
      schedule.error ??
      nextSchedule.error,
  };
}

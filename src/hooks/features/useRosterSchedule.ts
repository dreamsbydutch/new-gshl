"use client";

import { useEffect, useMemo, useState } from "react";
import { useNHLSchedule } from "../main/useNHL";
import { useWeeks } from "../main/useWeek";
import { useLeagueToday } from "./useLeagueToday";
import { leagueDay } from "@gshl-utils/core/league-day";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import {
  remainingWeeklyGames,
  rosterCalendar,
  nhlSeasonForDay,
} from "@gshl-utils/features/nhl";

export function useRosterSchedule(weekId: string | null, enabled = true) {
  const today = useLeagueToday(leagueDay);
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => setClock(Date.now());
    refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  const weeks = useWeeks({
    weekId: weekId ?? undefined,
    enabled: enabled && !!weekId,
  });
  const week = weeks.data.find((item) => item.id === weekId);
  const start = week && normalizeDateOnlyValue(week.startDate);
  const end = week && normalizeDateOnlyValue(week.endDate);
  const { dates, header } = useMemo(
    () => rosterCalendar(today, start, end),
    [today, start, end],
  );
  const season = nhlSeasonForDay(new Date(today));
  const { data, error, isLoading } = useNHLSchedule(
    !enabled || weeks.isLoading ? undefined : dates[0],
    dates.at(-1),
    season,
  );
  const days = useMemo(
    () =>
      dates.map((date, index) => {
        const opponents = new Map<string, string>();
        for (const game of data?.gameWeek.find((d) => d.date === date)?.games ??
          []) {
          if (["CNCL", "PPD"].includes(game.gameScheduleState)) continue;
          opponents.set(game.homeTeam.abbrev, game.awayTeam.abbrev);
          opponents.set(game.awayTeam.abbrev, game.homeTeam.abbrev);
        }
        return {
          date,
          today: date === today,
          past: date < today,
          opponents,
          // The current week's heading always sits above the first game row.
          header: header[index],
        };
      }),
    [data, dates, header, today],
  );
  const remaining = useMemo(
    () =>
      data?.published ? remainingWeeklyGames(data, today, clock) : undefined,
    [data, today, clock],
  );
  return {
    days: data?.published ? days : [],
    remaining,
    isLoading,
    unavailable: Boolean(error) || data?.published === false,
  };
}

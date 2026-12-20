"use client";

import { useMemo } from "react";
import { useNHLSchedule } from "../main/useNHL";
import { useLeagueToday } from "./useLeagueToday";
import { toNHLSeasonId } from "@gshl-utils/features/nhl";

export function useRosterSchedule() {
  const today = useLeagueToday();
  const now = new Date(today);
  const monday = now.getTime() - ((now.getUTCDay() + 6) % 7) * 86400000;
  const dates = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        new Date(monday + i * 86400000).toISOString().slice(0, 10),
      ),
    [monday],
  );
  const season = toNHLSeasonId(
    now.getUTCFullYear() + (now.getUTCMonth() >= 6 ? 1 : 0),
  );
  const { data, error, isLoading } = useNHLSchedule(dates[0], dates[6], season);
  const days = useMemo(
    () =>
      dates.map((date) => {
        const opponents = new Map<string, string>();
        for (const game of data?.gameWeek.find((d) => d.date === date)?.games ??
          []) {
          if (["CNCL", "PPD"].includes(game.gameScheduleState)) continue;
          opponents.set(game.homeTeam.abbrev, game.awayTeam.abbrev);
          opponents.set(game.awayTeam.abbrev, game.homeTeam.abbrev);
        }
        return { date, today: date === today, opponents };
      }),
    [data, dates, today],
  );
  return {
    days: data?.published ? days : [],
    isLoading,
    unavailable: Boolean(error) || data?.published === false,
  };
}

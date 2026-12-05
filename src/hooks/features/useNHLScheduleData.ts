"use client";

import { useNav, useWeeks } from "../main";
import { useNHLSchedule, useNHLSeason, useNHLStandings } from "../main/useNHL";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";

export function useNHLScheduleData() {
  const { selectedWeekId, selectedSeasonId } = useNav();
  const season = useNHLSeason();
  const standings = useNHLStandings(season.seasonId);
  const weeks = useWeeks({
    seasonId: selectedSeasonId,
    enabled: Boolean(selectedSeasonId),
  });
  const week = weeks.data?.find((item) => item.id === selectedWeekId);
  const startDate = week ? normalizeDateOnlyValue(week.startDate) : undefined;
  const monday = startDate ? new Date(startDate + "T12:00:00Z") : undefined;
  if (monday)
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const endDate = week ? normalizeDateOnlyValue(week.endDate) : undefined;
  const sunday = endDate ? new Date(endDate + "T12:00:00Z") : undefined;
  if (sunday)
    sunday.setUTCDate(sunday.getUTCDate() + ((7 - sunday.getUTCDay()) % 7));
  const fitsScheduleRange =
    monday && sunday && (sunday.getTime() - monday.getTime()) / 86400000 < 31;
  const schedule = useNHLSchedule(
    fitsScheduleRange
      ? monday.toISOString().slice(0, 10)
      : (startDate ?? undefined),
    fitsScheduleRange
      ? sunday.toISOString().slice(0, 10)
      : (endDate ?? undefined),
    season.seasonId,
  );
  return {
    ...schedule,
    week,
    teams: [
      ...new Set([
        ...(standings.data?.standings.map((team) => team.teamAbbrev.default) ??
          []),
        ...(schedule.data?.gameWeek.flatMap((day) =>
          day.games.flatMap((game) => [
            game.awayTeam.abbrev,
            game.homeTeam.abbrev,
          ]),
        ) ?? []),
      ]),
    ].sort(),
    teamsLoading: standings.isLoading,
    teamsError: standings.error,
    seasonId: season.seasonId,
    getMatchupHref: (gameId: number) =>
      `/nhl/matchup/${gameId}?${new URLSearchParams({ season: selectedSeasonId ?? "", week: selectedWeekId ?? "" }).toString()}`,
    isLoading: season.isLoading || weeks.isLoading || schedule.isLoading,
    error:
      schedule.error ??
      (weeks.error ? "Unable to load the selected week." : undefined),
  };
}

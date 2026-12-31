"use client";

import { useState } from "react";
import type {
  MatchupDetailsMatchup,
  MatchupDetailsWeek,
  MatchupPlayerDayRow,
  MatchupPlayerWeekRow,
  PlayerStatRow,
} from "@gshl-types";
import { useNHLHomeSchedule } from "./useNHLHomeSchedule";
import {
  isMatchupInPlay,
  buildPlayerStatColumns,
} from "@gshl-utils/features/matchup-details";
import {
  sortMatchupPlayers,
  todayPlayerRows,
  type MatchupPlayerSort,
  type MatchupPlayerSortDirection,
  hasMatchupPlayerContribution,
} from "@gshl-utils/features/matchup-activity";

import { matchupRosterForDate } from "@gshl-utils/features/matchup-roster";

export function useMatchupPlayerTable(input: {
  matchup: MatchupDetailsMatchup;
  week: MatchupDetailsWeek | null;
  players: MatchupPlayerWeekRow[];
  playerDays: MatchupPlayerDayRow[];
  opponentDays?: MatchupPlayerDayRow[];
  categories?: readonly string[];
  currentRoster?: PlayerStatRow[];
}) {
  const schedule = useNHLHomeSchedule();
  const isActive = isMatchupInPlay(
    input.matchup,
    input.week,
    schedule.selectedDay?.date,
  );
  const [chosenView, setView] = useState("week");
  const [sort, setSort] = useState<MatchupPlayerSort>("Rating");
  const [sortDirection, setSortDirection] =
    useState<MatchupPlayerSortDirection>("desc");
  const dates = [
    ...new Set(
      [...input.playerDays, ...(input.opponentDays ?? [])]
        .filter(hasMatchupPlayerContribution)
        .map((row) => row.date),
    ),
  ].sort();
  const scoringDay = schedule.selectedDay?.date;
  const includesToday = Boolean(
    scoringDay &&
      input.week?.startDate &&
      input.week.endDate &&
      input.week.startDate <= scoringDay &&
      scoringDay <= input.week.endDate,
  );
  const historical = dates.includes(chosenView);
  const view = historical
    ? "day"
    : includesToday && chosenView === "today"
      ? "today"
      : "week";
  const date = historical ? chosenView : (schedule.selectedDay?.date ?? "");
  const today = todayPlayerRows(
    historical || !isActive ? [] : input.players,
    input.playerDays,
    date,
  );
  const todayIds = new Set(
    input.playerDays.filter((p) => p.date === date).map((p) => p.id),
  );
  const roster = historical
    ? today
    : (input.currentRoster ??
      matchupRosterForDate(input.players, input.playerDays, date));
  const source = view !== "week" ? today : input.players;
  const allPlayers = new Map<string, PlayerStatRow>(
    source.map((player) => [player.id, player]),
  );
  if (isActive && !historical) {
    for (const member of roster) {
      const existing = allPlayers.get(member.id);
      allPlayers.set(
        member.id,
        existing
          ? { ...existing, dailyPos: existing.dailyPos ?? member.dailyPos }
          : member,
      );
    }
    for (const former of input.players) {
      if (!allPlayers.has(former.id))
        allPlayers.set(former.id, {
          id: former.id,
          fullName: former.fullName,
          nhlPos: former.nhlPos,
          defenseSides: former.defenseSides,
          posGroup: former.posGroup,
          nhlTeam: former.nhlTeam,
          currentNhlTeam: former.currentNhlTeam,
        });
    }
  }
  const players = sortMatchupPlayers(
    [...allPlayers.values()],
    historical ? [] : schedule.games,
    sort,
    sortDirection,
  );
  const columns = buildPlayerStatColumns({
    players,
    categories: input.categories,
  })
    .filter((column) => column.key !== "nhlTeam")
    .filter(
      (column) =>
        view === "week" ||
        !["date", "pos", "Rating", "days", "GS", "GP"].includes(column.key),
    );
  if (view !== "week") columns.splice(1, 0, { key: "dailyPos", label: "Slot" });
  return {
    dates,
    includesToday,
    date,
    schedule,
    isActive,
    view,
    setView,
    sort,
    sortDirection,
    toggleSort: (nextSort: MatchupPlayerSort) => {
      if (nextSort === sort) {
        setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
        return;
      }
      setSort(nextSort);
      setSortDirection(
        nextSort === "player" || nextSort === "pos" ? "asc" : "desc",
      );
    },
    players,
    columns,
    hasToday: todayIds.size > 0,
    todayIds,
    roster,
    rosterIds: new Set(roster.map((player) => player.id)),
  };
}

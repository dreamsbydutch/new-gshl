"use client";

/**
 * useWeeklyScheduleData Hook
 * --------------------------
 * Orchestrates the bounded weekly schedule projection for the selected week.
 */
import { usePowerRankingsPreview } from "../main/usePowerRankings";
import { useLeagueToday } from "./useLeagueToday";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import {
  weeklyPlayerLeaders,
  sortWeeklyGames,
  weeklySchedulePeriod,
  goalieMinimumApplies,
  teamsBelowGoalieMinimum,
} from "@gshl-utils/features/weekly-schedule";
import {
  useNav,
  useWeeklyScheduleSummary,
  usePlayerStats,
  useTeamWeekStats,
  useWeeks,
  useTeams,
  usePlayersByIds,
} from "../main";
import type { UseWeeklyScheduleDataOptions } from "@gshl-types";

/**
 * Fetches and prepares matchup data for the weekly schedule display.
 * Uses navigation context unless overridden by options.
 *
 * @param options - Configuration options
 * @returns Matchups scoped to selected week with loading state
 *
 * @example
 * ```tsx
 * // Use navigation context
 * const { matchups, teams, isLoading } = useWeeklyScheduleData();
 *
 * // Override with specific IDs
 * const data = useWeeklyScheduleData({
 *   seasonId: 'S15',
 *   weekId: 'week-5'
 * });
 * ```
 */
export function useWeeklyScheduleData(
  options: UseWeeklyScheduleDataOptions = {},
) {
  const { seasonId: optionSeasonId, weekId: optionWeekId } = options;
  const {
    selectedSeasonId: navigationSeasonId,
    selectedWeekId: navigationWeekId,
  } = useNav();
  const selectedSeasonId =
    optionSeasonId !== undefined ? optionSeasonId : navigationSeasonId;
  const selectedWeekId =
    optionWeekId !== undefined ? optionWeekId : navigationWeekId;
  const hasWeekScope = Boolean(selectedSeasonId && selectedWeekId);

  const scheduleQuery = useWeeklyScheduleSummary({
    seasonId: selectedSeasonId,
    weekId: selectedWeekId,
    enabled: hasWeekScope,
  });
  const { data, isLoading, error } = scheduleQuery;
  const { data: powerRankings } = usePowerRankingsPreview(
    selectedSeasonId ?? undefined,
    16,
    selectedWeekId ?? undefined,
  );

  const today = useLeagueToday();
  const { data: weeks } = useWeeks({
    weekId: selectedWeekId ?? undefined,
    seasonId: selectedSeasonId ?? undefined,
    enabled: hasWeekScope,
  });
  const start = normalizeDateOnlyValue(weeks[0]?.startDate);
  const end = normalizeDateOnlyValue(weeks[0]?.endDate);
  const { started, completed } = weeklySchedulePeriod(start, end, today);
  const scope = {
    seasonId: selectedSeasonId,
    weekId: selectedWeekId,
    enabled: hasWeekScope && started,
  };
  const { data: teamStats } = useTeamWeekStats(scope);
  const checkGoalieMinimum = goalieMinimumApplies(started, completed, today);
  const { weekly, queries } = usePlayerStats({
    ...scope,
    includeWeekly: true,
    includeDaily: false,
    includeSplits: false,
    includeTotals: false,
  });
  const { data: seasonTeams } = useTeams({
    seasonId: selectedSeasonId ?? undefined,
    enabled: hasWeekScope,
  });
  const power = new Map(
    powerRankings?.entries.map((entry) => [entry.team.id, entry]),
  );
  const stats = new Map(teamStats.map((row) => [row.gshlTeamId, row]));
  const ratings = new Map(
    seasonTeams.map((team) => {
      const raw = started
        ? stats.get(team.id)?.Rating
        : power.get(team.id)?.rating;
      return [
        team.id,
        raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw),
      ] as const;
    }),
  );
  const usage = (weeks.length ? seasonTeams : []).map((team) => ({
    team,
    adds: started
      ? stats.has(team.id)
        ? Number(stats.get(team.id)?.ADD) || 0
        : null
      : 0,
  }));
  const leaders = weeklyPlayerLeaders(weekly);
  const players = usePlayersByIds(
    [...leaders.skaters, ...leaders.goalies].map(({ row }) => row.playerId),
  );
  const names = new Map(
    players.data.map((player) => [
      player.id,
      player.fullName ||
        [player.firstName, player.lastName].filter(Boolean).join(" "),
    ]),
  );
  return {
    selectedSeasonId,
    selectedWeekId,
    matchups: sortWeeklyGames(data.matchups, ratings).map((matchup) => ({
      ...matchup,
      awayRank: power.get(matchup.awayTeamId)?.rank ?? null,
      homeRank: power.get(matchup.homeTeamId)?.rank ?? null,
    })),
    teams: data.teams,
    usage,
    goalieWarnings: teamsBelowGoalieMinimum(checkGoalieMinimum ? weekly : []),
    hasWeekStarted: started,
    leaders,
    names,
    completed,
    loadingLeaders: queries.weekly.isLoading || players.isLoading,
    isLoading,
    error,
    ready: !isLoading && !error,
  };
}

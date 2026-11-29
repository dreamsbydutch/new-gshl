"use client";

/**
 * useWeeklyScheduleData Hook
 * --------------------------
 * Orchestrates the bounded weekly schedule projection for the selected week.
 */
import { usePowerRankingsPreview } from "../main/usePowerRankings";
import { useLeagueToday } from "./useLeagueToday";
import { usePlayerDayStatsForDate } from "../main/usePlayerStats";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import {
  sortWeeklyGames,
  weeklySchedulePeriod,
  goalieMinimumApplies,
  teamsBelowGoalieMinimum,
} from "@gshl-utils/features/weekly-schedule";
import { getStarPlayers } from "@gshl-utils/features/matchup-details";
import {
  useNav,
  useWeeklyScheduleSummary,
  usePlayerStats,
  useTeamWeekStats,
  useWeeks,
  useTeams,
  usePlayersByIds,
} from "../main";
import {
  type UseWeeklyScheduleDataOptions,
  type PlayerStatRow,
} from "@gshl-types";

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
  const { started, completed, yesterday } = weeklySchedulePeriod(
    start,
    end,
    today,
  );
  const scope = {
    seasonId: selectedSeasonId,
    weekId: selectedWeekId,
    enabled: hasWeekScope && started,
  };
  const { data: teamStats } = useTeamWeekStats(scope);
  const checkGoalieMinimum = goalieMinimumApplies(started, completed, today);
  const { weekly } = usePlayerStats({
    ...scope,
    includeWeekly: checkGoalieMinimum,
    includeDaily: false,
    includeSplits: false,
    includeTotals: false,
  });
  const daily = usePlayerDayStatsForDate(selectedSeasonId, yesterday);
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
  const starRows: PlayerStatRow[] = (completed ? weekly : daily)
    .filter((row) => row.Rating != null && String(row.Rating).trim() !== "")
    .map((row) => ({
      id: row.playerId,
      gshlTeamId: row.gshlTeamId,
      Rating: row.Rating,
      ratingVersion: row.ratingVersion,
      nhlPos: row.nhlPos,
      posGroup: row.posGroup,
      GA: row.GA,
      SO: row.SO,
      SVP: row.SVP,
      PPP: row.PPP,
      HIT: row.HIT,
      SOG: row.SOG,
      GP: row.GP,
      GS: row.GS,
      G: row.G,
      A: row.A,
      P: row.P,
      W: row.W,
      SV: row.SV,
    }));
  // Hydrate contenders at or above the podium cutoff so name tiebreaks stay exact.
  const preliminary = getStarPlayers(starRows, new Map());
  const cutoff = preliminary.at(-1)?.Rating;
  const contenders =
    cutoff == null
      ? []
      : starRows.filter((row) => Number(row.Rating) >= Number(cutoff));
  const players = usePlayersByIds(contenders.map((row) => row.id));
  const identities = new Map(players.data.map((player) => [player.id, player]));
  const stars = players.isLoading
    ? []
    : getStarPlayers(
        contenders.map((row) => ({
          ...row,
          fullName: identities.get(row.id)?.fullName,
          firstName: identities.get(row.id)?.firstName,
          lastName: identities.get(row.id)?.lastName,
        })),
        new Map(seasonTeams.map((team) => [team.id, team])),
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
    goalieWarnings: teamsBelowGoalieMinimum(weekly),
    hasWeekStarted: started,
    stars,
    weeklyStars: completed,
    starsLabel: completed
      ? "Three stars of the week"
      : "Yesterday's three stars",
    isLoading,
    error,
    ready: !isLoading && !error,
  };
}

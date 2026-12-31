import { useMemo } from "react";
import type { Season } from "@gshl-types";
import {
  useTeams,
  useTeamSeasonStats,
  useStandingsPowerHistory,
  useAwardPlayers,
} from "../main";
import {
  buildPowerRankings,
  buildPowerRankingJourney,
} from "@gshl-utils/features/power-rankings";
import { useLeagueToday } from "./useLeagueToday";
import {
  areMidseasonStandingsViewsOpen,
  isSeasonAwardsInProgress,
} from "@gshl-utils/features/season-awards";
import { buildAwardRaces } from "@gshl-utils/features/award-races";

const STANDINGS_TROPHY_RACES = new Set([
  "team-president",
  "team-sunview",
  "team-hickory",
  "team-brophy",
]);

export function useStandingsTeamPerformance(season: Season, teamId: string) {
  const { data: teams, isLoading: loadingTeams } = useTeams({
    seasonId: season.id,
  });
  const { data: teamStats, isLoading: loadingStats } = useTeamSeasonStats({
    seasonId: season.id,
    seasonType: "RS",
  });
  const { data: history, isLoading: loadingHistory } = useStandingsPowerHistory(
    season.id,
  );
  const journey = useMemo(() => {
    if (!history || loadingTeams || loadingStats) return null;
    const rankings = buildPowerRankings({
      teams,
      seasonStats: teamStats,
      ...history,
    });
    return buildPowerRankingJourney(rankings, null, teamId);
  }, [history, loadingTeams, loadingStats, teams, teamStats, teamId]);

  const today = useLeagueToday();
  const inProgress =
    areMidseasonStandingsViewsOpen(season, today) &&
    isSeasonAwardsInProgress(season);
  const {
    players,
    totals,
    isLoading: loadingPlayers,
  } = useAwardPlayers(inProgress ? season.id : undefined);
  const awardsLoading = loadingTeams || loadingStats;
  const awards = useMemo(() => {
    if (!inProgress || awardsLoading) return [];
    return buildAwardRaces({
      season,
      teams,
      teamStats,
      players,
      playerTotals: totals,
      teamAwards: [],
      playerAwards: [],
    }).flatMap((race) => {
      if (STANDINGS_TROPHY_RACES.has(race.id)) return [];
      const contenders = race.contenders.filter(
        (entry) => entry.teamId === teamId,
      );
      return contenders.length ? [{ ...race, contenders }] : [];
    });
  }, [
    season,
    teams,
    teamStats,
    players,
    totals,
    teamId,
    inProgress,
    awardsLoading,
  ]);
  return {
    journey,
    chartLoading: loadingHistory || loadingTeams || loadingStats,
    awards,
    awardsLoading: awardsLoading || (loadingPlayers && !awards.length),
    inProgress,
  };
}

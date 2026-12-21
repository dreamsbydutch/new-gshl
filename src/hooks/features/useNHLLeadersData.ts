"use client";

import { useMemo } from "react";
import {
  useNHLLeaders,
  useNHLSeason,
  useNHLStandings,
} from "../main/useNHL";

export function useNHLLeadersData() {
  const season = useNHLSeason();
  const leaders = useNHLLeaders(season.seasonId);
  const standings = useNHLStandings(season.seasonId);
  const maxTeamGamesPlayed = useMemo(() => {
    const games = (standings.data?.standings ?? []).map(
      (team) => team.gamesPlayed,
    );
    return games.length ? Math.max(...games) : 0;
  }, [standings.data?.standings]);

  return {
    ...leaders,
    selectedSeason: season.selectedSeason,
    seasonId: season.seasonId,
    maxTeamGamesPlayed,
    isLoading: season.isLoading || leaders.isLoading,
  };
}

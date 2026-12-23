"use client";
import { leagueDay } from "@gshl-utils/core/league-day";
import { useEffect } from "react";
import { usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

export function useNhlRosterAnalytics(seasonStartYear: number) {
  const now = new Date(leagueDay());
  const currentYear = now.getUTCFullYear() - (now.getUTCMonth() < 6 ? 1 : 0);
  const seasons = useQuery(api.nhlContractAnalytics.rosterSeasons, {});
  const historical = seasonStartYear < currentYear;
  const season = seasons?.find(
    (row) => row.seasonStartYear === seasonStartYear,
  );
  const players = usePaginatedQuery(
    api.nhlContractAnalytics.rosterPage,
    historical ? "skip" : { seasonStartYear },
    { initialNumItems: 50 },
  );
  const history = usePaginatedQuery(
    api.nhlContractAnalytics.historicalRosterPage,
    historical && season ? { seasonId: season.id } : "skip",
    { initialNumItems: 50 },
  );
  const teams = useQuery(api.nhlContractAnalytics.rosterTeams, {});
  const caps = useQuery(api.nhlContractAnalytics.salaryCaps, {});
  const talentPopulation = useQuery(
    api.nhlContractAnalytics.talentSeason,
    historical && season ? { seasonId: season.id } : "skip",
  );
  const selected = historical ? history : players;
  const { status, loadMore } = selected;
  useEffect(() => {
    if (status === "CanLoadMore") loadMore(50);
  }, [status, loadMore]);
  return {
    players: selected.results,
    teams,
    caps,
    seasons,
    currentYear,
    talentPopulation,
    isLoading:
      !seasons ||
      (historical && !season ? false : status !== "Exhausted") ||
      !teams ||
      (historical && Boolean(season) && talentPopulation === undefined) ||
      !caps,
  };
}

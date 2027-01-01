"use client";
import { nhlSeasonStartYear } from "@gshl-utils/core/league-day";
import { useEffect, useMemo } from "react";

import { usePaginatedQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

export function useNhlTalentPlayers() {
  const seasonStartYear = nhlSeasonStartYear();
  const players = usePaginatedQuery(
    api.frontend.talentPlayersPage,
    {},
    { initialNumItems: 200 },
  );
  const { status, loadMore } = players;
  useEffect(() => {
    if (status === "CanLoadMore") loadMore(200);
  }, [status, loadMore]);
  const roster = useMemo(() => {
    return players.results.flatMap((player) => {
      const teams = player.nhlTeam?.filter((team) => team.trim());
      if (!teams?.length) return [];
      const id = Number(player.nhlApiId);
      return [
        {
          id: player.id,
          playerName: player.fullName,
          country: player.country,
          hand: player.handedness,
          positions: player.nhlPos ?? [],
          position: player.posGroup,
          nhlTeam: teams,
          nhlPlayerId: Number.isSafeInteger(id) && id > 0 ? id : null,
          overall: player.currentRating,
          contractValue: player.overallRating,
        },
      ];
    });
  }, [players.results]);
  return {
    players: roster,
    seasonStartYear,
    isLoading: status !== "Exhausted",
  };
}

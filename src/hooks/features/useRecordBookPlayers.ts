"use client";
import { useMemo } from "react";
import {
  usePlayerSplitsByTeams,
  usePlayerTotalsByPlayers,
} from "../main/usePlayerStats";
import { usePlayersByIds } from "../main/usePlayer";
import { usePlayerAwards } from "../main/usePlayerAward";
import { useTeamAwards } from "../main/useTeamAward";
import { useNHLTeams } from "../main/useTeam";
import type {
  PlayerSplitStatLine,
  RecordBookView,
  TeamRecordBookProps,
  TeamRecordBookScopeProps,
} from "@gshl-types";
import { recordBookAwardPlayerIds } from "@gshl-utils/features/team-record-book";
import { AwardsList } from "@gshl-utils";

const EMPTY_CAREER_SPLITS: PlayerSplitStatLine[] = [];

export function useRecordBookPlayers(
  { allTeams, currentTeam, seasons }: TeamRecordBookScopeProps,
  seasonId: string | undefined,
  view: RecordBookView,
) {
  const teams = useMemo(
    () =>
      allTeams.filter(
        (t) =>
          Boolean(currentTeam.ownerId) &&
          t.ownerId === currentTeam.ownerId &&
          (!seasonId || t.seasonId === seasonId),
      ),
    [allTeams, currentTeam.ownerId, seasonId],
  );
  const teamIds = useMemo(() => teams.map((t) => t.id), [teams]);
  const splits = usePlayerSplitsByTeams({ teamIds });
  const nhl = useNHLTeams();
  const awards = usePlayerAwards({ seasonId });
  const cups = useTeamAwards({ seasonId, award: AwardsList.GSHL_CUP });
  const ready = !splits.isLoading && !splits.error;
  const playerIds = useMemo(
    () => [...new Set(splits.data.map((row) => row.playerId))],
    [splits.data],
  );
  const profiles = usePlayersByIds(playerIds, ready);
  const winners = useMemo(() => {
    const idSet = new Set(playerIds);
    return recordBookAwardPlayerIds(
      awards.data,
      teams,
      new Set(teamIds),
    ).filter((id) => idSet.has(id));
  }, [awards.data, playerIds, teamIds, teams]);
  const totals = usePlayerTotalsByPlayers(winners, ready && !awards.isLoading);
  const data = useMemo<TeamRecordBookProps>(
    () => ({
      currentTeam,
      allTeams: teams,
      seasons,
      seasonSplits: splits.data,
      careerSplits: view === "career" ? splits.data : EMPTY_CAREER_SPLITS,
      nhlTeams: nhl.data,
      playerAwards: awards.data,
      teamAwards: cups.data,
      players: profiles.data,
      playerTotals: totals.data,
    }),
    [
      awards.data,
      cups.data,
      currentTeam,
      nhl.data,
      profiles.data,
      seasons,
      splits.data,
      teams,
      totals.data,
      view,
    ],
  );
  return {
    error: splits.error,
    isLoading:
      !ready ||
      profiles.isLoading ||
      totals.isLoading ||
      nhl.isLoading ||
      awards.isLoading ||
      cups.isLoading,
    data,
  };
}

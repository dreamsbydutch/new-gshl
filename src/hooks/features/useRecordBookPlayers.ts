"use client";
import {
  useCareerSplits,
  usePlayerSplitsByTeams,
  usePlayerTotalsByPlayers,
} from "../main/usePlayerStats";
import { usePlayersByIds } from "../main/usePlayer";
import { usePlayerAwards } from "../main/usePlayerAward";
import { useTeamAwards } from "../main/useTeamAward";
import { useNHLTeams } from "../main/useTeam";
import type { RecordBookView, TeamRecordBookProps } from "@gshl-types";
import { recordBookAwardPlayerIds } from "@gshl-utils/features/team-record-book";
import { AwardsList } from "@gshl-utils";

export function useRecordBookPlayers(
  {
    allTeams,
    currentTeam,
    seasons,
  }: Pick<TeamRecordBookProps, "currentTeam" | "allTeams" | "seasons">,
  seasonId: string | undefined,
  view: RecordBookView,
) {
  const teams = allTeams.filter(
    (t) =>
      currentTeam.ownerId &&
      t.ownerId === currentTeam.ownerId &&
      (!seasonId || t.seasonId === seasonId),
  );
  const teamIds = teams.map((t) => t.id);
  const splits = usePlayerSplitsByTeams({ teamIds });
  const career = useCareerSplits({ teamIds, enabled: view === "career" });
  const nhl = useNHLTeams();
  const awards = usePlayerAwards({ seasonId });
  const cups = useTeamAwards({ seasonId, award: AwardsList.GSHL_CUP });
  const ready = !splits.isLoading && !career.isLoading && !splits.error;
  const ids = new Set(
    [...splits.data, ...career.data].map((row) => row.playerId),
  );
  const profiles = usePlayersByIds([...ids], ready);
  const winners = recordBookAwardPlayerIds(
    awards.data,
    teams,
    new Set(teamIds),
  ).filter((id) => ids.has(id));
  const totals = usePlayerTotalsByPlayers(winners, ready && !awards.isLoading);
  return {
    error: splits.error,
    isLoading:
      !ready ||
      profiles.isLoading ||
      totals.isLoading ||
      nhl.isLoading ||
      awards.isLoading ||
      cups.isLoading,
    data: {
      currentTeam,
      allTeams: teams,
      seasons,
      seasonSplits: splits.data,
      careerSplits: career.data,
      nhlTeams: nhl.data,
      playerAwards: awards.data,
      teamAwards: cups.data,
      players: profiles.data,
      playerTotals: totals.data,
    },
  };
}

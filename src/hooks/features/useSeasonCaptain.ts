"use client";

import { usePlayerSplitsByTeams } from "../main/usePlayerStats";
import { usePlayersByIds } from "../main/usePlayer";
import { usePlayerTransactions } from "../main/usePlayerHistory";
import {
  captainCandidates,
  eligibleCaptain,
} from "@gshl-utils/features/season-captain";
import type { Season } from "@gshl-types";
import archived from "@gshl-lib/config/season-captains.json";

const saved: Record<
  string,
  {
    id: string;
    fullName: string;
    role?: string;
    through?: string;
    previousCaptainId?: string;
    investment?: Record<string, number>;
    talent?: Record<string, number | null>;
    replacements?: Record<string, number>;
    bonuses?: Record<string, number>;
  }
> = archived;

export function useSeasonCaptain(teamId: string, season: Season) {
  // Preview and development do not have complete transaction history.
  const snapshot = saved[teamId];
  const talent = snapshot?.talent;
  const live =
    process.env.NEXT_PUBLIC_VERCEL_ENV === "production" && talent !== undefined;
  const captain = live ? undefined : snapshot;
  const splits = usePlayerSplitsByTeams({ teamIds: live ? [teamId] : [] });
  const players = usePlayersByIds(splits.data.map((row) => row.playerId));
  return {
    captain,
    candidates: !live
      ? []
      : captainCandidates(
          splits.data,
          players.data,
          season.year,
          talent,
          snapshot?.bonuses,
          snapshot?.replacements,
          snapshot,
        ),
    loading: splits.isLoading || players.isLoading,
  };
}

export function useCaptainEligibility(
  teamId: string,
  seasonId: string,
  candidate: ReturnType<typeof captainCandidates>[number],
) {
  const result = usePlayerTransactions(candidate.id, [seasonId]);
  const moves = result?.moves[seasonId];
  return {
    loading: !result || result.loading,
    failed: result?.failed,
    eligible: moves && eligibleCaptain(teamId, moves, candidate),
  };
}

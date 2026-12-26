"use client";

import { useMemo } from "react";
import { usePlayerSplitsByTeams } from "../main/usePlayerStats";
import { usePlayersByIds } from "../main/usePlayer";
import { usePlayerTransactions } from "../main/usePlayerHistory";
import {
  captainCandidates,
  eligibleCaptain,
} from "@gshl-utils/features/season-captain";
import type {
  Season,
  SeasonCaptainCandidate,
  SeasonCaptainSnapshot,
} from "@gshl-types";
import archived from "@gshl-lib/config/season-captains.json";

const saved = archived as Record<string, SeasonCaptainSnapshot>;
const EMPTY_IDS: string[] = [];
const EMPTY_CANDIDATES: SeasonCaptainCandidate[] = [];

export function useSeasonCaptain(teamId: string, season: Season) {
  // Preview and development do not have complete transaction history.
  const snapshot = saved[teamId];
  const talent = snapshot?.talent;
  const live =
    process.env.NEXT_PUBLIC_VERCEL_ENV === "production" && talent !== undefined;
  const captain = live ? undefined : snapshot;
  const teamIds = useMemo(() => (live ? [teamId] : EMPTY_IDS), [live, teamId]);
  const splits = usePlayerSplitsByTeams({ teamIds });
  const playerIds = useMemo(
    () => [...new Set(splits.data.map((row) => row.playerId))],
    [splits.data],
  );
  const players = usePlayersByIds(playerIds, live);
  const candidates = useMemo(
    () =>
      !live || talent === undefined
        ? EMPTY_CANDIDATES
        : captainCandidates(
            splits.data,
            players.data,
            season.year,
            talent,
            snapshot?.bonuses,
            snapshot?.replacements,
            snapshot,
          ),
    [live, players.data, season.year, snapshot, splits.data, talent],
  );
  return {
    captain,
    candidates,
    loading: splits.isLoading || players.isLoading,
  };
}

export function useCaptainEligibility(
  teamId: string,
  seasonId: string,
  candidate: SeasonCaptainCandidate,
) {
  const seasonIds = useMemo(() => [seasonId], [seasonId]);
  const result = usePlayerTransactions(candidate.id, seasonIds);
  const moves = result?.moves[seasonId];
  return {
    loading: !result || result.loading,
    failed: result?.failed,
    eligible: moves && eligibleCaptain(teamId, moves, candidate),
  };
}

"use client";

import { useMemo } from "react";

import { playerSeasonRatings } from "../../lib/utils/domain/hockey-ratings";
import {
  useFinishedHockeySeasons,
  useHockeyRatings,
} from "../main/useHockeyRatings";

/** One player's talent, this season's rating and every season before it. */
export function usePlayerRatingHistory(nhlPlayerId: number) {
  const current = useHockeyRatings();
  const finished = useFinishedHockeySeasons();
  const { data } = current;
  const row = useMemo(
    () => data?.rows.find((r) => r.nhlPlayerId === nhlPlayerId),
    [data, nhlPlayerId],
  );
  const seasons = useMemo(
    () =>
      finished.data ? playerSeasonRatings(nhlPlayerId, finished.data) : [],
    [nhlPlayerId, finished.data],
  );
  return {
    row,
    seasons,
    counts: data?.counts,
    season: data?.season,
    through: data?.through,
    isLoading: current.isLoading || finished.isLoading,
    failed: (!data && !!current.error) || finished.failed,
    retry: () => {
      current.retry();
      finished.retry();
    },
  };
}

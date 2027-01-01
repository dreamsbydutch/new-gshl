"use client";

import { useMemo } from "react";

import { useHockeyRatings } from "../main/useHockeyRatings";

/** One player's Hockey Talent and where it ranks. */
export function usePlayerHockeyTalent(nhlPlayerId: number) {
  const { data, error, isLoading, retry } = useHockeyRatings();
  const row = useMemo(
    () => data?.rows.find((r) => r.nhlPlayerId === nhlPlayerId),
    [data, nhlPlayerId],
  );
  return {
    row,
    counts: data?.counts,
    through: data?.through,
    isLoading,
    failed: !data && !!error,
    retry,
  };
}

"use client";

import { useLayoutEffect } from "react";
import { useConvex, useQuery } from "convex/react";

import { api } from "../../../convex/_generated/api";
import type { MatchupDetailsPayload } from "@gshl-types";

/** Loads the exact public payload for a single matchup details page. */
export function useMatchupDetails(matchupId: string) {
  const enabled = Boolean(matchupId);
  const result = useQuery(
    api.matchup.details,
    enabled ? { matchupId } : "skip",
  );
  const client = useConvex();
  // Keep the query live before Convex releases its watch in passive cleanup.
  useLayoutEffect(() => {
    if (!matchupId) return;
    return () => {
      client.prewarmQuery({
        query: api.matchup.details,
        args: { matchupId },
        extendSubscriptionFor: 90_000,
      });
    };
  }, [client, matchupId]);

  const data: MatchupDetailsPayload | null = result ?? null;

  return {
    data,
    isLoading: enabled && result === undefined,
    error: null,
  };
}

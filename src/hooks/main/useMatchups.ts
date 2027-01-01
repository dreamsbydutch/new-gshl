"use client";

import { useLayoutEffect } from "react";
import { useConvex, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Matchup, UseMatchupsOptions } from "@gshl-types";
import { matchupRatings } from "@gshl-utils/domain/matchup-rating";
import { normalizePlayoffMatchupOutcome } from "@gshl-utils/domain/matchup";

const seasonOrder = { seasonId: "asc" } as const;

export function useMatchups(options: UseMatchupsOptions = {}) {
  const {
    matchupId,
    weekId,
    seasonId,
    orderBy = seasonOrder,
    enabled: requested = true,
  } = options;
  const enabled = requested && [matchupId, weekId, seasonId].some(Boolean);
  const where: Record<string, unknown> = {};
  if (matchupId) where.id = String(matchupId);
  if (weekId) where.weekId = String(weekId);
  if (seasonId) where.seasonId = String(seasonId);
  const result = useQuery(
    api.frontend.matchups,
    enabled
      ? {
          ...(Object.keys(where).length ? { where } : {}),
          orderBy,
        }
      : "skip",
  );
  const client = useConvex();
  const retainSeasonList =
    enabled && !weekId && !matchupId && orderBy === seasonOrder;
  useLayoutEffect(() => {
    if (!seasonId || !retainSeasonList) return;
    return () => {
      client.prewarmQuery({
        query: api.frontend.matchups,
        args: { where: { seasonId }, orderBy: seasonOrder },
        extendSubscriptionFor: 90_000,
      });
    };
  }, [client, retainSeasonList, seasonId]);
  const data = ((result ?? []) as unknown as Matchup[]).map((row) =>
    normalizePlayoffMatchupOutcome({ ...row, ...matchupRatings(row) }),
  );
  return {
    data,
    isLoading: enabled && result === undefined,
    isFetching: enabled && result === undefined,
    error: null,
  };
}

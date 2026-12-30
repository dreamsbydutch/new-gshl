"use client";
import { useMemo } from "react";
import { useQueryRows } from "./useQueryRows";
import { useQuery, type RequestForQueries } from "convex/react";
import type { TeamSeasonStatLine } from "@gshl-types";
import { SeasonType } from "@gshl-utils/domain/constants";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function useLeagueDraftRatings(seasonIds: readonly string[]) {
  const seasonKey = [...new Set(seasonIds)].sort().join(",");
  const requests = useMemo<RequestForQueries>(
    () =>
      seasonKey
        ? Object.fromEntries(
            seasonKey.split(",").map((seasonId) => [
              seasonId,
              {
                query: api.frontend.teamSeasonStats,
                args: {
                  where: { seasonId, seasonType: SeasonType.REGULAR_SEASON },
                },
              },
            ]),
          )
        : {},
    [seasonKey],
  );
  return useQueryRows<TeamSeasonStatLine>(requests);
}

export function useOwnerDraftHistory(
  ownerId: string | null | undefined,
  seasonId: string | null,
  review = false,
) {
  const data = useQuery(
    api.frontend.ownerDraftHistory,
    ownerId
      ? {
          ownerId: ownerId as Id<"owners">,
          ...(seasonId ? { seasonId: seasonId as Id<"seasons"> } : {}),
          ...(review ? { review } : {}),
        }
      : "skip",
  );
  return { data, isLoading: Boolean(ownerId) && data === undefined };
}

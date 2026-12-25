"use client";
import { useMemo } from "react";
import { useQueries, useQuery, type RequestForQueries } from "convex/react";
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
  const pages = Object.values(useQueries(requests));
  for (const page of pages) if (page instanceof Error) throw page;
  // Wait for every season so the scale never depends on response order.
  return pages.some((page) => page === undefined)
    ? undefined
    : (pages.flat() as TeamSeasonStatLine[]);
}

export function useOwnerDraftHistory(
  ownerId: string | null | undefined,
  seasonId: string | null,
) {
  const data = useQuery(
    api.frontend.ownerDraftHistory,
    ownerId
      ? {
          ownerId: ownerId as Id<"owners">,
          ...(seasonId ? { seasonId: seasonId as Id<"seasons"> } : {}),
        }
      : "skip",
  );
  return { data, isLoading: Boolean(ownerId) && data === undefined };
}

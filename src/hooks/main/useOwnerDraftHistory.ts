"use client";
import { useMemo } from "react";
import { useQueryRows } from "./useQueryRows";
import { useQuery, type RequestForQueries } from "convex/react";
import type {
  PlayerSplitStatLine,
  PlayerTotalStatLine,
  TeamSeasonStatLine,
} from "@gshl-types";
import { SeasonType } from "@gshl-utils/domain/constants";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function useDraftSeasonStats(seasonId: string | null, rated: boolean) {
  const args = seasonId
    ? { where: { seasonId, seasonType: SeasonType.REGULAR_SEASON } }
    : ("skip" as const);
  const totals = useQuery(api.frontend.playerTotalStats, args) as unknown as
    | PlayerTotalStatLine[]
    | undefined;
  const splits = useQuery(
    api.frontend.playerSplitStats,
    rated ? args : "skip",
  ) as unknown as PlayerSplitStatLine[] | undefined;
  return {
    totals,
    splits,
    isLoading: !!seasonId && (!totals || (rated && !splits)),
  };
}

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

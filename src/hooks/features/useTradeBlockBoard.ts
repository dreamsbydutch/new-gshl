"use client";

import { useMemo } from "react";
import { useTradeBlockMarket, useListedPlayerIds } from "../main/useTradeBlock";
import { useNHLResource } from "../main/useNHL";
import { useSeasonNhlStats } from "../main/usePlayerStats";
import {
  categoryReport,
  indexCategories,
  indexRosterRatings,
} from "@gshl-utils/features/roster-categories";

import type { TradeAsset } from "@gshl-lib/types/trades";

export function useTradeBlockPlayerIds({
  rosterOwnerId,
  showMarket,
  includePicks,
}: {
  rosterOwnerId?: string | null;
  showMarket: boolean;
  includePicks: boolean;
}) {
  // Reuse the board subscription on trade tabs. Other views only need badges.
  const shareBoard = showMarket && includePicks;
  const { data: ids } = useListedPlayerIds(
    !shareBoard && (showMarket || Boolean(rosterOwnerId)),
    rosterOwnerId,
  );
  const { data: board } = useTradeBlockMarket(shareBoard, true);
  return useMemo(
    () => new Set(board?.listings.map((player) => player.playerId) ?? ids),
    [board, ids],
  );
}

export function useTradeBlockBoard(
  seasonId: string,
  loadRatings: boolean,
  includeCategoryStats = true,
) {
  const market = useTradeBlockMarket(true, true);
  const { data } = market;
  const ratingSeasonId =
    loadRatings || data?.listings.length ? seasonId : undefined;
  const season = useSeasonNhlStats(ratingSeasonId);
  const ratingLookup = useMemo(
    () =>
      ratingSeasonId
        ? indexRosterRatings("season", season.data, [])
        : undefined,
    [ratingSeasonId, season.data],
  );
  const stats = useNHLResource(
    includeCategoryStats && data?.listings.length
      ? "/api/nhl/roster-categories?period=season"
      : null,
    categoryReport,
    300,
  );
  const lookup = useMemo(() => indexCategories(stats.data ?? []), [stats.data]);
  const listings = useMemo<TradeAsset[]>(
    () => [
      ...(data?.listings ?? []),
      ...(data?.picks ?? []).filter((p) => p.listingId),
    ],
    [data?.listings, data?.picks],
  );
  const candidates = useMemo<TradeAsset[]>(
    () => [
      ...(data?.candidates ?? []),
      ...(data?.picks ?? []).filter((p) => p.ownerId === data?.viewerOwnerId),
    ],
    [data?.candidates, data?.picks, data?.viewerOwnerId],
  );
  const partners = useMemo(() => data?.partners ?? [], [data?.partners]);
  return {
    market,
    ratingLookup,
    ratingsLoading: season.isLoading,
    lookup,
    stats,
    listings,
    candidates,
    partners,
    viewer: data?.viewerOwnerId,
    viewerTeam: data?.viewerTeam ?? null,
    canManage: Boolean(data?.viewerOwnerId && data.canManage),
  };
}

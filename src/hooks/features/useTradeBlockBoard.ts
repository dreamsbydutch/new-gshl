"use client";

import { useMemo } from "react";
import { useTradeBlockMarket, useTradePartnerAssets } from "../main/useTradeBlock";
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
  // Roster and salary views only need one owner. Market views share the board query.
  const roster = useTradePartnerAssets(rosterOwnerId);
  const market = useTradeBlockMarket(showMarket, includePicks);
  const players = showMarket ? market.data?.listings : roster.data?.players;
  return useMemo(
    () => new Set(players?.filter((p) => p.listingId).map((p) => p.playerId)),
    [players],
  );
}

export function useTradeBlockBoard(seasonId: string, loadRatings: boolean) {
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
    data?.listings.length ? "/api/nhl/roster-categories?period=season" : null,
    categoryReport,
    300,
  );
  const lookup = useMemo(() => indexCategories(stats.data ?? []), [stats.data]);
  const picks = data?.picks ?? [];
  const listings: TradeAsset[] = [
    ...(data?.listings ?? []),
    ...picks.filter((p) => p.listingId),
  ];
  const candidates: TradeAsset[] = [
    ...(data?.candidates ?? []),
    ...picks.filter((p) => p.ownerId === data?.viewerOwnerId),
  ];
  return {
    market,
    ratingLookup,
    ratingsLoading: season.isLoading,
    lookup,
    stats,
    listings,
    candidates,
    partners: data?.partners ?? [],
    viewer: data?.viewerOwnerId,
    viewerTeam: data?.viewerTeam ?? null,
    canManage: Boolean(data?.viewerOwnerId && data.canManage),
  };
}

"use client";

import { useMemo } from "react";
import { useTradeBlockMarket } from "../main/useTradeBlock";
import { useNHLResource } from "../main/useNHL";
import {
  categoryReport,
  indexCategories,
} from "@gshl-utils/features/roster-categories";

import type { TradeAsset } from "@gshl-lib/types/trades";

export function useTradeBlockBoard() {
  const market = useTradeBlockMarket(true, true);
  const { data } = market;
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
    lookup,
    stats,
    listings,
    candidates,
    viewer: data?.viewerOwnerId,
    canManage: Boolean(data?.viewerOwnerId && data.canManage),
  };
}

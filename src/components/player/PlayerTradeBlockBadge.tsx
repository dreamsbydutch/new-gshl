"use client";

import { createContext, useContext } from "react";
import { ArrowLeftRight } from "lucide-react";
import type { PlayerTradeBlockBadgeProps } from "@gshl-lib/types/player-props";

export const TradeBlockPlayerIds = createContext<ReadonlySet<string>>(
  new Set(),
);

export function PlayerTradeBlockBadge({
  playerId,
}: PlayerTradeBlockBadgeProps) {
  const listedIds = useContext(TradeBlockPlayerIds);
  return listedIds.has(playerId) ? <TradeBlockIcon /> : null;
}

export function TradeBlockIcon() {
  return (
    <span
      title="On the trade block"
      className="inline-flex shrink-0 align-middle text-amber-700"
    >
      <ArrowLeftRight
        className="size-3.5"
        strokeWidth={2.5}
        aria-hidden="true"
      />
      <span className="sr-only">On the trade block</span>
    </span>
  );
}

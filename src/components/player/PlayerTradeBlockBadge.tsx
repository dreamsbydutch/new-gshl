"use client";

import { createContext, useContext } from "react";
import { ArrowLeftRight } from "lucide-react";

export const TradeBlockPlayerIds = createContext<ReadonlySet<string>>(new Set());

export function PlayerTradeBlockBadge({ playerId }: { playerId: string }) {
  const listedIds = useContext(TradeBlockPlayerIds);
  return listedIds.has(playerId) ? <TradeBlockIcon /> : null;
}

export function TradeBlockIcon() {
  return (
    <span
      title="On the trade block"
      className="inline-flex shrink-0 align-middle text-amber-700"
    >
      <ArrowLeftRight className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
      <span className="sr-only">On the trade block</span>
    </span>
  );
}

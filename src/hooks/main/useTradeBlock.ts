"use client";

import { useConvexAuth, useQuery } from "convex/react";

import { api } from "../../../convex/_generated/api";
import type { FunctionArgs } from "convex/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { useDomainMutation } from "./useDomainMutation";

export function useListedPlayerIds(enabled: boolean, ownerId?: string | null) {
  const { isAuthenticated } = useConvexAuth();
  const data = useQuery(
    api.tradeBlock.listedPlayerIds,
    enabled && isAuthenticated
      ? ownerId
        ? { ownerId: ownerId as Id<"owners"> }
        : {}
      : "skip",
  );
  return { data };
}

export function useTradeBlockMarket(enabled = true, includePicks = false) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated;
  const data = useQuery(
    api.tradeBlock.market,
    canQuery ? (includePicks ? { includePicks: true } : {}) : "skip",
  );
  return {
    data,
    isLoading:
      enabled && (isAuthLoading || (isAuthenticated && data === undefined)),
    saveBatch: useDomainMutation(
      api.tradeBlock.saveBatch,
      (
        items: Array<
          ({ playerId: string } | { pickId: string }) & { note?: string }
        >,
      ) => ({
        items: items.map((item) =>
          "pickId" in item
            ? { pickId: item.pickId as Id<"draftPicks">, note: item.note }
            : { playerId: item.playerId as Id<"players">, note: item.note },
        ),
      }),
    ),
    save: useDomainMutation(
      api.tradeBlock.save,
      (
        args: Omit<FunctionArgs<typeof api.tradeBlock.save>, "playerId"> & {
          playerId: string;
        },
      ) => ({ ...args, playerId: args.playerId as Id<"players"> }),
    ),
    remove: useDomainMutation(
      api.tradeBlock.remove,
      (args: { listingId: string }) => ({
        ...args,
        listingId: args.listingId as Id<"tradeBlockEntries">,
      }),
    ),
  };
}

export function useTradePartnerAssets(
  partnerOwnerId?: string | null,
  enabled = true,
) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated && Boolean(partnerOwnerId);
  const data = useQuery(
    api.tradeBlock.partnerAssets,
    canQuery ? { partnerOwnerId: partnerOwnerId as Id<"owners"> } : "skip",
  );
  return {
    data,
    isLoading:
      enabled &&
      Boolean(partnerOwnerId) &&
      (isAuthLoading || (isAuthenticated && data === undefined)),
  };
}

"use client";

import { useConvexAuth, useQuery } from "convex/react";

import { api } from "../../../convex/_generated/api";
import type { FunctionArgs } from "convex/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { useDomainMutation } from "./useDomainMutation";

export function useTradeBlockMarket(enabled = true) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated;
  const data = useQuery(api.tradeBlock.market, canQuery ? {} : "skip");
  return {
    data,
    isLoading:
      enabled && (isAuthLoading || (isAuthenticated && data === undefined)),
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

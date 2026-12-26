"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useDomainMutation } from "./useDomainMutation";

export function useWaivers(seasonId?: string, enabled = true) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated && Boolean(seasonId);
  const data = useQuery(
    api.waivers.pool,
    canQuery ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );
  return {
    data,
    isLoading:
      enabled &&
      Boolean(seasonId) &&
      (isAuthLoading || (isAuthenticated && data === undefined)),
    addPlayer: useDomainMutation(
      api.waivers.addPlayer,
      (args: { seasonId: string; playerId: string }) => ({
        seasonId: args.seasonId as Id<"seasons">,
        playerId: args.playerId as Id<"players">,
      }),
    ),
  };
}

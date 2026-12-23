"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useDomainMutation } from "./useDomainMutation";

export function useIncomingTradeCount(enabled: boolean) {
  const { isAuthenticated } = useConvexAuth();
  const count = useQuery(
    api.tradeProposals.incomingCount,
    enabled && isAuthenticated ? {} : "skip",
  );
  return { incomingTradeCount: count ?? 0 };
}

export function useProposeTrade() {
  return useDomainMutation(
    api.tradeProposals.propose,
    (args: {
      recipientOwnerId: string;
      proposerPlayerIds: string[];
      recipientPlayerIds: string[];
      proposerPickIds: string[];
      recipientPickIds: string[];
      note?: string;
    }) => ({
      recipientOwnerId: args.recipientOwnerId as Id<"owners">,
      proposerPlayerIds: args.proposerPlayerIds as Id<"players">[],
      recipientPlayerIds: args.recipientPlayerIds as Id<"players">[],
      proposerPickIds: args.proposerPickIds as Id<"draftPicks">[],
      recipientPickIds: args.recipientPickIds as Id<"draftPicks">[],
      note: args.note,
    }),
  );
}

export function useTradeProposals(enabled = true) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated;
  const data = useQuery(api.tradeProposals.list, canQuery ? {} : "skip");

  return {
    data,
    isLoading:
      enabled && (isAuthLoading || (isAuthenticated && data === undefined)),
    accept: useDomainMutation(
      api.tradeProposals.accept,
      (args: { proposalId: string }) => ({
        proposalId: args.proposalId as Id<"tradeProposals">,
      }),
    ),
    decline: useDomainMutation(
      api.tradeProposals.decline,
      (args: { proposalId: string; responseNote?: string }) => ({
        proposalId: args.proposalId as Id<"tradeProposals">,
        responseNote: args.responseNote,
      }),
    ),
    cancel: useDomainMutation(
      api.tradeProposals.cancel,
      (args: { proposalId: string }) => ({
        proposalId: args.proposalId as Id<"tradeProposals">,
      }),
    ),
  };
}

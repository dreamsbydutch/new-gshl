"use client";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function useDraftReport(
  seasonIds: string[],
  ownerId: string | null | undefined,
  career: boolean,
) {
  return useQuery(api.frontend.draftReport, {
    seasonIds: seasonIds as Id<"seasons">[],
    ownerId: ownerId ? (ownerId as Id<"owners">) : undefined,
    career,
  });
}
export function useOwnerDraftHistory(
  ownerId: string | null | undefined,
  seasonId: string | null,
  review = false,
) {
  const data = useQuery(
    api.frontend.ownerDraftHistory,
    ownerId && seasonId
      ? {
          detailOnly: true,
          ownerId: ownerId as Id<"owners">,
          seasonId: seasonId as Id<"seasons">,
          ...(review ? { review } : {}),
        }
      : "skip",
  );
  return { data, isLoading: Boolean(ownerId && seasonId) && data === undefined };
}

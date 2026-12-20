"use client";

import type { OwnerRankingsBrowserViewModel } from "@gshl-types";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

export function useOwnerRankings() {
  const data = useQuery(api.frontend.ownerRankings, {}) as
    | (OwnerRankingsBrowserViewModel & {
        publishedAt?: number | null;
      })
    | undefined;
  return { data, isLoading: data === undefined };
}

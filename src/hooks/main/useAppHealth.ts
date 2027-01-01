"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { UsageRange } from "@gshl-types";
import { useAppMutation } from "./useAppMutation";

export function useAppHealth(range: UsageRange) {
  const { isAuthenticated } = useConvexAuth();
  return {
    overview: useQuery(api.health.overview, isAuthenticated ? {} : "skip"),
    usage: useQuery(api.health.usage, isAuthenticated ? { range } : "skip"),
    // The status tiles always describe the last 24 hours.
    recent: useQuery(
      api.health.usage,
      isAuthenticated ? { range: "24h" } : "skip",
    ),
    runCheck: useAppMutation(api.health.runCheck),
  };
}

"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useAppMutation } from "./useAppMutation";
import { normalizeJobRuns } from "@gshl-utils";
import type { JobRun, QueryLike, UseJobAdminResult } from "@gshl-types";

export function useJobAdmin(): UseJobAdminResult {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const catalog = useQuery(
    api.frontend.jobCatalog,
    isAuthenticated ? {} : "skip",
  );
  const runs = useQuery(
    api.frontend.jobRuns,
    isAuthenticated ? { limit: 50 } : "skip",
  );
  const normalizedRuns = normalizeJobRuns(runs);
  const runsState: QueryLike<JobRun[]> = {
    data: normalizedRuns,
    isLoading: isAuthLoading || (isAuthenticated && runs === undefined),
    error: null,
  };
  return {
    catalog: {
      data: catalog,
      isLoading: isAuthLoading || (isAuthenticated && catalog === undefined),
      error: null,
    },
    runs: runsState,
    start: useAppMutation(api.frontend.startJob),
    cancel: useAppMutation(api.frontend.cancelJob),
    retry: useAppMutation(api.frontend.retryJob),
  };
}

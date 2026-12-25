"use client";

import { useMemo } from "react";
import { useQueries, type RequestForQueries } from "convex/react";

export function useQueryRows<T>(
  requests: RequestForQueries,
  allowPartial = false,
) {
  const results = useQueries(requests);
  return useMemo(() => {
    const pages = Object.values(results);
    for (const page of pages) if (page instanceof Error) throw page;
    const isLoading = pages.includes(undefined);
    const data =
      isLoading && !allowPartial
        ? []
        : pages.flatMap((page) => (Array.isArray(page) ? (page as T[]) : []));
    return { data, isLoading };
  }, [results, allowPartial]);
}

"use client";
import { useState } from "react";
import { useNHLResource } from "@gshl-hooks/main/useNHL";
import { periodRanksSchema } from "@gshl-utils/features/nhl-period-ranks";
import type { z } from "zod";

function weeksBefore(date: string, weeks: number) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - weeks * 7);
  return day.toISOString().slice(0, 10);
}

function useWeekReport(url: string, end: string, enabled: boolean) {
  return useNHLResource(
    enabled ? url + "&days=7&end=" + end : null,
    periodRanksSchema,
    3600,
  );
}

export function useWeeklyRatingTrend({
  periodUrl,
  through,
  trendStartDate,
  weekReport,
}: {
  periodUrl: string;
  through: string;
  trendStartDate?: string;
  weekReport: {
    data?: z.infer<typeof periodRanksSchema>;
    isLoading: boolean;
    error?: string;
  };
}) {
  const [page, setPage] = useState(0);
  const ends = [3, 2, 1, 0].map((offset) =>
    weeksBefore(through, page * 4 + offset),
  );
  const eligible = (end: string) => !trendStartDate || end >= trendStartDate;
  const a = useWeekReport(periodUrl, ends[0]!, eligible(ends[0]!));
  const b = useWeekReport(periodUrl, ends[1]!, eligible(ends[1]!));
  const c = useWeekReport(periodUrl, ends[2]!, eligible(ends[2]!));
  const previous = useWeekReport(
    periodUrl,
    ends[3]!,
    page > 0 && eligible(ends[3]!),
  );
  const reports = [a, b, c, page === 0 ? weekReport : previous];
  const data = ends.map((end, i) => ({
    end,
    rating: reports[i]?.data?.metrics.Rating?.value ?? null,
  }));
  const hasPoints = data.some((point) => point.rating !== null);
  return {
    data,
    hasPoints,
    loading: reports.some((r) => r.isLoading),
    error: reports.some((r) => r.error),
    canGoEarlier: !!trendStartDate && weeksBefore(ends[0]!, 1) >= trendStartDate,
    canGoLater: page > 0,
    earlier: () => setPage(page + 1),
    later: () => setPage(page - 1),
  };
}

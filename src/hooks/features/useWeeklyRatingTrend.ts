"use client";
import { useEffect, useMemo, useState } from "react";
import { useNHLResource } from "@gshl-hooks/main/useNHL";
import {
  periodRanksSchema,
  seasonRatingWeeks,
} from "@gshl-utils/features/nhl-period-ranks";
import type { UseWeeklyRatingTrendOptions } from "@gshl-lib/types/hook-feature-options";

export function useWeeklyRatingTrend({
  periodUrl,
  through,
  trendStartDate,
  trendEndDate,
}: UseWeeklyRatingTrendOptions) {
  const weeks = useMemo(
    () => seasonRatingWeeks(trendStartDate, trendEndDate, through),
    [trendStartDate, trendEndDate, through],
  );
  const latest = weeks.at(-1);
  const current = useNHLResource(
    latest ? periodUrl + "&end=" + latest.end + "&days=" + latest.days : null,
    periodRanksSchema,
    through < trendEndDate ? 60 : 3600,
  );
  const [ratings, setRatings] = useState<
    Record<string, number | null | "error">
  >({});
  useEffect(() => {
    const controller = new AbortController();
    setRatings({});
    // Limit concurrent league-wide reports and cancel the queue on tab changes.
    let next = weeks.length - 2;
    async function load() {
      while (!controller.signal.aborted) {
        const week = weeks[next--];
        if (!week) return;
        const url = periodUrl + "&end=" + week.end + "&days=" + week.days;
        let rating: number | null | "error";
        try {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) throw new Error("Weekly report unavailable");
          const report = periodRanksSchema.parse(await response.json());
          rating = report.metrics.Rating?.value ?? null;
        } catch {
          rating = "error";
        }
        if (!controller.signal.aborted)
          setRatings((previous) => ({ ...previous, [week.end]: rating }));
      }
    }
    void load();
    void load();
    return () => controller.abort();
  }, [periodUrl, weeks]);
  const data = weeks.map(({ end, timestamp }) => {
    const rating =
      end === latest?.end ? current.data?.metrics.Rating?.value : ratings[end];
    return {
      end,
      timestamp,
      rating: typeof rating === "number" ? rating : null,
    };
  });
  return {
    data,
    hasPoints: data.some((point) => point.rating !== null),
    loading:
      current.isLoading ||
      weeks.some((week) => week !== latest && ratings[week.end] === undefined),
    error: Boolean(current.error) || Object.values(ratings).includes("error"),
  };
}

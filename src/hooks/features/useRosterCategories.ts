"use client";
import { useEffect, useMemo, useState } from "react";
import { cardStatsVisibility } from "@gshl-utils/features/best-ball-roster";
import { useNHLResource } from "../main/useNHL";
import { useSeasonNhlStats } from "../main/usePlayerStats";
import {
  type categoryPeriods,
  categoryReport,
  indexCategories,
  indexRosterRatings,
} from "@gshl-utils/features/roster-categories";

const preferenceKey = "gshl.roster.cardDetails";
export function useRosterCategories(
  enabled = true,
  rosterSeasonId?: string,
  waiversOpen = !rosterSeasonId,
) {
  const roster = Boolean(rosterSeasonId);
  const [visible, setVisible] = useState<{
    schedule: boolean;
    stats: "off" | "stats" | "ranks";
  }>({ schedule: true, stats: "stats" });
  useEffect(() => {
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (!saved) return;
      const value: unknown = JSON.parse(saved);
      if (
        value &&
        typeof value === "object" &&
        "schedule" in value &&
        typeof value.schedule === "boolean" &&
        "stats" in value
      ) {
        const stats = value.stats;
        if (
          typeof stats === "boolean" ||
          stats === "stats" ||
          stats === "off" ||
          stats === "ranks"
        ) {
          setVisible({
            schedule: value.schedule,
            stats:
              typeof stats === "boolean"
                ? stats
                  ? "stats"
                  : "off"
                : roster && stats === "ranks"
                  ? "stats"
                  : stats,
          });
        }
      }
    } catch {
      /* Storage is optional. */
    }
  }, [roster]);
  function update(changes: Partial<typeof visible>) {
    const next = { ...visible, ...changes };
    setVisible(next);
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next));
    } catch {
      /* Keep the in-memory preference. */
    }
  }
  const [period, setPeriod] = useState<keyof typeof categoryPeriods>("season");
  const stats = cardStatsVisibility(visible, waiversOpen);
  const loadStats = stats.roster || stats.waivers;
  const { data, error, isLoading } = useNHLResource(
    enabled && (loadStats || (roster && period !== "season"))
      ? "/api/nhl/roster-categories?period=" + period
      : null,
    categoryReport,
    300,
  );
  const season = useSeasonNhlStats(
    period === "season" ? rosterSeasonId : undefined,
  );
  const ratingLookup = useMemo(
    () =>
      roster ? indexRosterRatings(period, season.data, data ?? []) : undefined,
    [roster, period, season.data, data],
  );
  const ranks = visible.stats === "ranks";
  const lookup = useMemo(
    () => (loadStats ? indexCategories(data ?? [], ranks) : undefined),
    [data, loadStats, ranks],
  );
  return {
    ratingLookup,
    roster,
    visible,
    update,
    ranks,
    period,
    setPeriod,
    lookup: stats.roster ? lookup : undefined,
    waiverLookup: stats.waivers ? lookup : undefined,
    error,
    isLoading,
  };
}

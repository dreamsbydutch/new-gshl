"use client";
import { useEffect, useMemo, useState } from "react";
import { useNHLResource } from "../main/useNHL";
import {
  type categoryPeriods,
  categoryReport,
  indexCategories,
} from "@gshl-utils/features/roster-categories";

const preferenceKey = "gshl.roster.cardDetails";
export function useRosterCategories(enabled = true) {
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
              typeof stats === "boolean" ? (stats ? "stats" : "off") : stats,
          });
        }
      }
    } catch {
      /* Storage is optional. */
    }
  }, []);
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
  const { data, error, isLoading } = useNHLResource(
    enabled && visible.stats !== "off"
      ? "/api/nhl/roster-categories?period=" + period
      : null,
    categoryReport,
    300,
  );
  const ranks = visible.stats === "ranks";
  const lookup = useMemo(
    () =>
      visible.stats === "off" ? undefined : indexCategories(data ?? [], ranks),
    [data, visible.stats, ranks],
  );
  return {
    visible,
    update,
    ranks,
    period,
    setPeriod,
    lookup,
    error,
    isLoading,
  };
}

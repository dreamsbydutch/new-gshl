"use client";
import { useMemo, useState } from "react";
import { useNHLResource } from "../main/useNHL";
import {
  type categoryPeriods,
  categoryReport,
  indexCategories,
} from "@gshl-utils/features/roster-categories";

export function useRosterCategories(enabled = true) {
  const [period, setPeriod] = useState<keyof typeof categoryPeriods>("season");
  const { data, error, isLoading } = useNHLResource(
    enabled ? "/api/nhl/roster-categories?period=" + period : null,
    categoryReport,
    300,
  );
  const lookup = useMemo(() => indexCategories(data ?? []), [data]);
  return { period, setPeriod, lookup, error, isLoading };
}

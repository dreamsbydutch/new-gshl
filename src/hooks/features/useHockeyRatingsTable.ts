"use client";

import { useMemo, useState } from "react";

import {
  filterHockeyRatings,
  FINISHED_HOCKEY_SEASONS,
} from "../../lib/utils/domain/hockey-ratings";
import {
  useFinishedHockeySeasons,
  useHockeyRatings,
} from "../main/useHockeyRatings";

const PAGE_SIZE = 50;

export function useHockeyRatingsTable() {
  const current = useHockeyRatings();
  const [year, setYear] = useState<number | null>(null);
  const [ordering, setOrdering] = useState<"talent" | "season">("talent");
  const [position, setPosition] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const isCurrent = year === null || year === current.data?.season;
  const finished = useFinishedHockeySeasons(!isCurrent);
  const by = isCurrent ? ordering : "season";
  const source = isCurrent ? current.data?.rows : finished.data?.get(year);
  const rows = useMemo(
    () => filterHockeyRatings(source ?? [], { by, position, search }),
    [source, by, position, search],
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  /** Any change of view starts again at the first page. */
  const from =
    <T>(change: (value: T) => void) =>
    (value: T) => {
      change(value);
      setPage(0);
    };
  const failed = isCurrent ? !!current.error && !source : finished.failed;
  return {
    seasons: [
      ...(current.data ? [current.data.season] : []),
      ...FINISHED_HOCKEY_SEASONS,
    ],
    season: year ?? current.data?.season ?? null,
    isCurrent,
    through: isCurrent ? current.data?.through : undefined,
    outOfDate: isCurrent && !!current.error && !!source,
    by,
    position,
    search,
    rows: rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE),
    total: rows.length,
    page: currentPage,
    pageCount,
    setPage,
    changeSeason: from(setYear),
    changeOrdering: from(setOrdering),
    changePosition: from(setPosition),
    changeSearch: from(setSearch),
    failed,
    isLoading: !failed && !source && (isCurrent ? current : finished).isLoading,
    retry: isCurrent ? current.retry : finished.retry,
  };
}

"use client";
import { useMemo, useState } from "react";
import { useNhlContractAnalytics } from "../main/useNhlContractAnalytics";
import {
  useFinishedHockeySeasons,
  useHockeyRatings,
} from "../main/useHockeyRatings";
import { rankNormalizedContracts } from "../../lib/utils/domain/normalized-nhl-contracts";
import { contractHockeyRatings } from "../../lib/utils/domain/hockey-value";
import type { HockeyContractSort } from "../../lib/types/hockey-value";

const PAGE_SIZE = 50;

export function useNormalizedNhlContracts() {
  const data = useNhlContractAnalytics();
  const [sortBy, setSortBy] = useState<HockeyContractSort>("salary");
  const current = useHockeyRatings();
  const finished = useFinishedHockeySeasons();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [capDrafts, setCapDrafts] = useState<Record<number, string>>({});
  const [capError, setCapError] = useState<string | null>(null);
  const [capSaved, setCapSaved] = useState(false);
  const caps = useMemo(() => {
    const result: Record<number, number> = { ...data.salaryCaps?.defaults };
    for (const row of data.salaryCaps?.overrides ?? [])
      result[row.seasonStartYear] = row.salaryCap;
    return result;
  }, [data.salaryCaps]);
  const salaryRanked = useMemo(
    () => rankNormalizedContracts(data.contracts, caps),
    [data.contracts, caps],
  );
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (row: (typeof salaryRanked)[number]) =>
      `${row.playerName} ${row.startSeasonStartYear} ${row.expirySeasonStartYear}`
        .toLowerCase()
        .includes(term);
  }, [search]);
  const ratings = useMemo(() => {
    const past = new Map(
      [...(finished.data ?? [])].map(([year, rows]) => [
        year,
        new Map(rows.map((r) => [r.nhlPlayerId, r.season!.rating])),
      ]),
    );
    const now = current.data && {
      seasonStartYear: current.data.season - 1,
      byId: new Map(current.data.rows.map((r) => [r.nhlPlayerId, r])),
    };
    return new Map(
      now && finished.data
        ? salaryRanked.map((row) => [
            row.id,
            contractHockeyRatings(row, past, now),
          ])
        : [],
    );
  }, [finished.data, current.data, salaryRanked]);
  const ranked = useMemo(
    () =>
      salaryRanked
        .map((row) => {
          const hockey = ratings.get(row.id);
          return {
            ...row,
            hockey,
            season: hockey?.average ?? null,
            talent: hockey?.talent ?? null,
          };
        })
        .sort((a, b) =>
          sortBy === "salary"
            ? 0
            : (b[sortBy] ?? -Infinity) - (a[sortBy] ?? -Infinity) ||
              a.playerName.localeCompare(b.playerName) ||
              a.id.localeCompare(b.id),
        ),
    [salaryRanked, ratings, sortBy],
  );
  const rankedRows = useMemo(() => {
    let previous: number | null = null,
      lastRank = 0;
    return ranked.map((row, index) => {
      if (sortBy === "salary")
        return { ...row, rank: row.normalizedAav === null ? null : index + 1 };
      const score = row[sortBy];
      if (score !== null && score !== previous) lastRank = index + 1;
      previous = score;
      return { ...row, rank: score === null ? null : lastRank };
    });
  }, [ranked, sortBy]);
  const filtered = useMemo(
    () => rankedRows.filter(matches),
    [rankedRows, matches],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const years = useMemo(() => {
    const known = new Set(Object.keys(caps).map(Number));
    for (const contract of data.contracts) {
      for (
        let year = contract.startSeasonStartYear;
        year <=
        Math.min(
          contract.expirySeasonStartYear,
          contract.startSeasonStartYear + 30,
        );
        year++
      )
        known.add(year);
    }
    return [...known].sort((a, b) => a - b);
  }, [data.contracts, caps]);
  const saveCaps = async () => {
    setCapError(null);
    setCapSaved(false);
    const rows = Object.entries(capDrafts).map(([year, value]) => ({
      seasonStartYear: Number(year),
      salaryCap: Number(value.replace(/[$,\s]/g, "")),
    }));
    if (
      rows.some(
        (row) =>
          !Number.isFinite(row.salaryCap) ||
          row.salaryCap <= 0 ||
          row.salaryCap > 1_000_000_000,
      )
    ) {
      setCapError(
        "Enter a positive dollar amount up to $1 billion for each edited season.",
      );
      return;
    }
    try {
      await data.saveSalaryCaps.mutateAsync({ rows });
      setCapDrafts({});
      setCapSaved(true);
    } catch (error) {
      setCapError(
        error instanceof Error ? error.message : "Could not save salary caps.",
      );
    }
  };
  const ratingsFailed =
    finished.failed || (Boolean(current.error) && !current.data);
  const ratingsLoading =
    !ratingsFailed && (finished.isLoading || current.isLoading);
  return {
    isLoading: data.isLoading || (sortBy !== "salary" && ratingsLoading),
    loaded: data.contracts.length,
    total: ranked.length,
    rankedCount: rankedRows.filter((row) => row.rank !== null).length,
    sortBy,
    setSortBy: (value: HockeyContractSort) => {
      setSortBy(value);
      setPage(0);
    },
    ratingsLoading,
    ratingsFailed,
    retryRatings: () => {
      current.retry();
      finished.retry();
    },
    rows: filtered.slice(
      currentPage * PAGE_SIZE,
      (currentPage + 1) * PAGE_SIZE,
    ),
    resultCount: filtered.length,
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setPage(0);
    },
    page: currentPage,
    pageCount,
    setPage,
    expandedId,
    setExpandedId,
    caps,
    years,
    capDrafts,
    changeCap: (year: number, value: string) => {
      setCapDrafts((current) => ({ ...current, [year]: value }));
      setCapSaved(false);
    },
    saveCaps,
    savingCaps: data.saveSalaryCaps.isPending,
    capError,
    capSaved,
  };
}

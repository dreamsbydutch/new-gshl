"use client";
import { useNightlyTalent } from "../main/useNightlyTalent";
import {
  currentRecordedWar,
  historicalSeasonWar,
} from "../../lib/utils/domain/nhl-recorded-war";

import { useMemo, useState } from "react";
import { useNhlPlayerTalent } from "../main/useNhlPlayerTalent";

const PAGE_SIZE = 50;
export function useNhlPlayerWarRankings() {
  const [year, setYear] = useState<number | null>(null);
  const snapshot = useNightlyTalent();
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState("all");
  const [page, setPage] = useState(0);
  const data = useNhlPlayerTalent(year, snapshot.seasonStartYear);
  const nightly =
    data.selected?.seasonStartYear === snapshot.seasonStartYear
      ? snapshot
      : null;
  const rankings = useMemo(() => {
    const people = new Map(
      data.population?.players?.map((player) => [player.playerId, player]),
    );
    const observations = nightly
      ? currentRecordedWar(nightly)
      : (data.population?.observations ?? []).map((row) => ({
          ...row,
          // Older deployments return only the uncalibrated source input.
          winsAboveReplacement:
            row.winsAboveReplacement === undefined
              ? historicalSeasonWar(
                  row.seasonStartYear,
                  row.position,
                  row.minutes,
                  row.goalsAboveReplacement,
                )
              : row.winsAboveReplacement,
          name: people.get(row.playerId)?.name ?? "Unknown player",
          teams: people.get(row.playerId)?.teams ?? [],
        }));
    const ranked = observations
      .map((row) => ({
        ...row,
        war60:
          row.winsAboveReplacement !== null && row.minutes > 0
            ? (row.winsAboveReplacement * 60) / row.minutes
            : null,
        war82:
          row.winsAboveReplacement !== null &&
          row.teamGames !== null &&
          row.teamGames > 0
            ? (row.winsAboveReplacement * 82) / row.teamGames
            : null,
      }))
      .sort(
        (a, b) =>
          (b.winsAboveReplacement ?? -Infinity) -
            (a.winsAboveReplacement ?? -Infinity) ||
          a.name.localeCompare(b.name),
      );
    let rank = 0;
    let previous: number | null = null;
    return ranked.map((row, index) => {
      if (
        row.winsAboveReplacement !== null &&
        row.winsAboveReplacement !== previous
      )
        rank = index + 1;
      previous = row.winsAboveReplacement;
      return {
        ...row,
        rank: row.winsAboveReplacement === null ? null : rank,
      };
    });
  }, [nightly, data.population]);
  const rows = useMemo(
    () =>
      rankings.filter(
        (row) =>
          (position === "all" || row.position === position) &&
          `${row.name} ${row.teams.join(" ")}`
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      ),
    [rankings, position, search],
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  return {
    ...data,
    through: nightly?.through,
    search,
    position,
    page: currentPage,
    pageCount,
    total: rows.length,
    rows: rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE),
    setPage,
    changeYear: (value: number) => {
      setYear(value);
      setPage(0);
    },
    changeSearch: (value: string) => {
      setSearch(value);
      setPage(0);
    },
    changePosition: (value: string) => {
      setPosition(value);
      setPage(0);
    },
    isLoading:
      data.seasons === undefined ||
      (!nightly &&
        data.selected !== undefined &&
        data.population === undefined),
  };
}

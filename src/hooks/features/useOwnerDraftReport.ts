"use client";
import { useState } from "react";
import { useOwnerDraftHistory } from "../main/useOwnerDraftHistory";

export function useOwnerDraftReport(
  ownerId: string | null | undefined,
  defaultSeasonId: string,
) {
  const [seasonId, selectSeason] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const query = useOwnerDraftHistory(ownerId, seasonId ?? defaultSeasonId);
  const [previous, setPrevious] = useState<{
    ownerId: typeof ownerId;
    data: NonNullable<typeof query.data>;
  } | null>(null);
  const data =
    query.data ??
    (query.isLoading && previous?.ownerId === ownerId
      ? previous?.data
      : undefined);
  const picks = data?.picks ?? [];
  const selections = picks.filter((pick) => pick.playerId && !pick.signing);
  const graded = selections.filter((pick) => pick.surplus !== null);
  const hits = graded.filter((pick) => pick.surplus! > 0);
  const positions = ["F", "D", "G"].map((position) => ({
    position,
    count: selections.filter((pick) => pick.position === position).length,
  }));
  const retained = selections.filter((pick) => pick.days !== null);
  const ranked = [...graded].sort((a, b) => b.surplus! - a.surplus!);
  return {
    ...query,
    data,
    pendingSeasonId: query.isLoading ? seasonId : null,
    selectSeason: (id: string) => {
      if (query.data) setPrevious({ ownerId, data: query.data });
      selectSeason(id);
      setFilter("all");
    },
    filter,
    setFilter,
    selections,
    signings: picks.filter((pick) => pick.signing && pick.playerId),
    graded,
    hits,
    misses: graded.filter((pick) => pick.surplus! < 0),
    fullSeasonPicks: selections.filter(
      (pick) => pick.outcome.label === "Full season",
    ),
    averageSurplus: graded.length
      ? graded.reduce((sum, pick) => sum + pick.surplus!, 0) / graded.length
      : null,
    positions,
    season: data?.seasons.find((season) => season.id === data.selectedSeasonId),
    mostUsed: [...retained]
      .filter((pick) => pick.days! > 0)
      .sort((a, b) => b.days! - a.days!)[0],
    firstDrop: selections
      .filter((pick) => pick.outcome.label === "Dropped" && pick.outcome.date)
      .sort((a, b) => a.outcome.date!.localeCompare(b.outcome.date!))[0],
    averageDays: retained.length
      ? retained.reduce((sum, pick) => sum + pick.days!, 0) / retained.length
      : null,
    best: ranked.find((pick) => pick.surplus! > 0),
    worst: [...ranked].reverse().find((pick) => pick.surplus! < 0),
    visiblePicks: selections.filter(
      (pick) =>
        filter === "all" ||
        (filter === "hits" ? (pick.surplus ?? 0) > 0 : (pick.surplus ?? 0) < 0),
    ),
  };
}

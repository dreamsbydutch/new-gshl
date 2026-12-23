"use client";
import { useState } from "react";
import type { GSHLTeam } from "@gshl-types";
import {
  draftStandings,
  matchesDraftPick,
} from "@gshl-utils/features/draft-comparison";
import { useOwnerDraftHistory } from "../main/useOwnerDraftHistory";

export function useOwnerDraftReport(
  ownerId: string | null | undefined,
  defaultSeasonId: string,
  teams: GSHLTeam[],
) {
  const [search, setSearch] = useState("");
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
  const leaderboard = draftStandings(data?.seasons ?? [], teams);
  const positions = [...new Set(selections.map((pick) => pick.position))].map(
    (position) => ({
      position,
      count: selections.filter((pick) => pick.position === position).length,
    }),
  );
  const retained = selections.filter((pick) => pick.days !== null);
  const ranked = [...graded].sort((a, b) => b.surplus! - a.surplus!);
  return {
    ...query,
    leaderboard,
    owner: leaderboard.find((entry) => entry.id === ownerId),
    search,
    setSearch,
    data,
    pendingSeasonId: query.isLoading ? seasonId : null,
    selectSeason: (id: string) => {
      if (query.data) setPrevious({ ownerId, data: query.data });
      selectSeason(id);
      setFilter("all");
      setSearch("");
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
    averageDays: retained.length
      ? retained.reduce((sum, pick) => sum + pick.days!, 0) / retained.length
      : null,
    best: ranked.find((pick) => pick.surplus! > 0),
    worst: [...ranked].reverse().find((pick) => pick.surplus! < 0),
    visiblePicks: selections.filter(
      (pick) =>
        matchesDraftPick(pick, search) &&
        (filter === "all" ||
          (filter === "hits"
            ? (pick.surplus ?? 0) > 0
            : (pick.surplus ?? 0) < 0)),
    ),
  };
}

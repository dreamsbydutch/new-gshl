"use client";
import { useState } from "react";
import type { GSHLTeam } from "@gshl-types";
import {
  careerDraftProfile,
  draftNeighbors,
  draftStandings,
  matchesDraftPick,
} from "@gshl-utils/features/draft-comparison";
import { useDraftPicksByTeams } from "../main/useDraftPick";
import { usePlayersByIds } from "../main/usePlayer";
import { useOwnerDraftHistory } from "../main/useOwnerDraftHistory";

export function useOwnerDraftReport(
  ownerId: string | null | undefined,
  defaultSeasonId: string,
  teams: GSHLTeam[],
  includeCareer: boolean,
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
  const history = useDraftPicksByTeams(
    teams
      .filter((team) => ownerId && team.ownerId === ownerId)
      .map((team) => team.id),
    includeCareer,
  );
  const players = usePlayersByIds(
    history.data.flatMap((pick) =>
      !pick.isSigning && pick.playerId ? [pick.playerId] : [],
    ),
    includeCareer && !history.isLoading,
  );
  const career =
    !includeCareer || history.isLoading || players.isLoading
      ? null
      : careerDraftProfile(history.data, players.data);
  const neighbors = draftNeighbors(
    data?.seasons ?? [],
    data?.selectedSeasonId ?? "",
  );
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
    career,
    ...neighbors,
    averageSurplus: graded.length
      ? graded.reduce((sum, pick) => sum + pick.surplus!, 0) / graded.length
      : null,
    season: data?.seasons.find((season) => season.id === data.selectedSeasonId),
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

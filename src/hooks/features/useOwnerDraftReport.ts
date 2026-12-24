"use client";
import { useState } from "react";
import type { GSHLTeam, Season, TeamDraftView } from "@gshl-types";
import {
  careerDraftProfile,
  draftedSeasons,
  draftReviewOptions,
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
  view: TeamDraftView,
  seasons: Season[],
  currentSeasonId?: string,
) {
  const [search, setSearch] = useState("");
  const [seasonId, selectSeason] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const includeCareer = view === "draft";
  const bySeason = view === "draftSeasons";
  const history = useDraftPicksByTeams(
    teams
      .filter((team) => ownerId && team.ownerId === ownerId)
      .map((team) => team.id),
    includeCareer || bySeason,
  );
  const drafts = bySeason ? draftedSeasons(seasons, history.data) : [];
  const { reviewId, pastDrafts } = draftReviewOptions(
    drafts,
    currentSeasonId,
    seasonId,
  );
  const requestedId = bySeason ? reviewId : (seasonId ?? defaultSeasonId);
  const waiting = bySeason && history.isLoading;
  const query = useOwnerDraftHistory(
    waiting || !requestedId ? null : ownerId,
    requestedId ?? null,
  );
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
  const results = pastDrafts.flatMap(({ id, pickCount }) => {
    const entry = data?.seasons.find((season) => season.id === id);
    return entry ? [{ ...entry, pickCount }] : [];
  });
  const neighbors = draftNeighbors(drafts, data?.selectedSeasonId ?? "");
  return {
    ...query,
    isLoading: waiting || query.isLoading,
    results,
    reviewSeasons: drafts,
    maxPicks: Math.max(1, ...results.map((entry) => entry.pickCount)),
    leaderboard,
    owner: leaderboard.find((entry) => entry.id === ownerId),
    search,
    setSearch,
    data,
    pendingSeasonId: query.isLoading ? requestedId : null,
    selectSeason: (id: string) => {
      if (query.data) setPrevious({ ownerId, data: query.data });
      selectSeason(id);
      setFilter("all");
      setSearch("");
    },
    filter,
    setFilter,
    selections,
    graded,
    hits,
    positions: [...new Set(selections.map((pick) => pick.position))].map(
      (position) => ({
        position,
        count: selections.filter((pick) => pick.position === position).length,
      }),
    ),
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

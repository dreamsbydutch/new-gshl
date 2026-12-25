"use client";
import { useState } from "react";
import type { GSHLTeam, Season, TeamDraftView } from "@gshl-types";
import {
  careerDraftProfile,
  draftedSeasons,
  draftHistoryByYear,
  draftReviewOptions,
  draftNeighbors,
  draftSeasonStats,
  leagueDraftStandings,
  calderScale,
  calderBarWidth,
} from "@gshl-utils/features/draft-comparison";
import { useDraftPicksByTeams } from "../main/useDraftPick";
import { usePlayersByIds } from "../main/usePlayer";
import {
  useLeagueDraftRatings,
  useOwnerDraftHistory,
} from "../main/useOwnerDraftHistory";
import { leagueDay } from "@gshl-utils/core/league-day";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { usePlayerTotalsByPlayers } from "../main/usePlayerStats";

export function useOwnerDraftReport(
  ownerId: string | null | undefined,
  defaultSeasonId: string,
  teams: GSHLTeam[],
  view: TeamDraftView,
  seasons: Season[],
  currentSeasonId: string | undefined,
) {
  const [seasonId, selectSeason] = useState<string | null>(null);
  const includeCareer = view === "draft";
  const bySeason = view === "draftSeasons";
  const ownerTeamIds = teams
    .filter((team) => ownerId && team.ownerId === ownerId)
    .map((team) => team.id);
  const history = useDraftPicksByTeams(ownerTeamIds, includeCareer || bySeason);
  const drafts = bySeason ? draftedSeasons(seasons, history.data) : [];
  const { reviewId, pastDrafts } = draftReviewOptions(
    drafts,
    currentSeasonId,
    seasonId,
  );
  const requestedId = bySeason ? reviewId : (seasonId ?? defaultSeasonId);
  const waiting = bySeason && history.isLoading;
  const query = useOwnerDraftHistory(
    view === "draftOwners" || waiting || !requestedId ? null : ownerId,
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
  const selectedSeason = seasons.find(
    (entry) => entry.id === data?.selectedSeasonId,
  );
  const categories = bySeason ? (selectedSeason?.categories ?? []) : [];
  const totals = usePlayerTotalsByPlayers(
    selections.flatMap((pick) => (pick.playerId ? [pick.playerId] : [])),
    categories.length > 0,
  );
  const stats = draftSeasonStats(
    data?.selectedSeasonId ?? null,
    categories,
    totals.data,
  );
  const draftHistory = draftHistoryByYear(data?.seasons ?? [], seasons);
  const players = usePlayersByIds(
    history.data.flatMap((pick) =>
      !pick.isSigning && pick.playerId ? [pick.playerId] : [],
    ),
    includeCareer && !history.isLoading,
  );
  const career =
    !includeCareer || history.isLoading || players.isLoading
      ? null
      : careerDraftProfile(history.data, players.data, draftHistory);
  const results = pastDrafts.flatMap(({ id, pickCount }) => {
    const entry = draftHistory.find((season) => season.id === id);
    return entry ? [{ ...entry, pickCount }] : [];
  });
  const neighbors = draftNeighbors(drafts, data?.selectedSeasonId ?? "");
  const today = leagueDay();
  const leagueRatings = useLeagueDraftRatings(
    !bySeason || results.length
      ? seasons
          .filter((entry) => {
            const date = normalizeDateOnlyValue(
              bySeason ? entry.startDate : entry.endDate,
            );
            return (
              !entry.nhlOnly &&
              date &&
              (bySeason ? date <= today : date < today)
            );
          })
          .map((entry) => entry.id)
      : [],
  );
  const scale = bySeason ? calderScale(leagueRatings ?? []) : null;
  const leaderboard = bySeason
    ? []
    : leagueDraftStandings(leagueRatings ?? [], teams);
  return {
    ...query,
    isLoading: waiting || query.isLoading || (!bySeason && !leagueRatings),
    rankedOwners: leaderboard.filter((row) => row.qualified).length,
    scale,
    results: results.map((entry) => ({
      ...entry,
      barWidth: calderBarWidth(entry.calderRating, scale),
    })),
    reviewSeasons: drafts,
    maxPicks: Math.max(1, ...results.map((entry) => entry.pickCount)),
    leaderboard,
    owner: leaderboard.find((entry) => entry.id === ownerId),
    data,
    pendingSeasonId: query.isLoading ? requestedId : null,
    selectSeason: (id: string) => {
      if (query.data) setPrevious({ ownerId, data: query.data });
      selectSeason(id);
    },
    selections,
    stats,
    statsLoading: totals.isLoading,
    career,
    ...neighbors,
    season: draftHistory.find((season) => season.id === data?.selectedSeasonId),
  };
}

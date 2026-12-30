"use client";
import { useMemo, useState } from "react";
import type {
  GSHLTeam,
  OwnerDraftReport,
  Season,
  TeamDraftView,
} from "@gshl-types";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { leagueDay } from "@gshl-utils/core/league-day";
import { isFantasySeason } from "@gshl-utils/domain/season-scope";
import {
  calderBarWidth,
  calderScale,
  careerDraftProfile,
  draftedSeasons,
  draftHistoryByYear,
  draftNeighbors,
  draftReviewOptions,
  draftSeasonStats,
  leagueDraftStandings,
} from "@gshl-utils/features/draft-comparison";
import {
  publishedPickRatings,
  scoreDraftPicks,
} from "@gshl-utils/domain/draft-merit";
import { useDraftPicks, useDraftPicksByTeams } from "../main/useDraftPick";
import {
  useDraftSeasonStats,
  useLeagueDraftRatings,
  useOwnerDraftHistory,
} from "../main/useOwnerDraftHistory";
import { usePlayersByIds } from "../main/usePlayer";

export function useOwnerDraftReport(
  ownerId: string | null | undefined,
  defaultSeasonId: string,
  teams: GSHLTeam[],
  view: TeamDraftView,
  seasons: Season[],
  currentSeasonId: string | undefined,
): OwnerDraftReport {
  const [seasonId, selectSeason] = useState<string | null>(null);
  const includeCareer = view === "draft";
  const bySeason = view === "draftSeasons";

  const ownerTeamIds = useMemo(
    () =>
      ownerId
        ? teams
            .filter((team) => team.ownerId === ownerId)
            .map((team) => team.id)
        : [],
    [ownerId, teams],
  );
  const history = useDraftPicksByTeams(ownerTeamIds, includeCareer || bySeason);

  const drafts = useMemo(
    () => (bySeason ? draftedSeasons(seasons, history.data) : []),
    [bySeason, seasons, history.data],
  );
  const { reviewId, pastDrafts } = useMemo(
    () => draftReviewOptions(drafts, currentSeasonId, seasonId),
    [drafts, currentSeasonId, seasonId],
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
    (query.isLoading && previous && previous.ownerId === ownerId
      ? previous.data
      : undefined);

  const selectedId = bySeason ? (data?.selectedSeasonId ?? null) : null;
  const published = data?.seasons.find(
    (s) => s.id === selectedId,
  )?.calderRating;
  const {
    totals,
    splits,
    isLoading: statsLoading,
  } = useDraftSeasonStats(selectedId, published != null);
  const draft = useDraftPicks({
    seasonId: selectedId ?? undefined,
    enabled: !!selectedId && published != null,
  });
  const selections = useMemo(() => {
    if (!selectedId || !data) return [];
    const count = teams.filter((t) => t.seasonId === selectedId).length;
    const picks = data.picks.filter((p) => p.playerId && !p.signing);
    if (!totals || !splits || draft.isLoading || published == null || count < 2)
      return picks;
    // The public queries project display grades. Calder uses signed impact.
    const scores = scoreDraftPicks(
      draft.data.map((p) => ({ ...p })),
      totals.map((t) => ({
        playerId: t.playerId,
        seasonType: t.seasonType,
        Rating: t.categoryImpact,
      })),
      splits.map((t) => ({
        playerId: t.playerId,
        gshlTeamId: t.gshlTeamId,
        seasonType: t.seasonType,
        Rating: t.categoryImpact,
      })),
      new Map(),
      count,
    );
    const ratings = publishedPickRatings(scores, ownerTeamIds, published);
    return picks.map((p) => ({ ...p, pickRating: ratings?.get(p.id) ?? null }));
  }, [
    selectedId,
    data,
    teams,
    totals,
    splits,
    draft.data,
    draft.isLoading,
    published,
    ownerTeamIds,
  ]);
  const selectedSeason = useMemo(
    () => seasons.find((entry) => entry.id === data?.selectedSeasonId),
    [seasons, data?.selectedSeasonId],
  );
  const categories = useMemo(
    () => (bySeason ? (selectedSeason?.categories ?? []) : []),
    [bySeason, selectedSeason?.categories],
  );
  const stats = useMemo(
    () => draftSeasonStats(selectedId, categories, totals ?? []),
    [selectedId, categories, totals],
  );
  const draftHistory = useMemo(
    () => draftHistoryByYear(data?.seasons ?? [], seasons),
    [data?.seasons, seasons],
  );
  const careerPlayerIds = useMemo(
    () =>
      includeCareer && !history.isLoading
        ? history.data.flatMap((pick) =>
            !pick.isSigning && pick.playerId ? [pick.playerId] : [],
          )
        : [],
    [includeCareer, history.isLoading, history.data],
  );
  const players = usePlayersByIds(
    careerPlayerIds,
    includeCareer && !history.isLoading,
  );
  const career = useMemo(
    () =>
      !includeCareer || history.isLoading || players.isLoading
        ? null
        : careerDraftProfile(history.data, players.data, draftHistory),
    [
      includeCareer,
      history.isLoading,
      players.isLoading,
      history.data,
      players.data,
      draftHistory,
    ],
  );
  const pastResults = useMemo(() => {
    const byId = new Map(draftHistory.map((entry) => [entry.id, entry]));
    return pastDrafts.flatMap(({ id, pickCount }) => {
      const entry = byId.get(id);
      return entry ? [{ ...entry, pickCount }] : [];
    });
  }, [draftHistory, pastDrafts]);

  const today = leagueDay();
  const ratingSeasonIds = useMemo(() => {
    if (bySeason && !pastResults.length) return [];
    return seasons
      .filter((entry) => {
        if (!isFantasySeason(entry)) return false;
        const date = normalizeDateOnlyValue(
          bySeason ? entry.startDate : entry.endDate,
        );
        return Boolean(date && (bySeason ? date <= today : date < today));
      })
      .map((entry) => entry.id);
  }, [bySeason, pastResults.length, seasons, today]);

  const { data: leagueRatings, isLoading: ratingsLoading } =
    useLeagueDraftRatings(ratingSeasonIds);
  const scale = useMemo(
    () => (bySeason ? calderScale(leagueRatings) : null),
    [bySeason, leagueRatings],
  );
  const leaderboard = useMemo(
    () => (bySeason ? [] : leagueDraftStandings(leagueRatings, teams)),
    [bySeason, leagueRatings, teams],
  );
  const results = useMemo(
    () =>
      pastResults.map((entry) => ({
        ...entry,
        barWidth: calderBarWidth(entry.calderRating, scale),
      })),
    [pastResults, scale],
  );
  const neighbors = useMemo(
    () => draftNeighbors(drafts, data?.selectedSeasonId ?? ""),
    [drafts, data?.selectedSeasonId],
  );

  return {
    data,
    isLoading: waiting || query.isLoading || (!bySeason && ratingsLoading),
    rankedOwners: leaderboard.filter((row) => row.qualified).length,
    scale,
    results,
    reviewSeasons: drafts,
    maxPicks: Math.max(1, ...results.map((entry) => entry.pickCount)),
    leaderboard,
    owner: leaderboard.find((entry) => entry.id === ownerId),
    pendingSeasonId: query.isLoading ? (requestedId ?? null) : null,
    selectSeason: (id: string) => {
      if (query.data) setPrevious({ ownerId, data: query.data });
      selectSeason(id);
    },
    selections,
    stats,
    statsLoading: statsLoading || draft.isLoading,
    career,
    ...neighbors,
    season: draftHistory.find((entry) => entry.id === data?.selectedSeasonId),
  };
}

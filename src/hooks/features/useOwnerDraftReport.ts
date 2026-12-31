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
  draftHistoryByYear,
  draftNeighbors,
  draftReviewOptions,
  draftSeasonStats,
  leagueDraftStandings,
} from "@gshl-utils/features/draft-comparison";

import {
  useDraftReport,
  useOwnerDraftHistory,
} from "../main/useOwnerDraftHistory";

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

  const today = leagueDay();
  const ratingSeasonIds = useMemo(() => {
    return seasons
      .filter((entry) => {
        if (!isFantasySeason(entry)) return false;
        const date = normalizeDateOnlyValue(
          bySeason ? entry.startDate : entry.endDate,
        );
        return Boolean(date && (bySeason ? date <= today : date < today));
      })
      .map((entry) => entry.id);
  }, [bySeason, seasons, today]);
  const summary = useDraftReport(
    ratingSeasonIds,
    view === "draftOwners" ? null : ownerId,
    includeCareer,
  );
  const drafts = useMemo(
    () =>
      bySeason && summary
        ? seasons
            .flatMap((season) => {
              const pickCount = summary.counts[season.id];
              return pickCount ? [{ ...season, pickCount }] : [];
            })
            .sort((a, b) => b.year - a.year)
        : [],
    [summary, seasons, bySeason],
  );
  const { reviewId, pastDrafts } = useMemo(
    () => draftReviewOptions(drafts, currentSeasonId, seasonId),
    [drafts, currentSeasonId, seasonId],
  );
  const requestedId = bySeason ? reviewId : (seasonId ?? defaultSeasonId);
  const waiting = summary === undefined;
  const query = useOwnerDraftHistory(
    !bySeason || waiting || !requestedId ? null : ownerId,
    requestedId ?? null,
    bySeason,
  );
  const [previous, setPrevious] = useState<{
    ownerId: typeof ownerId;
    data: NonNullable<typeof query.data>;
  } | null>(null);
  const detail =
    query.data ??
    (query.isLoading && previous && previous.ownerId === ownerId
      ? previous.data
      : undefined);

  const data = useMemo(
    () =>
      summary
        ? {
            ...(detail ?? {
              picks: [],
              selectedSeasonId: null,
              signingSummary: null,
            }),
            seasons: summary.seasons,
          }
        : undefined,
    [summary, detail],
  );
  const selectedId = bySeason ? (data?.selectedSeasonId ?? null) : null;
  const selections = useMemo(
    () =>
      selectedId
        ? (data?.picks ?? []).filter((pick) => pick.playerId && !pick.signing)
        : [],
    [selectedId, data?.picks],
  );
  const selectedSeason = useMemo(
    () => seasons.find((entry) => entry.id === data?.selectedSeasonId),
    [seasons, data?.selectedSeasonId],
  );
  const categories = useMemo(
    () => (bySeason ? (selectedSeason?.categories ?? []) : []),
    [bySeason, selectedSeason?.categories],
  );
  const stats = useMemo(
    () => draftSeasonStats(selectedId, categories, data?.totals ?? []),
    [selectedId, categories, data?.totals],
  );
  const draftHistory = useMemo(
    () => draftHistoryByYear(data?.seasons ?? [], seasons),
    [data?.seasons, seasons],
  );
  const career = useMemo(
    () =>
      includeCareer && summary
        ? careerDraftProfile(summary.picks, summary.players, draftHistory)
        : null,
    [includeCareer, summary, draftHistory],
  );
  const pastResults = useMemo(() => {
    const byId = new Map(draftHistory.map((entry) => [entry.id, entry]));
    return pastDrafts.flatMap(({ id, pickCount }) => {
      const entry = byId.get(id);
      return entry ? [{ ...entry, pickCount }] : [];
    });
  }, [draftHistory, pastDrafts]);

  const leagueRatings = summary?.ratings;
  const scale = useMemo(
    () => (bySeason ? calderScale(leagueRatings ?? []) : null),
    [bySeason, leagueRatings],
  );
  const leaderboard = useMemo(
    () => (bySeason ? [] : leagueDraftStandings(leagueRatings ?? [], teams)),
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
    isLoading: waiting || query.isLoading,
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
    career,
    ...neighbors,
    season: draftHistory.find((entry) => entry.id === data?.selectedSeasonId),
  };
}

"use client";

import { formatWeekLabel } from "@gshl-utils/domain/week-label";
import { useMemo, useState, useEffect } from "react";

import {
  useAuthSession,
  useContracts,
  useFranchises,
  usePlayers,
  useSeasonState,
  useTeams,
  useTeamScheduleSummary,
  useTradeBlockMarket,
  useWeeks,
} from "@gshl-hooks/main";
import type { Week } from "@gshl-types";
import type {
  OwnerCommandCenterData,
  OwnerCommandCenterMatchup,
} from "@gshl-lib/types/owner-command-center";
import {
  buildOwnerCommandCenterView,
  getOwnerMatchupPhase,
} from "@gshl-utils/features/owner-command-center";
import { getSeasonYear as seasonYear } from "@gshl-utils/domain/contracts";
import { useDraftPicksByTeams } from "../main/useDraftPick";
import { useUfaOverview } from "./useUfaData";

function projectMatchup(options: {
  matchup: ReturnType<
    typeof useTeamScheduleSummary
  >["data"]["matchups"][number]["matchup"];
  teamsById: Map<
    string,
    ReturnType<typeof useTeamScheduleSummary>["data"]["teams"][number]
  >;
  weeks: Week[];
  weeksById: Map<string, Week>;
  fallbackWeek: ReturnType<
    typeof useTeamScheduleSummary
  >["data"]["matchups"][number]["week"];
  teamId: string;
}): OwnerCommandCenterMatchup {
  const { matchup, teamsById, weeks, weeksById, fallbackWeek, teamId } =
    options;
  const week = weeksById.get(matchup.weekId);
  const displayWeek = week ?? fallbackWeek;
  const opponentTeamId =
    matchup.homeTeamId === teamId ? matchup.awayTeamId : matchup.homeTeamId;
  const opponent = teamsById.get(opponentTeamId);

  return {
    id: matchup.id,
    weekId: matchup.weekId,
    weekNum: week?.weekNum ?? fallbackWeek?.weekNum ?? null,
    weekLabel: displayWeek
      ? formatWeekLabel(displayWeek, weeks, "Week ", matchup.gameType)
      : null,
    weekStartDate: week?.startDate ?? null,
    weekEndDate: week?.endDate ?? fallbackWeek?.endDate ?? null,
    gameType: matchup.gameType,
    homeTeamId: matchup.homeTeamId,
    awayTeamId: matchup.awayTeamId,
    homeScore: matchup.homeScore ?? null,
    awayScore: matchup.awayScore ?? null,
    homeWin: matchup.homeWin ?? null,
    awayWin: matchup.awayWin ?? null,
    tie: matchup.tie ?? null,
    opponent: opponent
      ? {
          id: opponent.id,
          name: opponent.name,
          abbr: null,
          logoUrl: opponent.logoUrl,
        }
      : null,
  };
}

export function useOwnerCommandCenter(mode: "full" | "home" = "full") {
  const [today, setToday] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
  useEffect(() => {
    const refresh = () =>
      setToday(
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Toronto",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date()),
      );
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const { session, status } = useAuthSession();
  const ownerId = session?.user.ownerId ? String(session.user.ownerId) : null;
  const isLinkedOwner = Boolean(
    status === "authenticated" &&
      session?.user.status === "active" &&
      ownerId &&
      (session.user.role === "owner" || session.user.role === "commissioner"),
  );
  const seasonState = useSeasonState({ autoSelect: false });
  const operationalSeason =
    seasonState.currentSeason ?? seasonState.defaultSeason ?? null;
  const franchisesQuery = useFranchises({
    ownerId,
    enabled: isLinkedOwner && Boolean(ownerId),
  });
  const franchises = franchisesQuery.data;
  const franchise = franchises.find((candidate) => candidate.isActive) ?? null;
  const teamsQuery = useTeams({
    franchiseId: franchise?.id,
    enabled: isLinkedOwner && Boolean(franchise?.id),
  });
  const ownerTeams = teamsQuery.data;
  const currentTeam = operationalSeason
    ? (ownerTeams.find(
        (team) => String(team.seasonId) === String(operationalSeason.id),
      ) ?? null)
    : null;
  const playersQuery = usePlayers({
    ownerId,
    isActive: true,
    enabled: isLinkedOwner && Boolean(ownerId),
  });
  const contractsQuery = useContracts({
    filters: ownerId ? { ownerIds: ownerId } : undefined,
    enabled: isLinkedOwner && Boolean(ownerId),
  });
  const draftPicksQuery = useDraftPicksByTeams(
    ownerTeams
      .filter((team) => {
        const season = seasonState.seasons.find(
          (row) => row.id === team.seasonId,
        );
        return (
          season &&
          operationalSeason &&
          seasonYear(season) >= seasonYear(operationalSeason) &&
          seasonYear(season) <= seasonYear(operationalSeason) + 3
        );
      })
      .map((team) => team.id),
    isLinkedOwner && mode === "full",
  );
  const scheduleQuery = useTeamScheduleSummary({
    seasonId: operationalSeason?.id ?? null,
    ownerId,
    enabled: isLinkedOwner,
  });
  const weeksQuery = useWeeks({
    seasonId: operationalSeason?.id,
    enabled: isLinkedOwner && Boolean(operationalSeason?.id),
  });
  const tradeQuery = useTradeBlockMarket(
    Boolean(
      isLinkedOwner &&
        currentTeam?.ownerIsActive &&
        currentTeam.isActive &&
        mode === "full",
    ),
  );
  const ufaQuery = useUfaOverview("home", isLinkedOwner && mode === "full");

  const rawData = useMemo<OwnerCommandCenterData | null>(() => {
    if (!isLinkedOwner || !ownerId || !operationalSeason || !currentTeam) {
      return null;
    }

    const teamIds = new Set(ownerTeams.map((team) => String(team.id)));
    const activeYear = seasonYear(operationalSeason);
    const relevantSeasonIds = new Set(
      seasonState.seasons
        .filter((season) => {
          const year = seasonYear(season);
          return year >= activeYear && year <= activeYear + 3;
        })
        .map((season) => String(season.id)),
    );
    const seasonById = new Map(
      seasonState.seasons.map((season) => [String(season.id), season]),
    );
    const roster = playersQuery.data;
    const draftPicks = draftPicksQuery.data
      .filter(
        (pick) =>
          !pick.playerId &&
          teamIds.has(String(pick.gshlTeamId)) &&
          relevantSeasonIds.has(String(pick.seasonId)),
      )
      .map((pick) => ({
        id: String(pick.id),
        seasonId: String(pick.seasonId),
        seasonName:
          seasonById.get(String(pick.seasonId))?.name ?? "Future draft",
        round: String(pick.round),
        pick: pick.pick == null ? null : String(pick.pick),
        isTraded: Boolean(pick.isTraded),
        originalTeamId: pick.originalTeamId
          ? String(pick.originalTeamId)
          : null,
      }));
    const pendingOffers = (ufaQuery.data?.pendingOffers ?? []).map((offer) => ({
      ...offer,
      deadlineAt: new Date(offer.deadlineAt).toISOString(),
    }));
    const listedPlayers = (tradeQuery.data?.candidates ?? [])
      .filter((candidate) => candidate.listingId !== null)
      .map((candidate) => ({
        listingId: String(candidate.listingId),
        playerId: String(candidate.playerId),
        playerName: candidate.fullName,
        note: candidate.note ?? null,
        updatedAt: new Date(candidate.updatedAt ?? 0).toISOString(),
      }));
    const tradeActivity = (tradeQuery.data?.listings ?? [])
      .filter(
        (listing) =>
          String(listing.ownerId) !== ownerId && Boolean(listing.updatedAt),
      )
      .sort((left, right) =>
        String(right.updatedAt).localeCompare(String(left.updatedAt)),
      )
      .slice(0, 8)
      .map((listing) => ({
        id: `trade-${listing.listingId}`,
        listingId: String(listing.listingId),
        playerName: listing.fullName,
        teamName: listing.team.name,
        occurredAt: String(listing.updatedAt),
      }));
    const orderedSchedule = [...scheduleQuery.data.matchups].sort(
      (left, right) =>
        Number(left.week?.weekNum ?? 0) - Number(right.week?.weekNum ?? 0) ||
        left.matchup.id.localeCompare(right.matchup.id),
    );
    const phase = (row: (typeof orderedSchedule)[number]) => {
      const week = weeksQuery.data.find(
        (candidate) => candidate.id === row.matchup.weekId,
      );
      return getOwnerMatchupPhase(
        week?.startDate,
        week?.endDate ?? row.week?.endDate,
        today,
        row.matchup.homeScore != null && row.matchup.awayScore != null,
      );
    };
    const currentRow = orderedSchedule.find((row) => phase(row) === "current");
    const upcomingRows = orderedSchedule
      .filter((row) => phase(row) === "upcoming")
      .slice(0, 2);
    const recentRows = orderedSchedule
      .filter(
        (row) =>
          phase(row) === "completed" &&
          row.matchup.homeScore != null &&
          row.matchup.awayScore != null,
      )
      .reverse()
      .slice(0, 5);
    const matchupOptions = {
      teamsById: new Map(
        scheduleQuery.data.teams.map((team) => [team.id, team]),
      ),
      weeks: weeksQuery.data,
      weeksById: new Map(weeksQuery.data.map((week) => [week.id, week])),
      teamId: currentTeam.id,
    };

    return {
      ownerId,
      ownerName: session?.user.name ?? "Owner",
      season: operationalSeason,
      seasons: seasonState.seasons,
      team: {
        id: currentTeam.id,
        name: currentTeam.name,
        abbr: currentTeam.abbr,
        logoUrl: currentTeam.logoUrl,
      },
      roster,
      contracts: contractsQuery.data,
      draftPicks,
      pendingOffers,
      ufaWindowOpen: ufaQuery.data?.window.isOpen === true,
      listedPlayers,
      currentMatchup: currentRow
        ? projectMatchup({
            ...matchupOptions,
            matchup: currentRow.matchup,
            fallbackWeek: currentRow.week,
          })
        : null,
      upcomingMatchups: upcomingRows.map((row) =>
        projectMatchup({
          ...matchupOptions,
          matchup: row.matchup,
          fallbackWeek: row.week,
        }),
      ),
      recentMatchups: recentRows.map((row) =>
        projectMatchup({
          ...matchupOptions,
          matchup: row.matchup,
          fallbackWeek: row.week,
        }),
      ),
      tradeActivity,
    };
  }, [
    contractsQuery.data,
    currentTeam,
    draftPicksQuery.data,
    isLinkedOwner,
    operationalSeason,
    ownerId,
    ownerTeams,
    playersQuery.data,
    scheduleQuery.data,
    seasonState.seasons,
    session?.user.name,
    tradeQuery.data?.candidates,
    tradeQuery.data?.listings,
    ufaQuery.data?.pendingOffers,
    ufaQuery.data?.window.isOpen,
    weeksQuery.data,
    today,
  ]);
  const view = useMemo(
    () => (rawData ? buildOwnerCommandCenterView(rawData) : null),
    [rawData],
  );
  const isLoading =
    status === "loading" ||
    (isLinkedOwner &&
      (seasonState.isLoading ||
        franchisesQuery.isLoading ||
        teamsQuery.isLoading ||
        playersQuery.isLoading ||
        contractsQuery.isLoading ||
        draftPicksQuery.isLoading ||
        scheduleQuery.isLoading ||
        weeksQuery.isLoading ||
        tradeQuery.isLoading ||
        ufaQuery.isLoading));

  return {
    data: view,
    isEligible: isLinkedOwner,
    isLoading,
  };
}

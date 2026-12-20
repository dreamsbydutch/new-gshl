"use client";

import { useMemo } from "react";
import {
  useAuthSession,
  useContracts,
  useLeagueActivity,
  useSeasonState,
  useTeamScheduleSummary,
  useTeamSeasonStats,
  useTeams,
  useUfaPublicState,
  useWeeks,
} from "../main";
import { useLeagueToday } from "./useLeagueToday";
import {
  buildHomeOwnerAttention,
  isHomeUfaWindowOpen,
  prioritizeHomeActivity,
} from "@gshl-utils/features/home-dashboard";
import { getOwnerMatchupPhase } from "@gshl-utils/features/owner-command-center";
import {
  buildLockerRoomNavigationHref,
  groupTeamsByStandingsType,
  normalizeUfaPublicState,
  resolveDraftHubSeason,
  SeasonType,
} from "@gshl-utils";

export function useHomeDashboard() {
  const { session, status } = useAuthSession();
  const seasonState = useSeasonState({ autoSelect: false });
  const season = seasonState.currentSeason ?? seasonState.defaultSeason;
  const today = useLeagueToday();

  const ownerId = session?.user.ownerId ? String(session.user.ownerId) : null;
  const isLinkedOwner = Boolean(
    status === "authenticated" &&
      session?.user.status === "active" &&
      ownerId &&
      (session.user.role === "owner" || session.user.role === "commissioner"),
  );

  const teamsQuery = useTeams({
    seasonId: season?.id,
    enabled: Boolean(season?.id),
  });
  const seasonStatsQuery = useTeamSeasonStats({
    seasonId: season?.id,
    seasonType: SeasonType.REGULAR_SEASON,
    enabled: Boolean(season?.id),
  });

  const teams = teamsQuery.data;
  const teamStats = seasonStatsQuery.data;

  const overallStandings = useMemo(
    () =>
      groupTeamsByStandingsType(teams, teamStats, "overall", {
        includeContext: true,
        allTeams: teams,
        allTeamStats: teamStats,
      }),
    [teams, teamStats],
  );
  const conferenceStandings = useMemo(
    () =>
      groupTeamsByStandingsType(teams, teamStats, "conference", {
        includeContext: true,
        allTeams: teams,
        allTeamStats: teamStats,
      }),
    [teams, teamStats],
  );
  const rankedTeams = useMemo(
    () => overallStandings.flatMap((group) => group.teams),
    [overallStandings],
  );

  const ownerTeam = useMemo(
    () =>
      isLinkedOwner && ownerId
        ? (teams.find((team) => String(team.ownerId) === ownerId) ?? null)
        : null,
    [isLinkedOwner, ownerId, teams],
  );
  const ownerTeamId = ownerTeam?.id;

  const isUfaOpen = useMemo(
    () => isHomeUfaWindowOpen(seasonState.seasons, new Date(`${today}T12:00:00Z`)),
    [seasonState.seasons, today],
  );

  const contractsQuery = useContracts({
    filters: ownerId ? { ownerIds: ownerId } : undefined,
    enabled: isLinkedOwner && Boolean(ownerId),
  });
  const scheduleQuery = useTeamScheduleSummary({
    seasonId: season?.id ?? null,
    ownerId,
    enabled: isLinkedOwner,
  });
  const weeksQuery = useWeeks({
    seasonId: season?.id,
    enabled: isLinkedOwner && Boolean(season?.id),
  });
  const ufaStateQuery = useUfaPublicState(isLinkedOwner && isUfaOpen);

  const matchup = useMemo(() => {
    if (!isLinkedOwner || !ownerTeamId) return null;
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
    const activeRow =
      orderedSchedule.find((row) => phase(row) === "current") ??
      orderedSchedule.find((row) => phase(row) === "upcoming") ??
      null;
    if (!activeRow) return null;
    const opponentTeamId =
      activeRow.matchup.homeTeamId === ownerTeamId
        ? activeRow.matchup.awayTeamId
        : activeRow.matchup.homeTeamId;
    const opponent = scheduleQuery.data.teams.find(
      (team) => team.id === opponentTeamId,
    );
    return {
      id: activeRow.matchup.id,
      opponent: opponent ? { id: opponent.id, name: opponent.name } : null,
    };
  }, [
    isLinkedOwner,
    ownerTeamId,
    scheduleQuery.data.matchups,
    scheduleQuery.data.teams,
    today,
    weeksQuery.data,
  ]);

  const pendingOffers = useMemo(() => {
    if (!isLinkedOwner || !isUfaOpen || !ufaStateQuery.data) return [];
    const normalized = normalizeUfaPublicState(ufaStateQuery.data);
    return normalized.offers.flatMap((offer) => {
      if (!offer.isMine || offer.status !== "pending") return [];
      const group = normalized.groups.find(
        (candidate) => candidate._id === offer.groupId,
      );
      return group
        ? [
            {
              seasonId: String(group.seasonId),
              contractLength: offer.contractLength,
              salary: offer.salary,
            },
          ]
        : [];
    });
  }, [isLinkedOwner, isUfaOpen, ufaStateQuery.data]);

  const attention = useMemo(() => {
    if (!isLinkedOwner || !ownerId || !season) return [];
    return buildHomeOwnerAttention({
      ownerId,
      season,
      seasons: seasonState.seasons,
      contracts: contractsQuery.data,
      pendingOffers,
      nowMs: Date.parse(`${today}T12:00:00Z`),
    });
  }, [
    contractsQuery.data,
    isLinkedOwner,
    ownerId,
    pendingOffers,
    season,
    seasonState.seasons,
    today,
  ]);

  const ownerActions = useMemo(
    () =>
      ownerId && season
        ? {
            viewDraftPicks: buildLockerRoomNavigationHref("", {
              view: "draft",
              owner: ownerId,
              season: season.id,
            }),
            viewContracts: buildLockerRoomNavigationHref("", {
              view: "salary",
              owner: ownerId,
              season: season.id,
            }),
          }
        : null,
    [ownerId, season],
  );

  const activity = useLeagueActivity(season?.id, 30, false, {
    end: today,
    days: 1,
  });

  const rankIndex = rankedTeams.findIndex((team) => team.id === ownerTeamId);
  const contenderIds =
    rankIndex >= 0
      ? rankedTeams
          .slice(Math.max(0, rankIndex - 1), rankIndex + 2)
          .map((team) => team.id)
      : [];

  const ownerLoading =
    status === "loading" ||
    (isLinkedOwner &&
      (seasonState.isLoading ||
        teamsQuery.isLoading ||
        scheduleQuery.isLoading ||
        weeksQuery.isLoading));

  return {
    season,
    draftSeason: resolveDraftHubSeason(seasonState.seasons),
    isUfaOpen,
    ownerTeam,
    ownerTeamId,
    ownerActions,
    ownerLoading,
    matchup,
    attention,
    conferenceStandings,
    standingsLoading:
      seasonState.isLoading || teamsQuery.isLoading || seasonStatsQuery.isLoading,
    activityLoading: seasonState.isLoading || activity.isLoading,
    activity: prioritizeHomeActivity(
      activity.data,
      ownerTeamId,
      matchup?.opponent?.id,
      contenderIds,
    ),
    teamHref: (teamId: string | null) => {
      const team = rankedTeams.find((item) => item.id === teamId);
      return team?.ownerId && season
        ? buildLockerRoomNavigationHref("", {
            view: "roster",
            owner: team.ownerId,
            season: season.id,
          })
        : "/activity";
    },
    seasonLoading: seasonState.isLoading,
  };
}

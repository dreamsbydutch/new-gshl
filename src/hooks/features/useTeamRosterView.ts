"use client";

import { useMemo } from "react";
import type {
  Contract,
  NHLTeam,
  TeamRosterProps,
  UseTeamRosterDataOptions,
} from "@gshl-types";
import { useNHLTeams } from "../main";
import {
  getSignedRosterContracts,
  normalizeRosterPlayer,
} from "@gshl-utils/features/team-roster";
import { compareRosterTalent } from "@gshl-utils/features/best-ball-roster";
import { useLeagueToday } from "./useLeagueToday";
import { toIsoDateOnly } from "@gshl-utils/core/date";
import { leagueDay } from "@gshl-utils/core/league-day";
import { useTeamRosterData } from "./useTeamRosterData";

export function useTeamRosterView(
  options: UseTeamRosterDataOptions & { showContractIcons?: boolean } = {},
) {
  const rosterData = useTeamRosterData(options);
  const cards = useRosterCardData(options, toIsoDateOnly);
  return {
    ...rosterData,
    ...cards,
    isLoading: rosterData.isLoading || cards.isLoading,
    ready: rosterData.ready && !cards.isLoading,
  };
}

export function useBestBallRosterView(options: TeamRosterProps) {
  const cards = useRosterCardData(options);
  const {
    players,
    currentTeam: { ownerId },
  } = options;
  // The period picker changes card badges only. Keep the live player talent grade.
  const currentRoster = useMemo(
    () =>
      ownerId
        ? (players ?? [])
            .filter((player) => player.ownerId === ownerId)
            .map(normalizeRosterPlayer)
            .sort(compareRosterTalent)
        : [],
    [players, ownerId],
  );
  return { ...cards, currentRoster, isLoading: cards.isLoading || !players };
}

function useRosterCardData(
  options: UseTeamRosterDataOptions & { showContractIcons?: boolean },
  formatDate: (date: Date) => string = leagueDay,
) {
  const { data: nhlTeams = [], isLoading: nhlTeamsLoading } = useNHLTeams();

  const nhlTeamByAbbr = useMemo(
    () =>
      nhlTeams.reduce((map, team) => {
        if (team.abbr) {
          map.set(team.abbr.trim().toUpperCase(), team);
        }
        return map;
      }, new Map<string, NHLTeam>()),
    [nhlTeams],
  );

  const today = useLeagueToday(formatDate);
  const signedContracts = useMemo(
    () =>
      getSignedRosterContracts(
        options.showContractIcons ? (options.contracts ?? []) : [],
        today,
      ),
    [options.showContractIcons, options.contracts, today],
  );
  const contractedPlayerIds = useMemo(
    () => new Set(signedContracts.keys()),
    [signedContracts],
  );

  const contractByPlayerId = useMemo(
    () =>
      (options.contracts ?? []).reduce((map, contract: Contract) => {
        map.set(contract.playerId, contract);
        return map;
      }, new Map<string, Contract>()),
    [options.contracts],
  );

  return {
    nhlTeamByAbbr,
    signedContracts,
    contractByPlayerId,
    contractedPlayerIds,
    isLoading: nhlTeamsLoading,
  };
}

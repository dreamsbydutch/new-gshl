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
  getContractedRosterPlayerIds,
  normalizeRosterPlayer,
} from "@gshl-utils/features/team-roster";
import { compareRosterTalent } from "@gshl-utils/features/best-ball-roster";
import { useLeagueToday } from "./useLeagueToday";
import { useTeamRosterData } from "./useTeamRosterData";

export function useTeamRosterView(
  options: UseTeamRosterDataOptions & { showContractIcons?: boolean } = {},
) {
  const rosterData = useTeamRosterData(options);
  const cards = useRosterCardData(options);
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

  const today = useLeagueToday();
  const contractedPlayerIds = useMemo(
    () =>
      getContractedRosterPlayerIds(
        options.showContractIcons ? (options.contracts ?? []) : [],
        today,
      ),
    [options.showContractIcons, options.contracts, today],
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
    contractByPlayerId,
    contractedPlayerIds,
    isLoading: nhlTeamsLoading,
  };
}

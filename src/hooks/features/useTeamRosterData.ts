"use client";

import { useMemo } from "react";
import {
  type UseTeamRosterDataOptions,
  type UseTeamRosterDataResult,
} from "@gshl-types";
import { buildCurrentRoster, calculateTotalCapHit } from "@gshl-utils";
import { withNhlOveralls } from "@gshl-utils/features/team-roster";
import { useSeasons } from "../main/useSeason";
import { useSeasonNhlStats } from "../main/usePlayerStats";
import { useInjuryReport } from "../main/useInjuryReport";
import { buildAvailableTeamRoster } from "@gshl-utils/features/available-team-roster";

/**
 * Hook for processing team roster data.
 * Separates IR players, optimizes the available lineup, and retains the full cap hit.
 *
 * @param options - Configuration options
 * @returns Processed roster data with lineup and cap information
 *
 * @example
 * ```tsx
 * const {
 *   currentRoster,
 *   teamLineup,
 *   benchPlayers,
 *   totalCapHit
 * } = useTeamRosterData({
 *   players: allPlayers,
 *   contracts: teamContracts,
 *   currentTeam: team
 * });
 * ```
 */
export function useTeamRosterData(
  options: UseTeamRosterDataOptions = {},
): UseTeamRosterDataResult {
  const { players, contracts, currentTeam } = options;
  const injuryReport = useInjuryReport();

  const seasonId = currentTeam?.seasonId;
  const { data: seasons, isLoading: seasonsLoading } = useSeasons({
    enabled: Boolean(seasonId),
  });
  const season = seasons.find((row) => row.id === seasonId);
  const previous = seasons.find(
    (row) => Number(row.year) === Number(season?.year) - 1,
  );
  const currentStats = useSeasonNhlStats(seasonId);
  const previousStats = useSeasonNhlStats(previous?.id);
  const currentRoster = useMemo(
    () =>
      buildCurrentRoster(
        withNhlOveralls(players, currentStats.data, previousStats.data),
        currentTeam,
      ),
    [players, currentTeam, currentStats.data, previousStats.data],
  );

  const { teamLineup, benchPlayers, irPlayers } = useMemo(
    () => buildAvailableTeamRoster(currentRoster, injuryReport.data),
    [currentRoster, injuryReport.data],
  );

  const totalCapHit = useMemo(
    () => calculateTotalCapHit(contracts),
    [contracts],
  );

  const isLoading =
    players === undefined ||
    contracts === undefined ||
    seasonsLoading ||
    currentStats.isLoading ||
    previousStats.isLoading;
  const injuryUpdatesDelayed =
    Boolean(injuryReport.error) ||
    (injuryReport.data !== null &&
      Date.now() - injuryReport.data.fetchedAt > 60 * 60 * 1000);

  return {
    currentRoster,
    teamLineup,
    benchPlayers,
    irPlayers,
    injuryStatus: injuryReport.loading
      ? "Checking injury designations…"
      : injuryUpdatesDelayed
        ? injuryReport.data
          ? "Injury updates delayed; using the last available report."
          : "Injury updates unavailable; using saved IR assignments."
        : null,
    totalCapHit,
    isLoading,
    ready: !isLoading,
  };
}

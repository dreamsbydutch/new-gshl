import {
  rosterGrades,
  type NhlOverall,
  type RosterGrade,
} from "./roster-grades";
import { contractOutlook } from "./contract-outlook";
import { playerRatingTier } from "./player-rating-tiers";
import type { Contract, GSHLTeam, Player } from "@gshl-types";
import { ContractStatus, RosterPosition } from "../domain/constants";
import { CAP_CEILING } from "./contract-table";
import { isPlayingContract } from "../domain/contracts";
import { normalizeDateOnlyValue, toNullableNumber, toNumber } from "../core";
import type {
  TeamRosterProps,
  PlayerCardProps,
  BenchPlayersProps,
  RosterLineupProps,
  RosterCapSpaceDisplayProps,
} from "@gshl-types";

// Re-export for backward compatibility
export { CAP_CEILING };
export type {
  TeamRosterProps,
  PlayerCardProps,
  BenchPlayersProps,
  RosterLineupProps,
  RosterCapSpaceDisplayProps as CapSpaceDisplayProps,
};

export { RATING_RANGES } from "./player-rating-tiers";

export function getRatingColorClass(rank: number | null) {
  return playerRatingTier(rank)?.class ?? "bg-gray-200 text-gray-700";
}

export function getRosterRatingClass(rank: Player["seasonRk"]) {
  return getRatingColorClass(rank ?? null);
}

export function rosterContractOutlook(
  contract?: Contract,
  seasonYear?: number,
) {
  const expiry = normalizeDateOnlyValue(contract?.expiryDate);
  if (!expiry || !seasonYear) return undefined;
  return contractOutlook(
    Number(expiry.slice(0, 4)) - seasonYear + 1,
    contract?.expiryStatus,
  );
}

export function getSignedRosterContracts(
  contracts: readonly Contract[],
  today: string,
) {
  const signedContracts = new Map<string, Contract>();
  for (const contract of contracts) {
    if (
      !isPlayingContract(contract) ||
      contract.expiryStatus === ContractStatus.TRADE
    )
      continue;
    const signed = normalizeDateOnlyValue(
      contract.signingDate || contract.startDate,
    );
    const end = normalizeDateOnlyValue(contract.expiryDate);
    if (!signed || !end || signed > today || today > end) continue;
    const previous = signedContracts.get(contract.playerId);
    if (!previous || end > (normalizeDateOnlyValue(previous.expiryDate) ?? ""))
      signedContracts.set(contract.playerId, contract);
  }
  return signedContracts;
}

export function getContractedRosterPlayerIds(
  contracts: readonly Contract[],
  today: string,
) {
  return new Set(getSignedRosterContracts(contracts, today).keys());
}

const RFA_SALARY_MULTIPLIER = 1.15;
const SALARY_ROUNDING_INCREMENT = 50_000;

/**
 * Returns displayed roster salary.
 *
 * @param salary - The salary to use.
 * @param contract - The contract to use.
 * @returns The requested displayed roster salary.
 */
export function getDisplayedRosterSalary(
  salary: number,
  contract?: Contract,
): number {
  if (contract?.expiryStatus !== ContractStatus.RFA) {
    return salary;
  }

  return (
    Math.round((salary * RFA_SALARY_MULTIPLIER) / SALARY_ROUNDING_INCREMENT) *
    SALARY_ROUNDING_INCREMENT
  );
}

/**
 * Normalizes mixed-value player fields into the shape expected by roster and
 * lineup presentation logic.
 */
export function normalizeRosterPlayer(player: Player): Player {
  return {
    ...player,
    nhlPos: Array.isArray(player.nhlPos)
      ? player.nhlPos
      : player.nhlPos
        ? [player.nhlPos]
        : [],
    nhlTeam: Array.isArray(player.nhlTeam)
      ? String(player.nhlTeam[0] ?? "")
      : String(player.nhlTeam ?? ""),
    seasonRk: toNullableNumber(player.seasonRk),
    seasonRating: toNullableNumber(player.seasonRating),
    overallRk: toNullableNumber(player.overallRk),
    overallRating: toNullableNumber(player.overallRating),
    salary: toNullableNumber(player.salary),
  };
}

/**
 * Attach published NHL overalls and their league-wide competition ranks.
 */
export function withNhlOveralls(
  players: Player[] | undefined,
  current: readonly NhlOverall[],
  previous: readonly NhlOverall[],
): Player[] | undefined {
  if (!players) return undefined;
  return withRosterGrades(players, rosterGrades(current, previous));
}

export function withRosterGrades(
  players: Player[] | undefined,
  published: readonly RosterGrade[],
) {
  const grades = new Map(published.map((row) => [row.playerId, row]));
  return players?.map((player) => {
    const grade = grades.get(player.id);
    return {
      ...player,
      overallRating: grade?.overallRating ?? null,
      overallRk: grade?.overallRk ?? null,
    };
  });
}

export function buildCurrentRoster(
  players: Player[] | undefined,
  currentTeam: GSHLTeam | undefined,
): Player[] {
  if (!players || !currentTeam?.ownerId) {
    return [];
  }

  return players
    .filter(
      (player) =>
        String(player.ownerId ?? "") === String(currentTeam.ownerId ?? ""),
    )
    .map((player) => normalizeRosterPlayer(player))
    .sort((a, b) => {
      const overallDelta = (b.overallRating ?? 0) - (a.overallRating ?? 0);
      if (overallDelta !== 0) {
        return overallDelta;
      }
      return (b.seasonRating ?? 0) - (a.seasonRating ?? 0);
    });
}

/**
 * Returns bench players from a normalized roster.
 */
export function getBenchPlayers(currentRoster: Player[]): Player[] {
  return currentRoster.filter(
    (player) => player.lineupPos === RosterPosition.BN,
  );
}

/**
 * Calculates the total cap hit for a contract collection.
 */
export function calculateTotalCapHit(
  contracts: Contract[] | undefined,
): number {
  if (!contracts) {
    return 0;
  }

  return contracts.reduce(
    (total, contract) => total + toNumber(contract.capHit, 0),
    0,
  );
}

/**
 * Builds team lineup.
 *
 * @param currentRoster - The current roster to use.
 * @returns The assembled team lineup.
 */
export const buildTeamLineup = (
  currentRoster: Player[] | undefined,
): (Player | null)[][][] => {
  if (!currentRoster) return [];

  const isUtilDefender = !currentRoster
    ?.find((obj) => obj.lineupPos === RosterPosition.Util)
    ?.nhlPos.includes("D");

  if (isUtilDefender) {
    return [
      [
        [
          currentRoster?.find((obj) => obj.lineupPos === RosterPosition.LW) ??
            null,
          currentRoster?.find((obj) => obj.lineupPos === RosterPosition.C) ??
            null,
          currentRoster?.find((obj) => obj.lineupPos === RosterPosition.RW) ??
            null,
        ],
        [
          currentRoster?.filter(
            (obj) => obj.lineupPos === RosterPosition.LW,
          )[1] ?? null,
          currentRoster?.filter(
            (obj) => obj.lineupPos === RosterPosition.C,
          )[1] ?? null,
          currentRoster?.filter(
            (obj) => obj.lineupPos === RosterPosition.RW,
          )[1] ?? null,
        ],
        [
          null,
          null,
          currentRoster?.find((obj) => obj.lineupPos === RosterPosition.Util) ??
            null,
          null,
          null,
        ],
      ],
      [
        [
          null,
          currentRoster?.find((obj) => obj.lineupPos === RosterPosition.D) ??
            null,
          currentRoster?.filter(
            (obj) => obj.lineupPos === RosterPosition.D,
          )[1] ?? null,
          null,
        ],
        [
          null,
          null,
          currentRoster?.filter(
            (obj) => obj.lineupPos === RosterPosition.D,
          )[2] ?? null,
          null,
          null,
        ],
      ],
      [
        [
          null,
          null,
          currentRoster?.find((obj) => obj.lineupPos === RosterPosition.G) ??
            null,
          null,
          null,
        ],
      ],
    ];
  }

  return [
    [
      [
        currentRoster?.find((obj) => obj.lineupPos === RosterPosition.LW) ??
          null,
        currentRoster?.find((obj) => obj.lineupPos === RosterPosition.C) ??
          null,
        currentRoster?.find((obj) => obj.lineupPos === RosterPosition.RW) ??
          null,
      ],
      [
        currentRoster?.filter(
          (obj) => obj.lineupPos === RosterPosition.LW,
        )[1] ?? null,
        currentRoster?.filter((obj) => obj.lineupPos === RosterPosition.C)[1] ??
          null,
        currentRoster?.filter(
          (obj) => obj.lineupPos === RosterPosition.RW,
        )[1] ?? null,
      ],
    ],
    [
      [
        null,
        currentRoster?.find((obj) => obj.lineupPos === RosterPosition.D) ??
          null,
        currentRoster?.filter((obj) => obj.lineupPos === RosterPosition.D)[1] ??
          null,
        null,
      ],
      [
        null,
        currentRoster?.filter((obj) => obj.lineupPos === RosterPosition.D)[2] ??
          null,
        currentRoster?.find((obj) => obj.lineupPos === RosterPosition.Util) ??
          null,
        null,
      ],
    ],
    [
      [
        null,
        null,
        currentRoster?.find((obj) => obj.lineupPos === RosterPosition.G) ??
          null,
        null,
        null,
      ],
    ],
  ];
};

import { playerRatingTier } from "./player-rating-tiers";
import type { Contract, GSHLTeam, Player, PlayerDirectoryEntry } from "@gshl-types";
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

export function getContractedRosterPlayerIds(
  contracts: readonly Contract[],
  today: string,
) {
  const ids = new Set<string>();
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
    if (signed && end && signed <= today && today <= end)
      ids.add(contract.playerId);
  }
  return ids;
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
  contract?: { expiryStatus?: string | null },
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
export function normalizeRosterPlayer<T extends PlayerDirectoryEntry>(
  player: T,
): T {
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
    currentRk: toNullableNumber(player.currentRk),
    currentRating: toNullableNumber(player.currentRating),
    overallRk: toNullableNumber(player.overallRk),
    overallRating: toNullableNumber(player.overallRating),
    salary: toNullableNumber(player.salary),
  };
}

export function buildCurrentRoster<T extends PlayerDirectoryEntry>(
  players: T[] | undefined,
  currentTeam: GSHLTeam | undefined,
): T[] {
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
      const overallDelta = (b.currentRating ?? 0) - (a.currentRating ?? 0);
      if (overallDelta !== 0) {
        return overallDelta;
      }
      return (b.seasonRating ?? 0) - (a.seasonRating ?? 0);
    });
}

/**
 * Returns bench players from a normalized roster.
 */
export function getBenchPlayers<T extends PlayerDirectoryEntry>(
  currentRoster: T[],
): T[] {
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
export const buildTeamLineup = <T extends PlayerDirectoryEntry>(
  currentRoster: T[] | undefined,
): (T | null)[][][] => {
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

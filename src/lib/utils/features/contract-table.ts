/**
 * Contract Table Utility Functions
 *
 * Contains constants and helper functions for the ContractTable component.
 * Type definitions are sourced from @gshl-types
 */

import type {
  CapSpaceEntry,
  Contract,
  ContractTableProps,
  Season,
} from "@gshl-types";
import { doesContractAffectSeason } from "../domain/contracts";
import { resolveContractDefaultSeason } from "../domain/season";
import { coerceDate, toNumber } from "../core";

type DateCandidate = Date | string | number | null | undefined;

export const CAP_CEILING = 25000000;
export const CAP_SEASON_END_MONTH = 3; // April (0-indexed)
export const CAP_SEASON_END_DAY = 19;

// Re-export types for backward compatibility
export type {
  ContractTableProps,
  PlayerContractRowProps,
  TableHeaderProps,
  CapSpaceRowProps,
} from "@gshl-types";

/**
 * Groups a franchise's contracts into one chronologically ordered row per
 * player while preserving the input order of the player groups.
 */
export function groupContractsByPlayer(contracts: Contract[]): Contract[][] {
  const groups = new Map<string, Contract[]>();

  contracts.forEach((contract) => {
    const playerId = String(contract.playerId);
    const group = groups.get(playerId);

    if (group) {
      group.push(contract);
    } else {
      groups.set(playerId, [contract]);
    }
  });

  return [...groups.values()].map((group) =>
    [...group].sort((left, right) => {
      const startDateDelta = String(left.startDate).localeCompare(
        String(right.startDate),
      );
      if (startDateDelta !== 0) return startDateDelta;

      const signingDateDelta = String(left.signingDate).localeCompare(
        String(right.signingDate),
      );
      if (signingDateDelta !== 0) return signingDateDelta;

      return String(left.id).localeCompare(String(right.id));
    }),
  );
}

/**
 * Resolves the operational season that should lead a salary-cap table.
 * Historical browsing context remains a fallback, but a current or upcoming
 * contract season takes precedence so completed seasons do not lead the table.
 */
export function resolveSalaryCapSeason(
  seasons: Season[] | undefined,
  contextSeason: Season | undefined,
  fallbackSeason: Season | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  return (
    resolveContractDefaultSeason(seasons, referenceDate) ??
    contextSeason ??
    fallbackSeason
  );
}

/** Calculates the remaining cap for the five seasons shown in a cap table. */
export function calculateContractCapSpaceWindow(
  contracts: Contract[],
  currentSeason: ContractTableProps["currentSeason"],
  seasons: Season[],
): CapSpaceEntry[] {
  const displaySeasonYear = getDisplaySeasonYear(currentSeason);

  return Array.from({ length: 5 }, (_, index) => {
    const year = displaySeasonYear + index;
    const displaySeason = seasons.find(
      (season) => getSeasonEndYear(season) === year,
    );
    const activeContracts = contracts.filter((contract) =>
      displaySeason
        ? doesContractAffectSeason(contract, displaySeason, seasons)
        : isContractActiveForDisplayYear(contract, year),
    );
    const totalCapHit = activeContracts.reduce(
      (sum, contract) => sum + toNumber(contract.capHit, 0),
      0,
    );

    return {
      label: `${year}`,
      year,
      remaining: CAP_CEILING - totalCapHit,
    };
  });
}

/**
 * Returns expiry status class.
 *
 * @param expiryStatus - The expiry status to use.
 */
export const getExpiryStatusClass = (expiryStatus: string) => {
  if (expiryStatus === "RFA") {
    return "bg-orange-100 text-orange-700";
  }
  if (expiryStatus === "UFA") {
    return "bg-rose-100 text-rose-800";
  }
  if (expiryStatus === "Trade") {
    return "bg-sky-100 text-sky-800";
  }
  return "";
};

/**
 * Produces a future season display label given a base season name and offset.
 * Assumes the season name begins with the 4-digit starting year (e.g. "2024-25").
 * @param seasonName - Base season name string
 * @param yearOffset - Number of seasons ahead to display (1 => next season)
 * @returns A label like "2025-26"
 */
export const getSeasonDisplay = (seasonName: string, yearOffset: number) => {
  const year = +seasonName.slice(0, 4) + yearOffset;
  return `${year}-${year - 1999}`;
};

/**
 * Checks whether valid date.
 *
 * @param value - The source value to process.
 * @returns The resulting valid date.
 */
export const isValidDate = (value: DateCandidate): value is Date =>
  value instanceof Date && !Number.isNaN(value.getTime());

/**
 * Returns display season year.
 *
 * @param currentSeason - The current season to use.
 * @returns The requested display season year.
 */
export function getDisplaySeasonYear(
  currentSeason: ContractTableProps["currentSeason"],
): number {
  const explicitYear = toNumber(currentSeason?.year, Number.NaN);
  if (Number.isFinite(explicitYear)) {
    return explicitYear;
  }

  const match = currentSeason?.name?.match(/^(\d{4})/);
  return match ? Number(match[1]) + 1 : new Date().getFullYear();
}

/**
 * Returns date year.
 *
 * @param value - The source value to process.
 * @returns The requested date year.
 */
export function getDateYear(
  value: Date | string | null | undefined,
): number | null {
  if (!value) return null;

  const parsed = coerceDate({ value, mode: "instant" });
  if (parsed) {
    return parsed.getFullYear();
  }

  const matches = String(value).match(/\d{4}/g);
  if (!matches?.length) return null;
  return Number(matches[matches.length - 1]);
}

export function getSeasonEndYear(season?: Season): number | null {
  if (!season) return null;
  const explicitYear = toNumber(season.year, Number.NaN);
  if (Number.isFinite(explicitYear)) return Math.trunc(explicitYear);

  const match = /^(\d{4})/.exec(season.name ?? "");
  return match ? Number(match[1]) + 1 : null;
}

function isContractActiveForDisplayYear(
  contract: Contract,
  year: number,
): boolean {
  const startYear = getDateYear(contract.startDate);
  const endYear = getDateYear(contract.capHitEndDate);

  if (startYear !== null && year <= startYear) return false;
  if (endYear === null) return true;
  return endYear + 1 > year;
}

export function getContractValueClassName(contractValue: number | null) {
  return contractValue === null
    ? "text-muted-foreground"
    : contractValue > 0
      ? "text-emerald-700"
      : contractValue < 0
        ? "text-rose-700"
        : "";
}

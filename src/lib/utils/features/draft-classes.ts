import { displayPositions } from "../domain/player-positions";
import { meanNullable, toNullableNumber } from "../core/data";
import type {
  DraftContract,
  DraftClassCertainty,
  DraftClassPosition,
  DraftClassRow,
  DraftClassSummary,
  PlayerDirectoryEntry,
} from "@gshl-types";
import { safeParseDate } from "../core";
import { getDraftClassCutoff, hasDraftRights } from "../domain/contracts";
import { ContractStatus } from "../domain/constants";
import { filterAvailableDraftPlayers } from "./draft-board-list";

export { getDraftClassCutoff } from "../domain/contracts";

/**
 * Returns draft class offset.
 *
 * @param selectedType - The selected type to use.
 * @returns The requested draft class offset.
 */
export function getDraftClassOffset(selectedType: string): number {
  if (selectedType === "cyufa") return 0;
  if (selectedType === "nyufa") return 1;
  if (selectedType === "fyufa") return 2;
  return 3;
}

/**
 * Finds expiring draft class contract.
 *
 * @param activeContracts - The active contracts to use.
 * @param playerId - The player id to use.
 * @param previousCutoff - The previous cutoff to use.
 * @param cutoff - The cutoff to use.
 * @returns The matching expiring draft class contract, if one exists.
 */
export function findExpiringDraftClassContract(
  activeContracts: DraftContract[],
  playerId: string,
  previousCutoff: Date,
  cutoff: Date,
): DraftContract | undefined {
  return activeContracts
    .filter(
      (contract) =>
        String(contract.playerId) === playerId && hasDraftRights(contract),
    )
    .filter((contract) => {
      const expiryDate = safeParseDate(contract.expiryDate);

      if (!expiryDate) {
        return false;
      }

      return (
        previousCutoff.getTime() <= expiryDate.getTime() &&
        expiryDate.getTime() < cutoff.getTime()
      );
    })
    .sort((left, right) => {
      const leftExpiry = safeParseDate(left.expiryDate)?.getTime() ?? 0;
      const rightExpiry = safeParseDate(right.expiryDate)?.getTime() ?? 0;
      return rightExpiry - leftExpiry;
    })[0];
}

/** Builds one projected draft class without mutating source player rows. */
export function buildDraftClassRows(options: {
  players: PlayerDirectoryEntry[];
  contracts: DraftContract[];
  draftYear: number;
  offset: number;
}): DraftClassRow[] {
  const previousCutoff = getDraftClassCutoff(
    options.draftYear,
    options.offset - 1,
  );
  const cutoff = getDraftClassCutoff(options.draftYear, options.offset);

  return filterAvailableDraftPlayers(options.players, options.contracts, cutoff)
    .map((player) => {
      const expiringContract = findExpiringDraftClassContract(
        options.contracts,
        String(player.id),
        previousCutoff,
        cutoff,
      );
      return {
        player,
        expiringContract,
        isGuaranteedUfa: expiringContract?.expiryStatus === ContractStatus.UFA,
      };
    })
    .sort(
      (left, right) =>
        Number(right.player.currentRating ?? -1) -
          Number(left.player.currentRating ?? -1) ||
        Number(left.player.currentRk ?? Number.MAX_SAFE_INTEGER) -
          Number(right.player.currentRk ?? Number.MAX_SAFE_INTEGER) ||
        left.player.fullName.localeCompare(right.player.fullName),
    );
}

/** Applies the visible draft-class controls to a precomputed projection. */
export function filterDraftClassRows(options: {
  rows: DraftClassRow[];
  search: string;
  position: DraftClassPosition;
  certainty: DraftClassCertainty;
}): DraftClassRow[] {
  const search = options.search.trim().toLocaleLowerCase();
  return options.rows.filter((row) => {
    if (
      options.position !== "all" &&
      row.player.posGroup !== options.position
    ) {
      return false;
    }
    if (options.certainty === "guaranteed" && !row.isGuaranteedUfa) {
      return false;
    }
    if (options.certainty === "projected" && row.isGuaranteedUfa) {
      return false;
    }
    if (!search) return true;
    return [
      row.player.fullName,
      row.player.nhlTeam,
      row.player.posGroup,
      ...displayPositions(row.player),
    ]
      .join(" ")
      .toLocaleLowerCase()
      .includes(search);
  });
}

export function summarizeDraftClass(rows: DraftClassRow[]): DraftClassSummary {
  const ratings = rows.map((row) => toNullableNumber(row.player.currentRating));
  return {
    available: rows.length,
    guaranteedUfas: rows.filter((row) => row.isGuaranteedUfa).length,
    goalies: rows.filter((row) => row.player.posGroup === "G").length,
    averageRating: meanNullable(ratings),
  };
}

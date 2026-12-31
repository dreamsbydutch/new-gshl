import { displayPositions } from "../domain/player-positions";
import type {
  DraftPlayerCatalogInput,
  DraftPlayerCatalog,
  DraftPlayerCatalogFilter,
} from "@gshl-lib/types/draft-selection";
import fit from "../../../../scripts/src/runtime/draft-player-fit.json";
import { projectDraftPlayer } from "../domain/draft-projection";
import { findNhlTeamByAbbreviation } from "../domain/player";
import { getDraftCompositeRanks, sortDraftEligiblePlayers } from "./draft-hub";
/**
 * Draft Board List Utility Functions
 *
 * Contains filtering, sorting, and transformation logic for draft board features.
 * Type definitions are sourced from @gshl-types
 */

import { PositionGroup, RosterPosition } from "../domain/constants";
import { contractCoversDraft } from "../domain/contracts";
import { coerceDate } from "../core/date";
import type {
  DraftContract,
  DraftBoardPlayer,
  DraftPick,
  RosterPosition as RosterPositionType,
} from "@gshl-types";

// Re-export types for backward compatibility
export type { DraftBoardToolbarProps, DraftBoardPlayer } from "@gshl-types";

/**
 * Checks whether roster position exists.
 *
 * @param player - The player to use.
 * @param pos - The pos to use.
 * @returns True when roster position; otherwise false.
 */
function hasRosterPosition(
  player: Pick<DraftBoardPlayer, "nhlPos">,
  pos: RosterPositionType,
): boolean {
  return Array.isArray(player.nhlPos)
    ? player.nhlPos.includes(pos)
    : player.nhlPos === pos;
}

/**
 * Matches filter.
 *
 * @param player - The player to use.
 * @param selectedType - The selected type to use.
 * @returns True when matches filter; otherwise false.
 */
export function matchesFilter(
  player: Pick<DraftBoardPlayer, "posGroup" | "nhlPos" | "overallRating">,
  selectedType: string | null,
): boolean {
  if (!selectedType || selectedType === "all") return true;
  switch (selectedType) {
    case "forward":
      return player.posGroup === PositionGroup.F;
    case "defense":
      return player.posGroup === PositionGroup.D;
    case "goalie":
      return player.posGroup === PositionGroup.G;
    case "center":
      return hasRosterPosition(player, RosterPosition.C);
    case "leftwing":
      return hasRosterPosition(player, RosterPosition.LW);
    case "rightwing":
      return hasRosterPosition(player, RosterPosition.RW);
    case "wildcard":
      return player.overallRating === null;
    default:
      return false;
  }
}

/**
 * Sorts by pre draft rank.
 *
 * @param a - The a to use.
 * @param b - The b to use.
 * @returns The sorted by pre draft rank.
 */
export function sortByPreDraftRank(
  a: Pick<DraftBoardPlayer, "preDraftRk">,
  b: Pick<DraftBoardPlayer, "preDraftRk">,
): number {
  return +(a.preDraftRk ?? 9999) - +(b.preDraftRk ?? 9999);
}

/**
 * Sorts by overall rating.
 *
 * @param a - The a to use.
 * @param b - The b to use.
 * @returns The sorted by overall rating.
 */
export function sortByOverallRating(
  a: Pick<DraftBoardPlayer, "overallRating">,
  b: Pick<DraftBoardPlayer, "overallRating">,
): number {
  return (b.overallRating ?? 0) - (a.overallRating ?? 0);
}

/**
 * Sorts by overall rank.
 *
 * @param a - The a to use.
 * @param b - The b to use.
 * @returns The sorted by overall rank.
 */
export function sortByOverallRank(
  a: Pick<DraftBoardPlayer, "overallRk">,
  b: Pick<DraftBoardPlayer, "overallRk">,
): number {
  return (a.overallRk ?? 9999) - (b.overallRk ?? 9999);
}

/**
 * Filters available draft players.
 *
 * @param players - The players to use.
 * @param contracts - The contracts to use.
 * @param activeOn - The active on to use.
 * @returns The filtered available draft players.
 */
export function filterAvailableDraftPlayers<
  T extends Pick<DraftBoardPlayer, "id" | "isActive">,
>(
  players: T[],
  contracts: DraftContract[],
  activeOn?: string | Date | null,
): T[] {
  const activeDate = coerceDate({ value: activeOn ?? null, mode: "instant" });

  const covered = new Set(
    contracts
      .filter((c) => contractCoversDraft(c, activeDate?.getTime() ?? null))
      .map((c) => String(c.playerId)),
  );
  return players.filter(
    (player) => player.isActive && !covered.has(String(player.id)),
  );
}

/**
 * Builds season rosters from contracts that cover the requested season date.
 */
export function buildContractedSeasonRosterPlayers<T extends DraftBoardPlayer>(
  players: T[],
  contracts: DraftContract[],
  activeOn: string | Date,
): T[] {
  const activeDate = coerceDate({ value: activeOn, mode: "instant" });
  if (!activeDate) return [];

  const ownerIdByPlayerId = new Map<string, string>();
  for (const contract of contracts) {
    if (contractCoversDraft(contract, activeDate.getTime())) {
      ownerIdByPlayerId.set(
        String(contract.playerId),
        String(contract.ownerId),
      );
    }
  }

  return players.flatMap((player) => {
    const ownerId = ownerIdByPlayerId.get(String(player.id));
    return ownerId ? [{ ...player, ownerId }] : [];
  });
}

/**
 * Prepare draft board players.
 *
 * @param players - The players to use.
 * @param contracts - The contracts to use.
 * @param activeOn - The active on to use.
 * @returns The resulting prepare draft board players.
 */
export function prepareDraftBoardPlayers<T extends DraftBoardPlayer>(
  players: T[],
  contracts: DraftContract[],
  activeOn?: string | Date | null,
): T[] {
  return filterAvailableDraftPlayers(players, contracts, activeOn)
    .sort(sortByOverallRating)
    .sort(sortByPreDraftRank)
    .sort(sortByOverallRank);
}

/**
 * Exclude goalies.
 *
 * @param player - The player to use.
 * @returns True when exclude goalies; otherwise false.
 */
export function excludeGoalies(
  player: Pick<DraftBoardPlayer, "nhlPos">,
): boolean {
  return !hasRosterPosition(player, RosterPosition.G);
}

/**
 * Filters draft picks by season.
 *
 * @param draftPicks - The draft picks to use.
 * @param seasonId - The season id to use.
 * @returns The filtered draft picks by season.
 */
export function filterDraftPicksBySeason<T extends Pick<DraftPick, "seasonId">>(
  draftPicks: T[],
  seasonId: string,
): T[] {
  return draftPicks.filter((p) => p.seasonId === seasonId);
}

/**
 * Sorts draft picks.
 *
 * @param picks - The picks to use.
 * @returns The sorted draft picks.
 */
export function sortDraftPicks<T extends Pick<DraftPick, "round" | "pick">>(
  picks: T[],
): T[] {
  return [...picks].sort((a, b) => +a.round - +b.round || +a.pick - +b.pick);
}

/**
 * Returns season draft picks.
 *
 * @param allPicks - The all picks to use.
 * @param seasonId - The season id to use.
 * @returns The requested season draft picks.
 */
export function getSeasonDraftPicks<
  T extends Pick<DraftPick, "seasonId" | "round" | "pick">,
>(allPicks: T[], seasonId: string): T[] {
  return sortDraftPicks(filterDraftPicksBySeason(allPicks, seasonId));
}

/**
 * Groups projected draft picks by round.
 *
 * @param projectedDraftPicks - The projected draft picks to use.
 * @returns The grouped projected draft picks by round.
 */
export function groupProjectedDraftPicksByRound<
  TProjectedPick extends { pick: Pick<DraftPick, "round" | "pick"> },
>(
  projectedDraftPicks: readonly TProjectedPick[],
): Array<{
  round: string;
  picks: TProjectedPick[];
}> {
  const rounds = new Map<string, TProjectedPick[]>();

  for (const projectedPick of projectedDraftPicks) {
    const round = String(projectedPick.pick.round);
    const picks = rounds.get(round) ?? [];
    picks.push(projectedPick);
    rounds.set(round, picks);
  }

  return Array.from(rounds.entries())
    .map(([round, picks]) => ({
      round,
      picks: [...picks].sort(
        (left, right) =>
          Number(left.pick.round) - Number(right.pick.round) ||
          Number(left.pick.pick) - Number(right.pick.pick),
      ),
    }))
    .sort((left, right) => Number(left.round) - Number(right.round));
}

export const draftBoardFilters = { matchesFilter };
export const draftBoardSorters = { sortByPreDraftRank, sortByOverallRank };
export const draftBoardHelpers = { excludeGoalies };

/** The catalog shared by live picks and public roster boards. */
export function buildDraftPlayerCatalog(
  input: DraftPlayerCatalogInput,
): DraftPlayerCatalog {
  const selectedIds = new Set(input.selectedPlayerIds);
  const available = prepareDraftBoardPlayers(
    input.players,
    input.contracts,
    input.activeOn,
  ).filter((player) => !selectedIds.has(String(player.id)));
  const ranks = getDraftCompositeRanks(available);
  return available.map((player) => ({
    ...player,
    projection: projectDraftPlayer(player.overallRating, player.posGroup, fit),
    draftCompositeRank: ranks.get(String(player.id)),
    nhlTeamLogoUrl:
      findNhlTeamByAbbreviation(input.nhlTeams, player.nhlTeam)?.logoUrl ??
      null,
    stats: input.latestStats.get(String(player.id)) ?? null,
  }));
}

export function filterDraftPlayerCatalog(
  players: DraftPlayerCatalog,
  options: DraftPlayerCatalogFilter,
): DraftPlayerCatalog {
  const search = options.searchTerm.trim().toLowerCase();
  const filtered = players.filter((player) => {
    const position = options.positionFilter;
    const matchesPosition =
      position === "all" ||
      (["F", "D", "G"].includes(position)
        ? player.posGroup === position
        : player.nhlPos.some((value) => value === position));
    return (
      matchesPosition &&
      (!search ||
        player.fullName.toLowerCase().includes(search) ||
        displayPositions(player).join(" ").toLowerCase().includes(search) ||
        String(player.nhlTeam).toLowerCase().includes(search))
    );
  });
  return sortDraftEligiblePlayers(
    filtered,
    options.sortKey,
    options.sortDirection,
  );
}

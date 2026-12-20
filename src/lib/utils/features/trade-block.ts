import type { TradeAsset } from "@gshl-lib/types/trades";
import type { indexRosterRatings } from "./roster-categories";

export const playerSortOptions = {
  overall: "Overall rating",
  season: "Season rating",
  alpha: "Last name A–Z",
  position: "Position groups",
} as const;

export const positionGroups = [
  "Forwards",
  "Defense",
  "Goalies",
  "Other",
] as const;

type TradePlayer = Extract<TradeAsset, { playerId: string }>;
export function tradePositionIndex(player: TradePlayer) {
  switch (player.posGroup) {
    case "F":
      return 0;
    case "D":
      return 1;
    case "G":
      return 2;
    default:
      return 3;
  }
}

export function sortTradePlayers(
  players: TradePlayer[],
  sort: keyof typeof playerSortOptions,
  ratings?: ReturnType<typeof indexRosterRatings>,
) {
  const score = (player: TradePlayer) =>
    (sort === "season"
      ? ratings?.(player.playerId, player.nhlApiId, player.fullName)?.value
      : player.overallRating) ?? -Infinity;
  const surname = (name: string) => name.trim().replace(/^\S+\s+/, "");
  return [...players].sort((a, b) => {
    if (sort === "position") {
      const group = tradePositionIndex(a) - tradePositionIndex(b);
      if (group) return group;
    }
    if (sort !== "alpha") {
      const difference = score(b) - score(a);
      if (difference) return difference;
    }
    return (
      surname(a.fullName).localeCompare(surname(b.fullName), "en", {
        sensitivity: "base",
      }) || a.fullName.localeCompare(b.fullName)
    );
  });
}

export const TRADE_BLOCK_NOTE_LIMIT = 180;

/** Normalizes an owner-facing trade note before it crosses the data boundary. */
export function normalizeTradeBlockNote(value: string | null | undefined) {
  const note = value?.replace(/\s+/g, " ").trim() ?? "";
  if (note.length > TRADE_BLOCK_NOTE_LIMIT) {
    throw new Error(
      `Trade block notes must be ${TRADE_BLOCK_NOTE_LIMIT} characters or fewer.`,
    );
  }
  return note || undefined;
}

/** Separates the selected owner's listings from the league without granting edit access. */
export function getTradeBlockPerspective<T extends { ownerId: string }>(
  listings: readonly T[],
  selectedOwnerId: string,
  viewerOwnerId: string | null | undefined,
  canManage: boolean,
  isCommissioner = false,
) {
  return {
    teamListings: listings.filter(
      (listing) => listing.ownerId === selectedOwnerId,
    ),
    leagueListings: listings.filter(
      (listing) => listing.ownerId !== selectedOwnerId,
    ),
    canManageTeam:
      canManage &&
      Boolean(selectedOwnerId) &&
      selectedOwnerId === viewerOwnerId,
    canRemoveTeamListings:
      canManage &&
      Boolean(selectedOwnerId) &&
      (selectedOwnerId === viewerOwnerId || isCommissioner),
  };
}

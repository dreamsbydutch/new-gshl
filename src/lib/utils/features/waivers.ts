import type { TradeRatingLookup } from "@gshl-lib/types/trades";
import type {
  WaiverPlayer,
  WaiverPositionFilter,
  WaiverSortKey,
} from "@gshl-lib/types/waivers";

export const waiverPositionFilters: ReadonlyArray<
  readonly [WaiverPositionFilter, string]
> = [
  ["all", "All"],
  ["F", "Forwards"],
  ["D", "Defense"],
  ["G", "Goalies"],
] as const;

export const waiverSortOptions: Record<WaiverSortKey, string> = {
  overall: "Overall rating",
  season: "Season rating",
  alpha: "Last name A–Z",
};

export function filterWaiverPlayers(
  players: readonly WaiverPlayer[],
  options: { query?: string; position?: WaiverPositionFilter } = {},
): WaiverPlayer[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  const position = options.position ?? "all";
  return players.filter((player) => {
    if (position !== "all" && player.posGroup !== position) return false;
    if (!query) return true;
    const haystack = [
      player.fullName,
      player.posGroup,
      ...player.nhlPos,
      ...player.nhlTeam,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function sortWaiverPlayers(
  players: readonly WaiverPlayer[],
  sort: WaiverSortKey,
  ratings?: TradeRatingLookup,
): WaiverPlayer[] {
  const score = (player: WaiverPlayer) => {
    if (sort === "season") {
      return (
        ratings?.(player.playerId, player.nhlApiId, player.fullName)?.value ??
        player.seasonRating ??
        -Infinity
      );
    }
    return player.overallRating ?? -Infinity;
  };
  const surname = (name: string) => name.trim().replace(/^\S+\s+/, "");
  return [...players].sort((left, right) => {
    if (sort !== "alpha") {
      const diff = score(right) - score(left);
      if (diff) return diff;
    }
    return (
      surname(left.fullName).localeCompare(surname(right.fullName), "en", {
        sensitivity: "base",
      }) || left.fullName.localeCompare(right.fullName)
    );
  });
}

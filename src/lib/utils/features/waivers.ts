import type { PlayerNHLStatLine } from "@gshl-types";
import type { TradeRatingLookup } from "@gshl-lib/types/trades";
import type {
  WaiverPlayer,
  WaiverPositionFilter,
  WaiverSortKey,
} from "@gshl-lib/types/waivers";
import { getPlayerNhlAbbreviations } from "../domain/player";
import { categoryPeriods } from "./roster-categories";

export const waiverPositionFilters: ReadonlyArray<
  readonly [WaiverPositionFilter, string]
> = [
  ["all", "All"],
  ["F", "Forwards"],
  ["D", "Defense"],
  ["G", "Goalies"],
] as const;

export function getWaiverSortOptions(
  period: keyof typeof categoryPeriods,
): Record<WaiverSortKey, string> {
  return {
    overall: "Overall rating",
    season: `${categoryPeriods[period]} rating`,
  };
}

export function enrichWaiverPlayerTeams(
  players: readonly WaiverPlayer[],
  seasonStats: readonly Pick<PlayerNHLStatLine, "playerId" | "nhlTeam">[] = [],
  categoryRows: readonly { id: number; teams: string }[] = [],
): WaiverPlayer[] {
  const teamByPlayerId = new Map<string, string[]>();
  for (const row of seasonStats) {
    const abbrs = getPlayerNhlAbbreviations(row.nhlTeam);
    if (abbrs.length) teamByPlayerId.set(row.playerId, abbrs);
  }
  const teamByNhlApiId = new Map<number, string[]>();
  for (const row of categoryRows) {
    const tokens = row.teams
      .split(/,\s*/)
      .map((token) => token.trim().toUpperCase())
      .filter(Boolean);
    if (tokens.length) teamByNhlApiId.set(row.id, [tokens.at(-1)!]);
  }
  return players.map((player) => {
    if (player.nhlTeam.length) return player;
    const fromSeason = teamByPlayerId.get(player.playerId);
    if (fromSeason?.length) return { ...player, nhlTeam: fromSeason };
    const apiId = player.nhlApiId ? Number(player.nhlApiId) : Number.NaN;
    const fromReport = Number.isInteger(apiId)
      ? teamByNhlApiId.get(apiId)
      : undefined;
    if (fromReport?.length) return { ...player, nhlTeam: fromReport };
    return player;
  });
}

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
  period: keyof typeof categoryPeriods = "season",
): WaiverPlayer[] {
  const score = (player: WaiverPlayer) => {
    if (sort === "season") {
      const live = ratings?.(
        player.playerId,
        player.nhlApiId,
        player.fullName,
      )?.value;
      if (live != null) return live;
      return period === "season"
        ? (player.seasonRating ?? -Infinity)
        : -Infinity;
    }
    return player.overallRating ?? -Infinity;
  };
  const surname = (name: string) => name.trim().replace(/^\S+\s+/, "");
  return [...players].sort((left, right) => {
    const diff = score(right) - score(left);
    if (diff) return diff;
    return (
      surname(left.fullName).localeCompare(surname(right.fullName), "en", {
        sensitivity: "base",
      }) || left.fullName.localeCompare(right.fullName)
    );
  });
}

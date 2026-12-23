import type { PlayerNHLStatLine } from "@gshl-types";
import type { MarketPositionSlot } from "@gshl-lib/types/market-snapshot";
import type { TradeRatingLookup } from "@gshl-lib/types/trades";
import type {
  WaiverPlayer,
  WaiverPositionFilter,
  WaiverScheduleDay,
  WaiverSortKey,
  WaiverWeeklyScheduleInput,
} from "@gshl-lib/types/waivers";
import {
  getPlayerNhlAbbreviation,
  getPlayerNhlAbbreviations,
} from "../domain/player";
import { categoryPeriods } from "./roster-categories";
import { matchesMarketPositions } from "./team-market-snapshot";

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
    games: "Games left",
  };
}

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"] as const;

/** Returns the 7-day Monday–Sunday calendar window containing `today` (YYYY-MM-DD). */
export function buildCurrentWeekDates(today: string): {
  dates: string[];
  start: string;
  end: string;
} {
  const anchor = new Date(`${today}T00:00:00Z`);
  const dayOfWeek = anchor.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  anchor.setUTCDate(anchor.getUTCDate() + offsetToMonday);
  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const cursor = new Date(anchor);
    cursor.setUTCDate(anchor.getUTCDate() + i);
    dates.push(cursor.toISOString().slice(0, 10));
  }
  return { dates, start: dates[0]!, end: dates[6]! };
}

export function indexWeeklySchedule(
  schedule: WaiverWeeklyScheduleInput | undefined,
  dates: readonly string[],
  today: string,
): {
  days: WaiverScheduleDay[];
  remainingByTeam: Map<string, number>;
} {
  const remainingByTeam = new Map<string, number>();
  if (!schedule?.published) {
    return { days: [], remainingByTeam };
  }
  const days: WaiverScheduleDay[] = dates.map((date) => {
    const opponents = new Map<string, string>();
    const games =
      schedule.gameWeek.find((day) => day.date === date)?.games ?? [];
    for (const game of games) {
      if (["CNCL", "PPD"].includes(game.gameScheduleState)) continue;
      const home = game.homeTeam.abbrev.trim().toUpperCase();
      const away = game.awayTeam.abbrev.trim().toUpperCase();
      opponents.set(home, away);
      opponents.set(away, home);
      if (date >= today) {
        remainingByTeam.set(home, (remainingByTeam.get(home) ?? 0) + 1);
        remainingByTeam.set(away, (remainingByTeam.get(away) ?? 0) + 1);
      }
    }
    const parsed = new Date(`${date}T00:00:00Z`);
    return {
      date,
      dayNumber: parsed.getUTCDate(),
      weekday: WEEKDAY_SHORT[parsed.getUTCDay()] ?? "",
      today: date === today,
      past: date < today,
      opponents,
    };
  });
  return { days, remainingByTeam };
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
  options: {
    query?: string;
    position?: WaiverPositionFilter;
    positions?: readonly MarketPositionSlot[];
  } = {},
): WaiverPlayer[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  const position = options.position ?? "all";
  const positions = options.positions;
  return players.filter((player) => {
    if (positions?.length) {
      if (!matchesMarketPositions(player, positions)) return false;
    } else if (position !== "all" && player.posGroup !== position) {
      return false;
    }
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
  remainingByTeam?: ReadonlyMap<string, number>,
): WaiverPlayer[] {
  const score = (player: WaiverPlayer) => {
    if (sort === "games") {
      const abbr = getPlayerNhlAbbreviation(player.nhlTeam)?.toUpperCase();
      return abbr ? (remainingByTeam?.get(abbr) ?? 0) : -1;
    }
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
    if (sort === "games") {
      const talentDiff =
        (right.overallRating ?? -Infinity) - (left.overallRating ?? -Infinity);
      if (talentDiff) return talentDiff;
    }
    return (
      surname(left.fullName).localeCompare(surname(right.fullName), "en", {
        sensitivity: "base",
      }) || left.fullName.localeCompare(right.fullName)
    );
  });
}

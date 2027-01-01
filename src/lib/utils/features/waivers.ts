import { displayPositions } from "../domain/player-positions";
import type {
  MarketPositionSlot,
  TradeRatingLookup,
  WaiverPlayer,
  WaiverScheduleDay,
  WaiverSort,
  WaiverSortKey,
  WaiverStat,
  WaiverWeeklyScheduleInput,
} from "@gshl-types";
import { addDaysToIsoDate, normalizeDateOnlyValue } from "../core/date";
import { extractSurname } from "../core/format";
import {
  getPlayerNhlAbbreviation,
  getPlayerNhlAbbreviations,
} from "../domain/player";
import {
  categories,
  goalieCategories,
  type indexCategories,
} from "./roster-categories";
import { matchesMarketPositions } from "./team-market-snapshot";

export function toggleWaiverPosition(
  current: readonly MarketPositionSlot[],
  slot: MarketPositionSlot,
): MarketPositionSlot[] {
  if (slot === "G") return current.includes("G") ? [] : ["G"];
  if (current.includes("G")) return [slot];
  return current.includes(slot)
    ? current.filter((position) => position !== slot)
    : [...current, slot];
}

export function waiverColumns(
  positions: readonly MarketPositionSlot[] = [],
): readonly WaiverStat[] {
  return positions.includes("G") ? goalieCategories : categories;
}

export function nextWaiverSort(
  key: WaiverSortKey,
  previous?: WaiverSort,
): WaiverSort {
  const ascending =
    previous?.key === key
      ? previous.direction === "descending"
      : key === "name" || key === "GA" || key === "GAA";
  return { key, direction: ascending ? "ascending" : "descending" };
}

export function waiverStats(
  player: WaiverPlayer,
  lookup?: ReturnType<typeof indexCategories>,
) {
  const goalie = player.posGroup === "G";
  const values = lookup?.(
    player.nhlApiId,
    player.fullName,
    getPlayerNhlAbbreviation(player.nhlTeam)?.toUpperCase(),
    goalie,
  );
  const labels: readonly WaiverStat[] = goalie ? goalieCategories : categories;
  return (stat: WaiverStat) => values?.[labels.indexOf(stat)];
}

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"] as const;

/** Returns the 7-day Monday–Sunday calendar window containing `today` (YYYY-MM-DD). */
export function buildCurrentWeekDates(today: string): {
  dates: string[];
  start: string;
  end: string;
} {
  const normalized = normalizeDateOnlyValue(today);
  if (!normalized) return { dates: [], start: "", end: "" };
  const anchor = new Date(`${normalized}T00:00:00Z`);
  if (Number.isNaN(anchor.getTime())) return { dates: [], start: "", end: "" };
  const dayOfWeek = anchor.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const next = addDaysToIsoDate(normalized, offsetToMonday + i);
    if (next) dates.push(next);
  }
  return { dates, start: dates[0] ?? "", end: dates[dates.length - 1] ?? "" };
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
  const gamesByDate = new Map(
    schedule.gameWeek.map((day) => [day.date, day.games]),
  );
  const days: WaiverScheduleDay[] = dates.map((date) => {
    const opponents = new Map<string, string>();
    const games = gamesByDate.get(date) ?? [];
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
  seasonStats: readonly {
    playerId: string;
    nhlTeam?: string | string[] | null;
  }[] = [],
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
    positions?: readonly MarketPositionSlot[];
  } = {},
): WaiverPlayer[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  const positions = options.positions ?? [];
  const goaliesOnly = positions.includes("G");
  return players.filter((player) => {
    if ((player.posGroup === "G") !== goaliesOnly) return false;
    if (!goaliesOnly && !matchesMarketPositions(player, positions))
      return false;
    if (!query) return true;
    const haystack = [
      player.fullName,
      player.posGroup,
      ...displayPositions(player),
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
  {
    ratings,
    remainingByTeam,
    lookup,
    direction = nextWaiverSort(sort).direction,
  }: {
    ratings?: TradeRatingLookup;
    remainingByTeam?: ReadonlyMap<string, number>;
    lookup?: ReturnType<typeof indexCategories>;
    direction?: WaiverSort["direction"];
  } = {},
): WaiverPlayer[] {
  const skaterStatIndex = (categories as readonly string[]).indexOf(sort);
  const goalieStatIndex = (goalieCategories as readonly string[]).indexOf(sort);
  const score = (player: WaiverPlayer) => {
    if (sort === "name") return null;
    if (sort === "overall") return player.currentRating;
    if (sort === "games") {
      const abbr = getPlayerNhlAbbreviation(player.nhlTeam)?.toUpperCase();
      return abbr ? (remainingByTeam?.get(abbr) ?? 0) : null;
    }
    if (sort === "season") {
      // Only the period lookup verifies participation and supplies a positional rank.
      return ratings?.(player.playerId, player.nhlApiId, player.fullName)
        ?.value;
    }
    const goalie = player.posGroup === "G";
    const statIndex = goalie ? goalieStatIndex : skaterStatIndex;
    if (statIndex < 0) return null;
    const values = lookup?.(
      player.nhlApiId,
      player.fullName,
      getPlayerNhlAbbreviation(player.nhlTeam)?.toUpperCase(),
      goalie,
    );
    return values?.[statIndex] ?? null;
  };
  const sign = direction === "ascending" ? 1 : -1;
  const collator = new Intl.Collator("en", { sensitivity: "base" });
  return players
    .map((player) => {
      const raw = score(player);
      return {
        player,
        value: raw != null && Number.isFinite(raw) ? raw : null,
        surname: extractSurname(player.fullName),
      };
    })
    .sort((a, b) => {
      if (a.value == null && b.value != null) return 1;
      if (b.value == null && a.value != null) return -1;
      if (a.value != null && b.value != null && a.value !== b.value)
        return sign * (a.value - b.value);
      if (sort === "games") {
        const talent =
          (b.player.currentRating ?? -Infinity) -
          (a.player.currentRating ?? -Infinity);
        if (talent) return talent;
      }
      const name =
        collator.compare(a.surname, b.surname) ||
        collator.compare(a.player.fullName, b.player.fullName);
      return sort === "name" ? sign * name : name;
    })
    .map((row) => row.player);
}

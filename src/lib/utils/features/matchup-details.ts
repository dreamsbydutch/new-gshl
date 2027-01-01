import { displayPositions } from "../domain/player-positions";
import { findSeasonCategoryKey } from "../domain/season-category";
import { leagueDay } from "../core/league-day";
import type {
  CategoryResult,
  MatchupPlayerDayRow,
  MatchupDetailsTeam,
  MatchupDetailsMatchup,
  MatchupDetailsWeek,
  MatchupTeamWeekStats,
  PlayerStatColumn,
  PlayerStatCategoryKey,
  PlayerStatColumnKey,
  PlayerStatContextKey,
  PlayerStatRow,
  StarPlayer,
} from "@gshl-types";
import type { NHLSchedule } from "@gshl-lib/types/nhl";
import type { PlayerInjury } from "@gshl-lib/types/injuries";
import { playerWeekPerformanceRating } from "../domain/player-week-rating";
import { isVersionedRating } from "../domain/rating-versions";
import type { MatchupCategoryConfig, TeamWeekStatLine } from "@gshl-types";
import { matchupRosterForDate } from "./matchup-roster";
import { normalizeDateOnlyValue } from "../core/date";
import {
  formatPlayerPositionList,
  getPlayerNhlAbbreviations,
} from "../domain/player";
import { findPlayerInjury } from "./injuries";

/** Latest stored change to either team's displayed weekly totals. */
export function latestMatchupStatsUpdatedAt(
  timestamps: { home?: number | null; away?: number | null } | null | undefined,
): number | null {
  const valid = [timestamps?.home, timestamps?.away].filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value) && value > 0,
  );
  return valid.length ? Math.max(...valid) : null;
}

function rosterInjuryDesignation(
  value: string | null | undefined,
): string | null {
  const normalized = (value ?? "").trim().toUpperCase();
  if (normalized === "IR" || normalized === "LTIR") return normalized;
  if (normalized === "IR+" || normalized === "IRPLUS") return "IR+";
  return null;
}

/** Resolves the current injury designation shown beside a matchup player. */
export function matchupPlayerInjuryDesignation(
  player: PlayerStatRow,
  injuries: readonly PlayerInjury[],
): string | null {
  const rosterDesignation = rosterInjuryDesignation(player.dailyPos);
  if (rosterDesignation) return rosterDesignation;
  return (
    findPlayerInjury(
      injuries,
      formatMatchupPlayerName(player),
      player.currentNhlTeam ?? player.nhlTeam,
    )?.designation ?? null
  );
}

/** Keeps injured players visible without mixing them into active-player lists. */
export function sortMatchupPlayersByInjury<T extends PlayerStatRow>(
  players: readonly T[],
  injuries: readonly PlayerInjury[],
): T[] {
  return players
    .map((player, index) => ({
      player,
      index,
      injured: Boolean(matchupPlayerInjuryDesignation(player, injuries)),
    }))
    .sort(
      (left, right) =>
        Number(left.injured) - Number(right.injured) ||
        left.index - right.index,
    )
    .map(({ player }) => player);
}

/** Legacy matchups may have final results without an explicit completion flag. */
export function isMatchupDetailsComplete(
  matchup: Partial<MatchupDetailsMatchup> | null,
  week: Pick<MatchupDetailsWeek, "endDate"> | null,
  now = new Date(),
): boolean {
  if (!matchup) return false;
  if (matchup.isComplete || matchup.homeWin || matchup.awayWin || matchup.tie)
    return true;
  const endDate = normalizeDateOnlyValue(week?.endDate);
  if (!endDate) return false;
  const today = leagueDay(now);
  // The end date is inclusive: games can still be active that evening.
  return endDate < today;
}

/** The schedule day uses the matchup's 3 a.m. Eastern rollover. */
export function isMatchupInPlay(
  matchup: Partial<MatchupDetailsMatchup> | null,
  week: Pick<MatchupDetailsWeek, "startDate" | "endDate"> | null,
  scheduleDate: string | undefined,
): boolean {
  const start = normalizeDateOnlyValue(week?.startDate);
  const end = normalizeDateOnlyValue(week?.endDate);
  return Boolean(
    matchup &&
      !isMatchupDetailsComplete(matchup, null) &&
      scheduleDate &&
      start &&
      end &&
      start <= scheduleDate &&
      scheduleDate <= end,
  );
}

export function getMatchupTodayGames(
  games: NHLSchedule["gameWeek"][number]["games"],
  awayPlayers: readonly PlayerStatRow[],
  homePlayers: readonly PlayerStatRow[],
  roster?: {
    date: string;
    away: readonly MatchupPlayerDayRow[];
    home: readonly MatchupPlayerDayRow[];
    currentAway?: readonly PlayerStatRow[];
    currentHome?: readonly PlayerStatRow[];
  },
) {
  if (roster) {
    awayPlayers = matchupRosterForDate(
      [],
      roster.away,
      roster.date,
      roster.currentAway,
    );
    homePlayers = matchupRosterForDate(
      [],
      roster.home,
      roster.date,
      roster.currentHome,
    );
  }
  const involvedPlayers = (
    players: readonly PlayerStatRow[],
    game: (typeof games)[number],
  ) =>
    [
      ...new Map(
        players
          .filter((player) => getPlayerTodayGames(player, [game]).length > 0)
          .filter(
            (player) =>
              !roster ||
              ["C", "LW", "RW", "D", "G", "UTIL"].includes(
                String(player.dailyPos ?? "").toUpperCase(),
              ),
          )
          .map((player) => [player.id, player]),
      ).values(),
    ].sort((a, b) =>
      formatMatchupPlayerName(a).localeCompare(formatMatchupPlayerName(b)),
    );
  return games
    .map((game) => ({
      game,
      awayPlayers: involvedPlayers(awayPlayers, game),
      homePlayers: involvedPlayers(homePlayers, game),
    }))
    .filter((row) => row.awayPlayers.length > 0 || row.homePlayers.length > 0);
}

export function countScheduledStarters(
  players: readonly PlayerStatRow[],
  injuries: readonly PlayerInjury[],
) {
  return new Set(
    players
      .filter((player) => !matchupPlayerInjuryDesignation(player, injuries))
      .map((player) => player.id),
  ).size;
}

/** Match today's schedule against current affiliations, not a historical week. */
export function getPlayerTodayGames(
  player: PlayerStatRow,
  games: NHLSchedule["gameWeek"][number]["games"],
) {
  const teams = new Set(
    getPlayerNhlAbbreviations(player.currentNhlTeam ?? player.nhlTeam),
  );
  return games.filter((game) =>
    [game.awayTeam, game.homeTeam].some((team) =>
      getPlayerNhlAbbreviations(team.abbrev).some((abbr) => teams.has(abbr)),
    ),
  );
}

type MatchupStatCategoryConfig = MatchupCategoryConfig & {
  field: PlayerStatCategoryKey;
};

type MatchupCategoryStats = MatchupTeamWeekStats | TeamWeekStatLine;

/** Unfinished matchups follow their category totals, not a saved score snapshot. */
export function resolveMatchupScore(
  matchup: Partial<MatchupDetailsMatchup> | null,
  categories: readonly CategoryResult[],
): { home: number; away: number } {
  const computed = {
    home: categories.filter((category) => category.winner === "home").length,
    away: categories.filter((category) => category.winner === "away").length,
  };
  if (categories.length && !isMatchupDetailsComplete(matchup, null))
    return computed;
  return {
    home: matchup?.homeScore ?? computed.home,
    away: matchup?.awayScore ?? computed.away,
  };
}

export const MATCHUP_CATEGORY_MAP: Record<
  PlayerStatCategoryKey,
  MatchupStatCategoryConfig
> = {
  G: { field: "G", label: "G" },
  A: { field: "A", label: "A" },
  P: { field: "P", label: "P" },
  PM: { field: "PM", label: "+/-" },
  PIM: { field: "PIM", label: "PIM" },
  PPP: { field: "PPP", label: "PPP" },
  SOG: { field: "SOG", label: "SOG" },
  HIT: { field: "HIT", label: "HIT" },
  BLK: { field: "BLK", label: "BLK" },
  W: { field: "W", label: "W" },
  GA: { field: "GA", label: "GA" },
  GAA: { field: "GAA", label: "GAA", isInverse: true, precision: 2 },
  SV: { field: "SV", label: "SV" },
  SA: { field: "SA", label: "SA" },
  SVP: { field: "SVP", label: "SV%", precision: 3 },
  SO: { field: "SO", label: "SO" },
} as const;

export const FALLBACK_MATCHUP_CATEGORIES: MatchupStatCategoryConfig[] = [
  MATCHUP_CATEGORY_MAP.G,
  MATCHUP_CATEGORY_MAP.A,
  MATCHUP_CATEGORY_MAP.P,
  MATCHUP_CATEGORY_MAP.PPP,
  MATCHUP_CATEGORY_MAP.SOG,
  MATCHUP_CATEGORY_MAP.HIT,
  MATCHUP_CATEGORY_MAP.BLK,
  MATCHUP_CATEGORY_MAP.W,
  MATCHUP_CATEGORY_MAP.GAA,
  MATCHUP_CATEGORY_MAP.SVP,
];

const PLAYER_STAT_IDENTITY_COLUMNS: ReadonlyArray<
  PlayerStatColumn & {
    key: "player" | "pos" | "nhlTeam";
  }
> = [
  { key: "player", label: "Player", className: "min-w-[180px]" },
  { key: "pos", label: "Pos" },
  { key: "nhlTeam", label: "NHL" },
];

const PLAYER_STAT_CONTEXT_COLUMNS: ReadonlyArray<
  PlayerStatColumn & {
    key: Exclude<PlayerStatContextKey, "nhlTeam">;
  }
> = [
  { key: "date", label: "Date", className: "whitespace-nowrap" },
  { key: "opp", label: "Opp" },
  { key: "score", label: "Score" },
  { key: "days", label: "Days" },
  { key: "GP", label: "GP" },
  { key: "GS", label: "GS" },
  { key: "Rating", label: "GSHL Grade" },
];

const PLAYER_STAT_TRAILING_COLUMNS: ReadonlyArray<
  PlayerStatColumn & {
    key: "MS" | "BS" | "ADD" | "MG" | "IR" | "IRplus";
  }
> = [
  { key: "MS", label: "MS" },
  { key: "BS", label: "BS" },
  { key: "ADD", label: "ADD" },
  { key: "MG", label: "MG" },
  { key: "IR", label: "IR" },
  { key: "IRplus", label: "IR+" },
];

const PLAYER_STAT_CATEGORY_COLUMNS: Record<
  PlayerStatCategoryKey,
  PlayerStatColumn & { key: PlayerStatCategoryKey }
> = {
  G: { key: "G", label: "G" },
  A: { key: "A", label: "A" },
  P: { key: "P", label: "P" },
  PM: { key: "PM", label: "+/-" },
  PIM: { key: "PIM", label: "PIM" },
  PPP: { key: "PPP", label: "PPP" },
  SOG: { key: "SOG", label: "SOG" },
  HIT: { key: "HIT", label: "HIT" },
  BLK: { key: "BLK", label: "BLK" },
  W: { key: "W", label: "W" },
  GA: { key: "GA", label: "GA" },
  GAA: { key: "GAA", label: "GAA" },
  SV: { key: "SV", label: "SV" },
  SA: { key: "SA", label: "SA" },
  SVP: { key: "SVP", label: "SV%" },
  SO: { key: "SO", label: "SO" },
};

const NON_NUMERIC_PLAYER_STAT_KEYS = new Set([
  "player",
  "pos",
  "nhlTeam",
  "date",
  "opp",
  "score",
]);

const SCORING_KEYS = new Set<PlayerStatCategoryKey>(["G", "A", "P", "PPP"]);
const BACK_END_KEYS = new Set<PlayerStatCategoryKey>([
  "PM",
  "PIM",
  "SOG",
  "HIT",
  "BLK",
]);

const SKATER_CARD_STAT_KEYS = new Set([...SCORING_KEYS, ...BACK_END_KEYS]);

const GOALIE_CARD_STAT_KEYS = new Set<PlayerStatCategoryKey>([
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
]);

export function columnsForMatchupPosition(
  columns: readonly PlayerStatColumn[],
  goalie: boolean,
) {
  if (!goalie) {
    return columns.filter(
      (column) =>
        !GOALIE_CARD_STAT_KEYS.has(column.key as PlayerStatCategoryKey),
    );
  }

  const goalieStats = [...GOALIE_CARD_STAT_KEYS]
    .filter(
      (key) => key !== "SO" || columns.some((column) => column.key === "SO"),
    )
    .map((key) => PLAYER_STAT_CATEGORY_COLUMNS[key]);
  const contextColumns = columns.filter(
    (column) => !(column.key in PLAYER_STAT_CATEGORY_COLUMNS),
  );
  const rosterStart = contextColumns.findIndex((column) => column.key === "MS");
  contextColumns.splice(
    rosterStart < 0 ? contextColumns.length : rosterStart,
    0,
    ...goalieStats,
  );
  return contextColumns;
}

export function groupMatchupCategories(
  columns: readonly MatchupStatCategoryConfig[],
) {
  return [
    {
      label: "Scoring",
      columns: columns.filter((column) => SCORING_KEYS.has(column.field)),
    },
    {
      label: "Back end",
      columns: columns.filter((column) => BACK_END_KEYS.has(column.field)),
    },
    {
      label: "Goalies",
      columns: columns.filter((column) =>
        GOALIE_CARD_STAT_KEYS.has(column.field),
      ),
    },
  ].filter((group) => group.columns.length > 0);
}

type SeasonCategoryList = readonly string[] | undefined;
type NumericStatValue = string | number | null | undefined;
type PlayerStatCellValue = PlayerStatRow[
  | PlayerStatContextKey
  | PlayerStatCategoryKey];

/**
 * Normalizes season category.
 *
 * @param category - The category to use.
 * @returns The normalized season category.
 */
function normalizeSeasonCategory(
  category: string,
): PlayerStatCategoryKey | null {
  const value = findSeasonCategoryKey(category);
  return value && value in MATCHUP_CATEGORY_MAP
    ? (value as PlayerStatCategoryKey)
    : null;
}

/**
 * Checks whether player stat category key.
 *
 * @param field - The field to use.
 * @returns The resulting player stat category key.
 */
function isPlayerStatCategoryKey(
  field: MatchupCategoryConfig["field"],
): field is PlayerStatCategoryKey {
  return field in MATCHUP_CATEGORY_MAP;
}

/**
 * Resolves matchup categories.
 *
 * @param categories - The categories to use.
 * @returns The resolved matchup categories.
 */
export function resolveMatchupCategories(
  categories?: SeasonCategoryList,
): MatchupStatCategoryConfig[] {
  const normalized =
    categories?.map((category) => normalizeSeasonCategory(category)) ?? [];

  const resolved = normalized
    .filter((category): category is PlayerStatCategoryKey => Boolean(category))
    .map((category) => MATCHUP_CATEGORY_MAP[category])
    .filter((category): category is MatchupStatCategoryConfig =>
      Boolean(category),
    );

  return resolved.length > 0 ? resolved : FALLBACK_MATCHUP_CATEGORIES;
}

/**
 * Checks whether player stat field exists.
 *
 * @param players - The players to use.
 * @param key - The key to use for the operation.
 * @returns True when player stat field; otherwise false.
 */
function hasPlayerStatField(
  players: PlayerStatRow[],
  key: PlayerStatContextKey | PlayerStatCategoryKey,
): boolean {
  return players.some((player) => {
    const value = player[key];
    if (value === undefined || value === null) return false;
    if (typeof value === "string") return value.trim() !== "";
    return true;
  });
}

/**
 * Builds player stat columns.
 *
 * @returns The assembled player stat columns.
 */
export function buildPlayerStatColumns({
  players,
  categories,
}: {
  players: PlayerStatRow[];
  categories?: SeasonCategoryList;
}): PlayerStatColumn[] {
  const resolvedColumns: PlayerStatColumn[] = [...PLAYER_STAT_IDENTITY_COLUMNS];

  for (const column of PLAYER_STAT_CONTEXT_COLUMNS) {
    if (column.key === "GP" || hasPlayerStatField(players, column.key)) {
      resolvedColumns.push(column);
    }
  }

  for (const category of resolveMatchupCategories(categories)) {
    resolvedColumns.push(PLAYER_STAT_CATEGORY_COLUMNS[category.field]);
  }

  resolvedColumns.push(...PLAYER_STAT_TRAILING_COLUMNS);

  return resolvedColumns.filter((column, index, columns) => {
    return columns.findIndex((entry) => entry.key === column.key) === index;
  });
}

export const PLAYER_STAT_COLUMNS = buildPlayerStatColumns({
  players: [],
});

/**
 * Selects the season-scoring columns that deserve immediate space on a compact
 * matchup player card. The comprehensive disclosure still owns every column.
 */
export function getPlayerStatCardColumns(
  player: PlayerStatRow,
  columns: readonly PlayerStatColumn[],
  limit = 4,
): PlayerStatColumn[] {
  if (limit <= 0) return [];

  const eligibleKeys =
    String(player.posGroup) === "G"
      ? GOALIE_CARD_STAT_KEYS
      : SKATER_CARD_STAT_KEYS;

  return columns
    .filter(
      (column) =>
        eligibleKeys.has(column.key as PlayerStatCategoryKey) &&
        column.key in MATCHUP_CATEGORY_MAP,
    )
    .slice(0, limit);
}

/**
 * Converts input into stat number.
 *
 * @param value - The source value to process.
 * @returns The converted stat number.
 */
export function toStatNumber(value: NumericStatValue): number {
  const numericValue =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseFloat(value)
        : value == null
          ? 0
          : Number.NaN;
  return Number.isFinite(numericValue) ? numericValue : 0;
}

/**
 * Formats stat value for display.
 *
 * @param value - The source value to process.
 * @param precision - The precision to use.
 * @returns The formatted stat value.
 */
export function formatStatValue(
  value: NumericStatValue,
  precision?: number,
): string {
  const numericValue = toStatNumber(value);
  if (precision !== undefined) {
    return numericValue.toFixed(precision);
  }
  return Number.isInteger(numericValue)
    ? String(numericValue)
    : numericValue.toFixed(2);
}

/**
 * Resolves category winner.
 *
 * @param homeValue - The home value to use.
 * @param awayValue - The away value to use.
 * @param isInverse - The is inverse to use.
 * @returns The resolved category winner.
 */
export function resolveCategoryWinner(
  homeValue: number,
  awayValue: number,
  isInverse = false,
): "home" | "away" | "tie" {
  if (isInverse) {
    if (homeValue > 0 && awayValue > 0) {
      if (homeValue < awayValue) return "home";
      if (awayValue < homeValue) return "away";
    }
    return "tie";
  }

  if (homeValue > awayValue) return "home";
  if (awayValue > homeValue) return "away";
  return "tie";
}

/**
 * Determines whether win category happened.
 *
 * @param teamValue - The team value to use.
 * @param opponentValue - The opponent value to use.
 * @param isInverse - The is inverse to use.
 * @returns True when win category; otherwise false.
 */
export function didWinCategory(
  teamValue: number,
  opponentValue: number,
  isInverse = false,
): boolean {
  return resolveCategoryWinner(teamValue, opponentValue, isInverse) === "home";
}

/**
 * Returns stat cell class.
 *
 * @param won - The won to use.
 * @returns The requested stat cell class.
 */
export function getStatCellClass(won: boolean): string {
  return `py-1 text-center ${won ? "font-semibold" : "font-light text-gray-400"}`;
}

/**
 * Returns score cell class.
 *
 * @param won - The won to use.
 * @returns The requested score cell class.
 */
export function getScoreCellClass(won: boolean): string {
  return `justify-center py-1 text-center text-lg ${won ? "font-semibold" : "font-light text-gray-400"}`;
}

/**
 * Converts input into category number.
 *
 * @param stats - The stats to use.
 * @param category - The category to use.
 * @returns The converted category number.
 */
export function toCategoryNumber(
  stats: MatchupCategoryStats,
  category: MatchupCategoryConfig,
): number {
  if (!isPlayerStatCategoryKey(category.field)) return 0;
  return toStatNumber(stats[category.field]);
}

/**
 * Formats category value for display.
 *
 * @param stats - The stats to use.
 * @param category - The category to use.
 * @returns The formatted category value.
 */
export function formatCategoryValue(
  stats: MatchupCategoryStats,
  category: MatchupCategoryConfig,
): string {
  if (!isPlayerStatCategoryKey(category.field)) return "0";
  if (isMissingGoalieCategory(stats, category)) return "-";
  return formatStatValue(stats[category.field], category.precision);
}

function isMissingGoalieCategory(
  stats: MatchupCategoryStats,
  category: MatchupCategoryConfig,
): boolean {
  if (!isPlayerStatCategoryKey(category.field)) return false;
  if (!["W", "GA", "GAA", "SV", "SA", "SVP", "SO"].includes(category.field))
    return false;
  const value = stats[category.field];
  return value === null || value === undefined || value === "";
}

/**
 * Formats week range for display.
 *
 * @param startDate - The start date to use.
 * @param endDate - The end date to use.
 * @returns The formatted week range.
 */
export function formatWeekRange(
  startDate?: string | null,
  endDate?: string | null,
): string | null {
  if (!startDate || !endDate) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
  });

  return `${formatter.format(new Date(startDate))} - ${formatter.format(new Date(endDate))}`;
}

/**
 * Formats matchup player name for display.
 *
 * @param player - The player to use.
 * @returns The formatted matchup player name.
 */
export function formatMatchupPlayerName(player: PlayerStatRow): string {
  const fullName = player.fullName?.trim();
  if (fullName) {
    return fullName;
  }

  const fallbackName = [player.firstName, player.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  return fallbackName || "Unknown Player";
}

/**
 * Formats matchup player positions for display.
 *
 * @param player - The player to use.
 * @returns The formatted matchup player positions.
 */
export function formatMatchupPlayerPositions(player: PlayerStatRow): string {
  if (Array.isArray(player.nhlPos) && player.nhlPos.length > 0) {
    return displayPositions(player).join("/");
  }
  return String(player.posGroup ?? "-");
}

/**
 * Returns star players.
 *
 * @param players - The players to use.
 * @param teamLookup - The team lookup to use.
 * @returns The requested star players.
 */
export function getStarPlayers(
  players: PlayerStatRow[],
  teamLookup: Map<string, MatchupDetailsTeam>,
): StarPlayer[] {
  return players
    .filter((player) => {
      if (
        isVersionedRating(player.ratingVersion) &&
        playerWeekPerformanceRating(player) === null
      )
        return false;
      return (
        toStatNumber(player.GP) > 0 ||
        toStatNumber(player.G) > 0 ||
        toStatNumber(player.A) > 0 ||
        toStatNumber(player.W) > 0 ||
        toStatNumber(player.SV) > 0
      );
    })
    .sort((left, right) => {
      const ratingDelta =
        toStatNumber(right.Rating) - toStatNumber(left.Rating);
      if (ratingDelta !== 0) return ratingDelta;

      const pointsDelta = toStatNumber(right.P) - toStatNumber(left.P);
      if (pointsDelta !== 0) return pointsDelta;

      const winsDelta = toStatNumber(right.W) - toStatNumber(left.W);
      if (winsDelta !== 0) return winsDelta;

      const savesDelta = toStatNumber(right.SV) - toStatNumber(left.SV);
      if (savesDelta !== 0) return savesDelta;

      return formatMatchupPlayerName(left).localeCompare(
        formatMatchupPlayerName(right),
      );
    })
    .slice(0, 3)
    .map((player, index) => ({
      ...player,
      starRank: (index + 1) as 1 | 2 | 3,
      team: teamLookup.get(String(player.gshlTeamId)) ?? null,
      numericRating:
        playerWeekPerformanceRating(player) ??
        Math.min(100, Math.max(0, toStatNumber(player.Rating))),
    }));
}

/**
 * Renders player stat cell.
 *
 * @param player - The player to use.
 * @param key - The key to use for the operation.
 * @returns The rendered player stat cell.
 */
export function renderPlayerStatCell(
  player: PlayerStatRow,
  key: PlayerStatColumnKey,
): string {
  if (key === "player") {
    return formatMatchupPlayerName(player);
  }

  if (key === "pos") {
    return formatPlayerPositionList(
      displayPositions(player),
      String(player.posGroup ?? player.dailyPos ?? "-"),
    );
  }

  const category = normalizeSeasonCategory(key);
  const ineligibleCategories =
    player.posGroup === "G" ? SKATER_CARD_STAT_KEYS : GOALIE_CARD_STAT_KEYS;
  if (category && ineligibleCategories.has(category)) return "-";

  if (key === "GAA") {
    if (player[key] === null || player[key] === undefined || player[key] === "")
      return "-";
    return formatStatValue(player[key], 2);
  }

  if (key === "Rating" && isVersionedRating(player.ratingVersion)) {
    const rating = playerWeekPerformanceRating(player);
    return rating === null ? "-" : rating.toFixed(1);
  }
  if (key === "SVP" || key === "Rating") {
    if (
      key === "SVP" &&
      (player[key] === null || player[key] === undefined || player[key] === "")
    )
      return "-";
    return formatStatValue(player[key], 3);
  }

  const value: PlayerStatCellValue = player[key];
  if (
    PLAYER_STAT_TRAILING_COLUMNS.some((column) => column.key === key) &&
    (value == null || Number(value) === 0)
  ) {
    return "-";
  }
  if (value == null || value === "") {
    return NON_NUMERIC_PLAYER_STAT_KEYS.has(key) ? "-" : "0";
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return "-";
}

/**
 * Builds category results.
 *
 * @param homeTeamStats - The home team stats to use.
 * @param awayTeamStats - The away team stats to use.
 * @param matchupCategories - The matchup categories to use.
 * @returns The assembled category results.
 */
export function buildCategoryResults(
  homeTeamStats: MatchupCategoryStats,
  awayTeamStats: MatchupCategoryStats,
  matchupCategories: MatchupCategoryConfig[],
): CategoryResult[] {
  return matchupCategories.map((category) => {
    if (!isPlayerStatCategoryKey(category.field)) {
      return {
        key: String(category.field),
        label: category.label,
        homeValue: "0",
        awayValue: "0",
        winner: "tie",
      };
    }

    const homeValue = toStatNumber(homeTeamStats[category.field]);
    const awayValue = toStatNumber(awayTeamStats[category.field]);
    const homeMissing = isMissingGoalieCategory(homeTeamStats, category);
    const awayMissing = isMissingGoalieCategory(awayTeamStats, category);
    return {
      key: String(category.field),
      label: category.label,
      homeValue: formatCategoryValue(homeTeamStats, category),
      awayValue: formatCategoryValue(awayTeamStats, category),
      winner:
        homeMissing || awayMissing
          ? homeMissing === awayMissing
            ? "tie"
            : homeMissing
              ? "away"
              : "home"
          : resolveCategoryWinner(homeValue, awayValue, category.isInverse),
    };
  });
}

export function playerTableValue(
  player: PlayerStatRow,
  key: PlayerStatColumn["key"],
) {
  const value = renderPlayerStatCell(player, key);
  return value === "-" ? "" : value;
}

export function periodControlClass(selected: boolean) {
  return `min-h-10 rounded-md border border-slate-300 px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${selected ? "bg-slate-900 text-white" : "bg-white text-slate-700"}`;
}

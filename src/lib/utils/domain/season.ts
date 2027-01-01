import { leagueDay } from "../core/league-day";
import type {
  OffseasonWindow,
  Season,
  SeasonSummary,
  TeamSeasonStatLine,
  Week,
} from "@gshl-types";
import { coerceDate, getSeasonString } from "../core/date";
import { formatRecord } from "../core/format";
import { isFantasySeason, selectSeasonScope } from "./season-scope";

type SeasonDateInput = Date | string | number | null | undefined;

export const SEASON_PICKER_ADVANCE_DAYS = 15;

/**
 * Parses a season's date-only field.
 *
 * @param value - The source value to process.
 * @returns The coerced date.
 */
function parseSeasonDateOnly(value: SeasonDateInput): Date | null {
  return coerceDate({ value, mode: "date-only" });
}

type SeasonDateField = "endDate" | "startDate";
type SeasonSearchMode = "after" | "before" | "current";

type FindSeasonByTimingOptions = {
  dateField?: SeasonDateField;
  inclusive?: boolean;
  mode: SeasonSearchMode;
  referenceDate?: Date;
  sort?: "asc" | "desc";
};

type ResolveSeasonOptions = {
  referenceDate?: Date;
  strategy?: "contractDefault" | "default";
};

/**
 * Returns season date value.
 *
 * @param season - The season to use.
 * @param dateField - The date field to use.
 * @returns The requested season date value.
 */
function getSeasonDateValue(
  season: Season,
  dateField: SeasonDateField,
): number | null {
  return parseSeasonDateOnly(season[dateField])?.getTime() ?? null;
}

/**
 * Returns missing date sort value.
 *
 * @param direction - The direction to apply.
 * @returns The requested missing date sort value.
 */
function getMissingDateSortValue(direction: "asc" | "desc"): number {
  return direction === "asc"
    ? Number.POSITIVE_INFINITY
    : Number.NEGATIVE_INFINITY;
}

/**
 * Compare season dates.
 *
 * @param dateField - The date field to use.
 * @param direction - The direction to apply.
 */
function compareSeasonDates(
  dateField: SeasonDateField,
  direction: "asc" | "desc",
) {
  const missingValue = getMissingDateSortValue(direction);
  return (left: Season, right: Season) => {
    const leftTime = getSeasonDateValue(left, dateField) ?? missingValue;
    const rightTime = getSeasonDateValue(right, dateField) ?? missingValue;
    return direction === "asc" ? leftTime - rightTime : rightTime - leftTime;
  };
}

/**
 * Checks whether within season.
 *
 * @param season - The season to use.
 * @param reference - The reference to use.
 * @returns True when within season; otherwise false.
 */
function isWithinSeason(season: Season, reference: Date): boolean {
  const start = parseSeasonDateOnly(season.startDate);
  const end = parseSeasonDateOnly(season.endDate);
  if (!start || !end) return false;

  const refTime = Date.parse(leagueDay(reference));
  return start.getTime() <= refTime && refTime <= end.getTime();
}

/**
 * Finds season by timing.
 *
 * @param seasons - The seasons to use.
 * @param options - Configuration options for the operation.
 * @returns The matching season by timing, if one exists.
 */
function findSeasonByTiming(
  seasons: Season[] | undefined,
  options: FindSeasonByTimingOptions,
): Season | undefined {
  if (!seasons?.length) return undefined;
  seasons = selectSeasonScope(seasons);

  const {
    dateField = "startDate",
    inclusive = true,
    mode,
    referenceDate = new Date(),
    sort = mode === "after" ? "asc" : "desc",
  } = options;

  if (mode === "current") {
    return seasons.find((season) => isWithinSeason(season, referenceDate));
  }

  const referenceTime = Date.parse(leagueDay(referenceDate));
  return seasons
    .filter((season) => {
      const time = getSeasonDateValue(season, dateField);
      if (time === null) return false;

      if (mode === "after") {
        return inclusive ? time >= referenceTime : time > referenceTime;
      }

      return inclusive ? time <= referenceTime : time < referenceTime;
    })
    .sort(compareSeasonDates(dateField, sort))[0];
}

/**
 * Resolves season.
 *
 * @param seasons - The seasons to use.
 * @param options - Configuration options for the operation.
 * @returns The resolved season.
 */
function resolveSeason(
  seasons: Season[] | undefined,
  options: ResolveSeasonOptions = {},
): Season | undefined {
  if (!seasons?.length) return undefined;
  seasons = selectSeasonScope(seasons);
  if (!seasons.length) return undefined;

  const { referenceDate = new Date(), strategy = "default" } = options;
  const currentSeason = findSeasonByTiming(seasons, {
    mode: "current",
    referenceDate,
  });
  const upcomingSeason = findSeasonByTiming(seasons, {
    dateField: "startDate",
    inclusive: false,
    mode: "after",
    referenceDate,
  });
  const mostRecentSeason = findSeasonByTiming(seasons, {
    dateField: "startDate",
    mode: "before",
    referenceDate,
  });

  if (strategy === "contractDefault") {
    return (
      currentSeason ??
      upcomingSeason ??
      deriveProjectedNextSeason(mostRecentSeason) ??
      findClosestAdjacentSeason(seasons, referenceDate) ??
      seasons[0]
    );
  }

  return (
    currentSeason ??
    findClosestAdjacentSeason(seasons, referenceDate) ??
    seasons[0]
  );
}

/**
 * Finds current season.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The matching current season, if one exists.
 */
export function findCurrentSeason(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  return findSeasonByTiming(seasons, {
    mode: "current",
    referenceDate,
  });
}

/**
 * Finds upcoming season.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The matching upcoming season, if one exists.
 */
export function findUpcomingSeason(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  return findSeasonByTiming(seasons, {
    dateField: "startDate",
    inclusive: false,
    mode: "after",
    referenceDate,
  });
}

/**
 * Finds most recent season.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The matching most recent season, if one exists.
 */
export function findMostRecentSeason(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  return findSeasonByTiming(seasons, {
    dateField: "startDate",
    mode: "before",
    referenceDate,
  });
}

/**
 * Finds offseason window.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The matching offseason window, if one exists.
 */
export function findOffseasonWindow(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): OffseasonWindow | undefined {
  if (!seasons?.length) return undefined;

  const endedSeason = findSeasonByTiming(seasons, {
    dateField: "endDate",
    inclusive: false,
    mode: "before",
    referenceDate,
  });
  const upcomingSeason =
    findUpcomingSeason(seasons, referenceDate) ??
    deriveProjectedNextSeason(endedSeason);

  if (!endedSeason || !upcomingSeason) {
    return undefined;
  }

  return {
    endedSeason,
    upcomingSeason,
  };
}

/** Mock drafts run after the latest season's playoffs until the next draft. */
export function findMockDraftSeason(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  const latestSeason = findMostRecentSeason(seasons, referenceDate);
  if (!latestSeason) return undefined;
  const endedAt = parseSeasonDateOnly(latestSeason.endDate);
  const today = leagueDay(referenceDate);
  if (!endedAt || today <= endedAt.toISOString().slice(0, 10)) return undefined;
  const upcomingSeason = [...(seasons ?? [])]
    .filter(isFantasySeason)
    .filter((season) => Number(season.year) > Number(latestSeason.year))
    .sort((a, b) => Number(a.year) - Number(b.year))[0];
  const draftStart = coerceDate({ value: upcomingSeason?.draftStartAt });
  return draftStart && referenceDate.getTime() < draftStart.getTime()
    ? upcomingSeason
    : undefined;
}

/**
 * Checks whether between seasons.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns True when between seasons; otherwise false.
 */
export function isBetweenSeasons(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): boolean {
  const offseasonWindow = findOffseasonWindow(seasons, referenceDate);
  if (!offseasonWindow) {
    return false;
  }

  const endedAt = parseSeasonDateOnly(offseasonWindow.endedSeason.endDate);
  const startsAt = parseSeasonDateOnly(
    offseasonWindow.upcomingSeason.startDate,
  );
  if (!endedAt || !startsAt) {
    return false;
  }

  const currentTime = Date.parse(leagueDay(referenceDate));
  return endedAt.getTime() < currentTime && currentTime < startsAt.getTime();
}

/**
 * Finds closest adjacent season.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The matching closest adjacent season, if one exists.
 */
function findClosestAdjacentSeason(
  seasons: Season[],
  referenceDate: Date,
): Season | undefined {
  const refTime = Date.parse(leagueDay(referenceDate));

  const mostRecent = findMostRecentSeason(seasons, referenceDate);
  const upcoming = findUpcomingSeason(seasons, referenceDate);

  if (!mostRecent && !upcoming) return undefined;
  if (!mostRecent) return upcoming;
  if (!upcoming) return mostRecent;

  const recentEnd = parseSeasonDateOnly(mostRecent.endDate);
  const upcomingStart = parseSeasonDateOnly(upcoming.startDate);

  const distanceToRecent = recentEnd
    ? Math.abs(refTime - recentEnd.getTime())
    : Number.POSITIVE_INFINITY;
  const distanceToUpcoming = upcomingStart
    ? Math.abs(upcomingStart.getTime() - refTime)
    : Number.POSITIVE_INFINITY;

  return distanceToUpcoming < distanceToRecent ? upcoming : mostRecent;
}

/**
 * Resolves default season.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The resolved default season.
 */
export function resolveDefaultSeason(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  return resolveSeason(seasons, { referenceDate, strategy: "default" });
}

/**
 * Derives projected next season.
 *
 * @param season - The season to use.
 * @returns The derived projected next season.
 */
function deriveProjectedNextSeason(
  season: Season | undefined,
): Season | undefined {
  if (!season) return undefined;

  const nextSeasonEndYear = Number(season.year) + 1;
  const nextSeasonId = Number.isFinite(Number(season.id))
    ? String(Number(season.id) + 1)
    : season.id;
  /**
   * Shifts year.
   *
   * @param value - The source value to process.
   */
  const shiftYear = (value: string) => {
    const parsed = parseSeasonDateOnly(value);
    if (!parsed) return value;

    const shifted = new Date(parsed);
    shifted.setFullYear(shifted.getFullYear() + 1);
    return shifted.toISOString().split("T")[0] ?? value;
  };

  return {
    ...season,
    id: nextSeasonId,
    year: nextSeasonEndYear,
    name: getSeasonString(Number(season.year)),
    startDate: shiftYear(season.startDate),
    endDate: shiftYear(season.endDate),
    signingEndDate: shiftYear(season.signingEndDate),
    isActive: false,
  };
}

/**
 * Resolves contract default season.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The reference date to use.
 * @returns The resolved contract default season.
 */
export function resolveContractDefaultSeason(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): Season | undefined {
  return resolveSeason(seasons, {
    referenceDate,
    strategy: "contractDefault",
  });
}

/**
 * Finds season by id.
 *
 * @param seasons - The seasons to use.
 * @param seasonId - The season id to use.
 * @returns The matching season by id, if one exists.
 */
export function findSeasonById(
  seasons: Season[] | undefined,
  seasonId: string | number | null | undefined,
): Season | undefined {
  const target = String(seasonId ?? "");
  // An empty id would otherwise match every season without a legacy id.
  if (!seasons?.length || !target) return undefined;
  return seasons.find(
    (season) =>
      (isFantasySeason(season) && String(season.id) === target) ||
      String(season.legacyId ?? "") === target,
  );
}

/**
 * Checks whether legacy tie rules applies.
 *
 * @param season - The season to use.
 * @returns True when legacy tie rules; otherwise false.
 */
export function usesLegacyTieRules(
  season: Pick<Season, "usesLegacyTies"> | null | undefined,
): boolean {
  return season?.usesLegacyTies === true;
}

/**
 * Calculates standings points.
 *
 * @param stats - The stats to use.
 * @param season - The season to use.
 * @returns The calculated standings points.
 */
export function calculateStandingsPoints(
  stats:
    | Partial<Pick<TeamSeasonStatLine, "teamW" | "teamHW" | "teamHL" | "teamT">>
    | null
    | undefined,
  season: Pick<Season, "usesLegacyTies"> | null | undefined,
): number {
  const wins = Number(stats?.teamW ?? 0);
  const homeWins = Number(stats?.teamHW ?? 0);
  const homeLosses = Number(stats?.teamHL ?? 0);
  const ties = Number(stats?.teamT ?? 0);

  if (usesLegacyTieRules(season)) {
    return wins * 2 + ties;
  }

  return (wins - homeWins) * 3 + homeWins * 2 + homeLosses;
}

/**
 * Formats standings record for display.
 *
 * @param stats - The stats to use.
 * @param season - The season to use.
 * @returns The formatted standings record.
 */
export function formatStandingsRecord(
  stats:
    | Pick<TeamSeasonStatLine, "teamW" | "teamL" | "teamT">
    | null
    | undefined,
  season: Pick<Season, "usesLegacyTies"> | null | undefined,
): string {
  return formatRecord(
    Number(stats?.teamW ?? 0),
    Number(stats?.teamL ?? 0),
    usesLegacyTieRules(season) ? Number(stats?.teamT ?? 0) : 0,
  );
}

/**
 * Converts input into season summary.
 *
 * @param season - The season to use.
 * @returns The converted season summary.
 */
export function toSeasonSummary(
  season: Season | undefined | null,
): SeasonSummary | undefined {
  if (!season) return undefined;

  return {
    id: String(season.id),
    name: season.name,
    year: season.year,
  };
}

/**
 * Formats a season label as its four-digit end year (e.g. "2026-27" -> "2027").
 */
export function formatSeasonEndYear(
  season: Pick<SeasonSummary, "name" | "year">,
): string {
  const trimmed = season.name.trim();
  const shortSpan = /^(\d{4})\s*[-–/]\s*(\d{2})$/.exec(trimmed);
  if (shortSpan) {
    return String(Number(shortSpan[1]) + 1);
  }
  const fullSpan = /^(\d{4})\s*[-–/]\s*(\d{4})$/.exec(trimmed);
  if (fullSpan?.[2]) {
    return fullSpan[2];
  }
  return String(season.year);
}

/**
 * Checks whether a season may be selected from season navigation.
 *
 * Season zero is a sentinel and is never selectable. Future seasons become
 * selectable once active, once their draft starts, or within 15 days of opening.
 */
export function isSeasonPickable(
  season: Season,
  referenceDate: Date = new Date(),
): boolean {
  if (!isFantasySeason(season)) return false;
  const identifiers = [season.id, season.legacyId]
    .filter((identifier): identifier is string => identifier != null)
    .map((identifier) => identifier.trim())
    .filter(Boolean);
  const isSeasonZero = identifiers.some((identifier) => {
    const numericIdentifier = Number(identifier);
    return Number.isFinite(numericIdentifier) && numericIdentifier === 0;
  });
  if (isSeasonZero) return false;

  if (season.isActive) return true;
  const draftStart = coerceDate({ value: season.draftStartAt });
  if (draftStart && draftStart.getTime() <= referenceDate.getTime())
    return true;

  const startDate = parseSeasonDateOnly(season.startDate);
  if (!startDate) return false;

  const latestPickableStart = new Date(leagueDay(referenceDate));
  latestPickableStart.setUTCDate(
    latestPickableStart.getUTCDate() + SEASON_PICKER_ADVANCE_DAYS,
  );

  return startDate.getTime() <= latestPickableStart.getTime();
}

/**
 * Builds season summaries.
 *
 * @param seasons - The seasons to use.
 * @param referenceDate - The date used to determine future-season eligibility.
 * @returns The assembled season summaries.
 */
export function buildSeasonSummaries(
  seasons: Season[] | undefined,
  referenceDate: Date = new Date(),
): SeasonSummary[] {
  if (!seasons?.length) return [];

  return seasons
    .filter((season) => isSeasonPickable(season, referenceDate))
    .map((season) => toSeasonSummary(season))
    .filter((summary): summary is SeasonSummary => Boolean(summary));
}

/**
 * Find the week that contains the given reference date.
 * Weeks are identified by their startDate and endDate range.
 *
 * @param weeks - Array of Week objects to search
 * @param referenceDate - The date to find the week for (defaults to now)
 * @param seasonId - Optional season ID to filter weeks by
 * @returns The Week containing the reference date, or undefined if not found
 */
export function findWeekByDate(
  weeks: Week[] | undefined,
  referenceDate: Date = new Date(),
  seasonId?: string,
): Week | undefined {
  if (!weeks?.length) return undefined;

  // Filter by seasonId if provided
  const filteredWeeks = seasonId
    ? weeks.filter((week) => String(week.seasonId) === String(seasonId))
    : weeks;

  // Normalize reference date to start of day in UTC to avoid timezone issues
  const refDateStr = leagueDay(referenceDate);
  const normalizedRef = new Date(refDateStr + "T00:00:00.000Z");
  const refTime = normalizedRef.getTime();

  const matchedWeek = filteredWeeks.find((week) => {
    const start = parseSeasonDateOnly(week.startDate);
    const end = parseSeasonDateOnly(week.endDate);

    if (!start || !end) return false;

    // Normalize start and end dates to start of day in UTC
    const startDateStr = start.toISOString().split("T")[0]!;
    const normalizedStart = new Date(startDateStr + "T00:00:00.000Z");

    const endDateStr = end.toISOString().split("T")[0]!;
    const normalizedEnd = new Date(endDateStr + "T00:00:00.000Z");

    return (
      normalizedStart.getTime() <= refTime && refTime <= normalizedEnd.getTime()
    );
  });

  return matchedWeek;
}

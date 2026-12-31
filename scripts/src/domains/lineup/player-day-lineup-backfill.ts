import { lineupRanges, planLineupBackfill } from "./backfill-plan";
import { lineupBuilder } from "../../runtime/lineup-builder";
import type { DatabaseRecord } from "@gshl-lib/data/records";
import { convexReader } from "@gshl-lib/data/reader";
import {
  fetchPlayerDayDate,
  fetchSeasonModel,
  patchPlayerDays,
} from "@gshl-lib/data/convex-store";
import { normalizeDateOnlyValue } from "@gshl-lib/utils/core/date";

export type PlayerDayLineupBackfillOptions = {
  seasonId: string;
  apply: boolean;
  logToConsole: boolean;
  weekIds: string[];
  weekNums: string[];
  teamIds: string[];
  startDate?: string;
  endDate?: string;
  applyLtAutoLineups: boolean;
};

export type PlayerDayLineupBackfillSummary = {
  seasonId: string;
  apply: boolean;
  weekIds: string[];
  weekNums: string[];
  teamIds: string[];
  startDate: string | null;
  endDate: string | null;
  applyLtAutoLineups: boolean;
  scannedRows: number;
  scannedGroups: number;
  changedRows: number;
  updatedRows: number;
  skippedPendingGroups: number;
  dryRun: boolean;
};

type MatchupRecord = DatabaseRecord;
type WeekRecord = DatabaseRecord;

function toTrimmedString(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeDateKey(value: unknown): string {
  return normalizeDateOnlyValue(value) ?? "";
}

function normalizeOptionalDate(value: unknown): string | undefined {
  const normalized = normalizeDateKey(value);
  if (value && !normalized)
    throw Error("Invalid lineup date: " + String(value));
  return normalized || undefined;
}

function recordMatchesId(record: DatabaseRecord, requestedId: string): boolean {
  return [record.id, record.legacyId].some(
    (value) => toTrimmedString(value) === requestedId,
  );
}

function resolveIds(
  records: DatabaseRecord[],
  requestedIds: string[],
  label: string,
): string[] {
  const resolved = requestedIds.map((requestedId) => {
    const record = records.find((row) => recordMatchesId(row, requestedId));
    const id = toTrimmedString(record?.id);
    if (!id) {
      throw new Error(
        `[lineup:update-all] ${label} ${requestedId} was not found in Convex.`,
      );
    }
    return id;
  });
  return Array.from(new Set(resolved));
}

function buildWeekIdAllowList(
  seasonId: string,
  weeks: WeekRecord[],
  weekIds: string[],
  weekNums: string[],
): Set<string> | null {
  if (weekIds.length > 0) {
    return new Set(weekIds.map(toTrimmedString).filter(Boolean));
  }

  if (weekNums.length === 0) {
    return null;
  }

  const targetWeekNums = new Set(weekNums.map(toTrimmedString).filter(Boolean));
  const allowList = new Set<string>();
  for (const week of weeks) {
    if (toTrimmedString(week.seasonId) !== seasonId) continue;
    const weekNum = toTrimmedString(week.weekNum);
    const weekId = toTrimmedString(week.id);
    if (!weekNum || !weekId || !targetWeekNums.has(weekNum)) continue;
    allowList.add(weekId);
  }

  return allowList;
}

function shouldIncludeRow(
  row: DatabaseRecord,
  options: PlayerDayLineupBackfillOptions,
  weekIdAllowList: Set<string> | null,
): boolean {
  if (toTrimmedString(row.seasonId) !== options.seasonId) return false;

  const normalizedDate = normalizeDateKey(row.date);
  if (!normalizedDate) return false;

  if (weekIdAllowList) {
    const weekId = toTrimmedString(row.weekId);
    if (!weekId || !weekIdAllowList.has(weekId)) return false;
  }

  if (options.teamIds.length > 0) {
    const teamId = toTrimmedString(row.gshlTeamId);
    if (!options.teamIds.includes(teamId)) return false;
  }

  if (options.startDate && normalizedDate < options.startDate) return false;
  if (options.endDate && normalizedDate > options.endDate) return false;

  return true;
}

function logLineupBackfill(
  options: Pick<PlayerDayLineupBackfillOptions, "logToConsole">,
  message: string,
): void {
  if (options.logToConsole) {
    console.log(`[lineup:update-all] ${message}`);
  }
}

export function parsePlayerDayLineupBackfillOptions(
  args: string[],
): PlayerDayLineupBackfillOptions {
  const readArg = (flag: string): string => {
    const index = args.indexOf(flag);
    return index >= 0 ? String(args[index + 1] ?? "").trim() : "";
  };
  const hasFlag = (flag: string): boolean => args.includes(flag);
  const parseCsv = (value: string): string[] =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);

  if (hasFlag("--help")) {
    console.log(
      [
        "Usage:",
        "  npm run lineup:update-all -- --season-id <id>",
        "  npm run lineup:update-all -- --season-id <id> --week-num 22 --team-id 108 --apply",
        "",
        "Options:",
        "  --season-id <id>          Required season id.",
        "  --week-ids <list>         Optional comma-separated week ids.",
        "  --week-nums <list>        Optional comma-separated week numbers.",
        "  --team-ids <list>         Optional comma-separated team ids.",
        "  --start-date <date>       Optional YYYY-MM-DD date filter.",
        "  --end-date <date>         Optional YYYY-MM-DD date filter.",
        "  --apply-lt-auto-lineups   Optional LT mode to persist dailyPos=bestPos.",
        "  --apply                   Write updates to Convex. Omit for dry-run.",
        "  --log <true|false>        Enable or disable console logging. Default: true.",
      ].join("\n"),
    );
    process.exit(0);
  }

  const seasonId = readArg("--season-id") || readArg("--seasonId");
  if (!seasonId) {
    throw new Error("[lineup:update-all] --season-id is required.");
  }

  const startDate = normalizeOptionalDate(readArg("--start-date"));
  const endDate = normalizeOptionalDate(readArg("--end-date"));
  if (startDate && endDate && startDate > endDate) {
    throw new Error(
      "[lineup:update-all] --start-date cannot be after --end-date.",
    );
  }

  const weekIds = parseCsv(
    readArg("--week-ids") || readArg("--week-id") || readArg("--weekIds"),
  );
  const weekNums = parseCsv(
    readArg("--week-nums") || readArg("--week-num") || readArg("--weekNums"),
  );
  if ((startDate || endDate) && (weekIds.length > 0 || weekNums.length > 0)) {
    throw new Error(
      "[lineup:update-all] Date filters cannot be combined with week filters.",
    );
  }

  const logRaw = readArg("--log");
  const logToConsole = logRaw === "" ? true : logRaw.toLowerCase() !== "false";

  return {
    seasonId,
    apply: hasFlag("--apply"),
    logToConsole,
    weekIds,
    weekNums,
    teamIds: parseCsv(
      readArg("--team-ids") || readArg("--team-id") || readArg("--teamIds"),
    ),
    startDate,
    endDate,
    applyLtAutoLineups: hasFlag("--apply-lt-auto-lineups"),
  };
}

export async function runPlayerDayLineupBackfill(
  options: PlayerDayLineupBackfillOptions,
): Promise<PlayerDayLineupBackfillSummary> {
  const seasons = await convexReader.fetchModel<DatabaseRecord>("Season");
  const resolvedSeasonId = resolveIds(
    seasons,
    [options.seasonId],
    "Season",
  )[0]!;
  const [weeks, matchups, teams] = await Promise.all([
    options.weekIds.length || options.weekNums.length
      ? fetchSeasonModel<WeekRecord>("Week", resolvedSeasonId)
      : [],
    options.applyLtAutoLineups
      ? fetchSeasonModel<MatchupRecord>("Matchup", resolvedSeasonId)
      : [],
    options.teamIds.length
      ? fetchSeasonModel<DatabaseRecord>("Team", resolvedSeasonId)
      : [],
  ]);
  const resolvedWeekIds = resolveIds(weeks, options.weekIds, "Week");
  const resolvedTeamIds = resolveIds(teams, options.teamIds, "Team");
  const resolvedOptions: PlayerDayLineupBackfillOptions = {
    ...options,
    seasonId: resolvedSeasonId,
    weekIds: resolvedWeekIds,
    teamIds: resolvedTeamIds,
  };
  const seasonRow = seasons.find(
    (row) => toTrimmedString(row.id) === resolvedSeasonId,
  );
  const lineupSlots = lineupBuilder.buildLineupStructureFromRosterSpots(
    Array.isArray(seasonRow?.rosterSpots) ? seasonRow.rosterSpots : [],
  );

  const weekIdAllowList = buildWeekIdAllowList(
    resolvedSeasonId,
    weeks,
    resolvedWeekIds,
    options.weekNums,
  );
  const scopedWeekIds = weekIdAllowList ? Array.from(weekIdAllowList) : [];
  if (
    (resolvedWeekIds.length > 0 || options.weekNums.length > 0) &&
    scopedWeekIds.length === 0
  ) {
    throw new Error(
      "[lineup:update-all] No weeks matched the requested scope.",
    );
  }
  const seasonRowsForSeason: DatabaseRecord[] = [];
  for (const { from, to } of lineupRanges(
    weeks,
    weekIdAllowList,
    options.startDate,
    options.endDate,
  )) {
    for (const teamId of resolvedTeamIds.length
      ? resolvedTeamIds
      : [undefined]) {
      const rows = await fetchPlayerDayDate<DatabaseRecord>(
        resolvedSeasonId,
        from,
        { through: to, teamId, projection: "lineup" },
      );
      for (const row of rows) seasonRowsForSeason.push(row);
    }
  }
  const targetRows = seasonRowsForSeason.filter((row) =>
    shouldIncludeRow(row, resolvedOptions, weekIdAllowList),
  );

  logLineupBackfill(
    options,
    `Loaded ${seasonRowsForSeason.length} scoped PlayerDay rows for season ${resolvedSeasonId}; ${targetRows.length} match the requested filters.`,
  );

  const { patches, scannedGroups, skippedPendingGroups } = planLineupBackfill(
    targetRows,
    seasonRowsForSeason,
    lineupSlots,
    options.applyLtAutoLineups ? matchups : [],
  );
  if (options.apply && patches.length)
    await patchPlayerDays(resolvedSeasonId, patches, {
      source: "backfill",
      originals: targetRows,
    });
  return {
    seasonId: resolvedSeasonId,
    apply: options.apply,
    weekIds: resolvedWeekIds,
    weekNums: options.weekNums,
    teamIds: resolvedTeamIds,
    startDate: options.startDate ?? null,
    endDate: options.endDate ?? null,
    applyLtAutoLineups: options.applyLtAutoLineups,
    scannedRows: targetRows.length,
    scannedGroups,
    skippedPendingGroups,
    changedRows: patches.length,
    updatedRows: options.apply ? patches.length : 0,
    dryRun: !options.apply,
  };
}

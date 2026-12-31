import { missingPlayedRating } from "../../../../src/lib/utils/domain/lineup-accounting";
import type { DatabaseRecord } from "@gshl-lib/data/records";

import {
  fetchModel,
  fetchSeasonModel,
  fetchLineupDays,
  patchLineupDays,
} from "@gshl-lib/data/convex-store";
import {
  applyPlayerDayDerivedColumns,
  getPreviousDateKey,
} from "@gshl-lib/stats/player-day-flags";
import { normalizeDateOnlyValue } from "@gshl-lib/utils/core/date";
import { getLineupBuilder } from "@gshl-lib/lineup/lineup-builder";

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
  repairedGroups: number;
  skippedGroups: number;
  dryRun: boolean;
};

type MatchupRecord = DatabaseRecord;
type WeekRecord = DatabaseRecord;

const LT_GAME_TYPE = "LT";
function toTrimmedString(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeDateKey(value: unknown): string {
  return normalizeDateOnlyValue(value) ?? "";
}

function normalizeOptionalDate(value: unknown): string | undefined {
  const normalized = normalizeDateKey(value);
  if (value && !normalized) throw Error("Invalid lineup date filter");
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
        `[lineup:update-all] ${label} ${requestedId} was not found in production Convex.`,
      );
    }
    return id;
  });
  return Array.from(new Set(resolved));
}

function getGroupKey(row: DatabaseRecord): string {
  return [normalizeDateKey(row.date), toTrimmedString(row.gshlTeamId)].join(
    "|",
  );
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

function getMatchupGameTypeForTeamWeek(
  matchups: MatchupRecord[],
  teamId: string,
  weekId: string,
): string {
  for (const matchup of matchups) {
    if (toTrimmedString(matchup.weekId) !== weekId) continue;
    const homeTeamId = toTrimmedString(matchup.homeTeamId);
    const awayTeamId = toTrimmedString(matchup.awayTeamId);
    if (homeTeamId !== teamId && awayTeamId !== teamId) continue;
    return toTrimmedString(matchup.gameType);
  }
  return "";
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
  const seasons = await fetchModel<DatabaseRecord>("Season", {
    fields: ["legacyId", "rosterSpots", "nhlOnly"],
  });
  const resolvedSeasonId = resolveIds(
    seasons,
    [options.seasonId],
    "Season",
  )[0]!;
  const [weeks, teams, seasonMatchups, lineupBuilder] = await Promise.all([
    options.weekIds.length || options.weekNums.length
      ? fetchSeasonModel<WeekRecord>("Week", resolvedSeasonId)
      : [],
    options.teamIds.length
      ? fetchSeasonModel<DatabaseRecord>("Team", resolvedSeasonId)
      : [],
    options.applyLtAutoLineups
      ? fetchSeasonModel<MatchupRecord>("Matchup", resolvedSeasonId)
      : [],
    getLineupBuilder(),
  ]);
  const resolvedWeekIds = resolveIds(weeks, options.weekIds, "Week");
  const resolvedTeamIds = resolveIds(teams, options.teamIds, "Team");
  const spots = seasons.find((s) => s.id === resolvedSeasonId)?.rosterSpots;
  const lineupSlots = lineupBuilder.buildLineupStructureFromRosterSpots(
    Array.isArray(spots) ? spots : [],
  );
  if (!lineupSlots.length) throw Error("Missing season lineup slots");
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
  const targetRows: DatabaseRecord[] = [];
  const scope = {
    seasonId: resolvedSeasonId,
    start: options.startDate,
    end: options.endDate,
  };
  const dateScope = !!(scope.start || scope.end);
  for (const weekId of scopedWeekIds.length ? scopedWeekIds : [undefined]) {
    for (const teamId of resolvedTeamIds.length && !dateScope
      ? resolvedTeamIds
      : [undefined]) {
      const rows = await fetchLineupDays({
        ...scope,
        weekId,
        teamId,
        teamIds: dateScope ? resolvedTeamIds : undefined,
      });
      for (const row of rows)
        if (
          !resolvedTeamIds.length ||
          resolvedTeamIds.includes(String(row.gshlTeamId))
        )
          targetRows.push(row);
    }
  }
  const seasonRowsForSeason = [...targetRows];
  if (weekIdAllowList || scope.start) {
    const dates = new Set(targetRows.map((r) => normalizeDateKey(r.date)));
    for (const date of dates) {
      const prior = getPreviousDateKey(date);
      if (!prior || dates.has(prior)) continue;
      const context = await fetchLineupDays({
        seasonId: resolvedSeasonId,
        start: prior,
        end: prior,
        teamIds: resolvedTeamIds,
        presenceOnly: true,
      });
      seasonRowsForSeason.push(
        ...context.filter(
          (row) =>
            !resolvedTeamIds.length ||
            resolvedTeamIds.includes(String(row.gshlTeamId)),
        ),
      );
    }
  }
  logLineupBackfill(
    options,
    `Loaded ${seasonRowsForSeason.length} scoped PlayerDay rows for season ${resolvedSeasonId}; ${targetRows.length} match the requested filters.`,
  );

  const groups = new Map<string, DatabaseRecord[]>();
  for (const row of targetRows) {
    const key = getGroupKey(row);
    if (!key || key.startsWith("|")) continue;
    const bucket = groups.get(key) ?? [];
    bucket.push(row);
    groups.set(key, bucket);
  }

  const originals = new Map(targetRows.map((row) => [row.id, row]));
  const optimized: DatabaseRecord[] = [];
  const automatic = new Set<unknown>();
  let skippedGroups = 0;
  for (const players of groups.values()) {
    if (
      players.some(
        (r) => r.lineupAccountingFinalized === false || missingPlayedRating(r),
      )
    ) {
      skippedGroups++;
      continue;
    }
    // Infeasible recorded starts abort planning before any write.
    const rows = lineupBuilder.optimizeLineup(players, lineupSlots);
    if (
      options.applyLtAutoLineups &&
      getMatchupGameTypeForTeamWeek(
        seasonMatchups,
        String(rows[0]!.gshlTeamId),
        String(rows[0]!.weekId),
      ) === LT_GAME_TYPE
    ) {
      for (const row of rows) {
        row.dailyPos = row.fullPos = row.bestPos;
        row.GS = row.bestPos === "BN" ? "" : "1";
        automatic.add(row.id);
      }
    }
    optimized.push(...rows);
  }
  applyPlayerDayDerivedColumns(optimized, seasonRowsForSeason);
  const changedRows = optimized.flatMap((row) => {
    const expected = originals.get(row.id);
    if (!expected) throw Error("Missing original player day");
    const patch: DatabaseRecord = {
      bestPos: row.bestPos,
      fullPos: row.fullPos,
      ADD: row.ADD,
      MS: row.MS,
      BS: row.BS,
    };
    if (automatic.has(row.id))
      Object.assign(patch, { dailyPos: row.dailyPos, GS: row.GS });
    return Object.keys(patch).some(
      (key) => toTrimmedString(expected[key]) !== toTrimmedString(patch[key]),
    )
      ? [{ expected, patch }]
      : [];
  });
  const updatedRows = options.apply ? await patchLineupDays(changedRows) : 0;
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
    scannedGroups: groups.size,
    changedRows: changedRows.length,
    updatedRows,
    repairedGroups: 0,
    skippedGroups,
    dryRun: !options.apply,
  };
}

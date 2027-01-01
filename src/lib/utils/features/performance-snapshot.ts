import type {
  PerformanceFilters,
  PerformanceKind,
  PerformanceLine,
  PerformanceRow,
} from "../../types/performances";
import type { RatingSeason } from "../domain/gshl-performance-rating";
import { RATING_PROJECTION_REVISION } from "../domain/rating-versions";
import { mostGamesByPosition, sampleStatus } from "../domain/sample-status";
import {
  performanceDisplayStats,
  performanceStats,
  qualifiesForPerformance,
  topPerformances,
} from "./performances";
import { isCareerPerformance } from "./records";

/** Stat table behind each leaderboard. Careers add up season rows. */
export const PERFORMANCE_TABLES = {
  playerDay: "playerDayStatLines",
  playerWeek: "playerWeekStatLines",
  playerSplit: "playerSplitStatLines",
  playerTotal: "playerTotalStatLines",
  playerNhl: "playerNhlStatLines",
  teamDay: "teamDayStatLines",
  teamWeek: "teamWeekStatLines",
  teamSeason: "teamSeasonStatLines",
  playerCareer: "playerTotalStatLines",
  teamCareer: "teamSeasonStatLines",
} as const satisfies Record<PerformanceKind, string>;

export type SnapshotTable = Exclude<
  (typeof PERFORMANCE_TABLES)[PerformanceKind],
  "playerDayStatLines"
>;
/** The kind whose stats cover every leaderboard built from the table. */
export const SNAPSHOT_KINDS = {
  playerWeekStatLines: "playerWeek",
  playerSplitStatLines: "playerSplit",
  playerTotalStatLines: "playerTotal",
  playerNhlStatLines: "playerNhl",
  teamDayStatLines: "teamDay",
  teamWeekStatLines: "teamWeek",
  teamSeasonStatLines: "teamSeason",
} as const satisfies Record<SnapshotTable, PerformanceKind>;
export function isSnapshotTable(table: string): table is SnapshotTable {
  return Object.hasOwn(SNAPSHOT_KINDS, table);
}

/** Bump when the columns or their meaning change. */
const SNAPSHOT_FORMAT = 3;
export function snapshotVersion(season: RatingSeason): string {
  return JSON.stringify([
    SNAPSHOT_FORMAT,
    RATING_PROJECTION_REVISION,
    season.year ?? null,
    season.nhlSchedule ?? null,
  ]);
}

const text = (value: unknown) => (typeof value === "string" ? value : null);

export function performanceLine(
  kind: PerformanceKind,
  row: Record<string, unknown> & { _id: string },
  season: RatingSeason,
): PerformanceLine {
  return {
    id: row._id,
    ...(kind === "playerTotal"
      ? {
          nhlPos: Array.isArray(row.nhlPos) ? row.nhlPos.map(String) : [],
          nhlTeam: Array.isArray(row.nhlTeam) ? row.nhlTeam.map(String) : [],
        }
      : {}),
    playerId: text(row.playerId),
    teamIds:
      typeof row.gshlTeamId === "string"
        ? [row.gshlTeamId]
        : Array.isArray(row.gshlTeamIds)
          ? row.gshlTeamIds.filter((id): id is string => typeof id === "string")
          : [],
    weekId: text(row.weekId),
    date: text(row.date),
    seasonType: text(row.seasonType),
    position: text(row.posGroup) ?? "",
    stats: performanceDisplayStats(kind, row, season),
  };
}

type Cell = string | number | null;
/** Repeated strings (weeks, positions, teams) are stored once. */
function encode(values: Cell[]): string {
  const keys = [...new Set(values)];
  return JSON.stringify(
    typeof values.find((value) => value !== null) === "string" &&
      keys.length * 2 < values.length
      ? { keys, at: values.map((value) => keys.indexOf(value)) }
      : values,
  );
}
function decode(column: string): Cell[] {
  const value = JSON.parse(column) as Cell[] | { keys: Cell[]; at: number[] };
  return Array.isArray(value) ? value : value.at.map((at) => value.keys[at]!);
}

/** One JSON column per field, so a leaderboard reads only what it ranks. */
export function snapshotColumns(
  lines: readonly PerformanceLine[],
): { name: string; values: string }[] {
  const fields: [string, (line: PerformanceLine) => Cell][] = [
    ["id", (line) => line.id],
    ["nhlPos", (line) => (line.nhlPos?.length ? line.nhlPos.join() : null)],
    ["nhlTeam", (line) => (line.nhlTeam?.length ? line.nhlTeam.join() : null)],
    ["playerId", (line) => line.playerId],
    ["teamIds", (line) => line.teamIds.join() || null],
    ["weekId", (line) => line.weekId],
    ["date", (line) => line.date],
    ["seasonType", (line) => line.seasonType],
    ["position", (line) => line.position || null],
    ...[...new Set(lines.flatMap((line) => Object.keys(line.stats)))]
      .filter((name) => name !== "performanceRating")
      .map((stat): [string, (line: PerformanceLine) => Cell] => [
        stat,
        (line) => line.stats[stat] ?? null,
      ]),
  ];
  return fields.flatMap(([name, read]) => {
    const values = lines.map(read);
    return values.some((value) => value !== null)
      ? [{ name, values: encode(values) }]
      : [];
  });
}

const GOALIE_CAREER_STATS = ["W", "GA", "GAA", "SV", "SA", "SVP", "SO"];
type SeasonFilters = Omit<PerformanceFilters, "seasonIds">;

/** The columns one leaderboard needs. */
export function snapshotFields(filters: SeasonFilters): string[] {
  const { kind, stat } = filters;
  if (isCareerPerformance(kind))
    return [
      ...(kind === "playerCareer" ? ["playerId"] : []),
      "teamIds",
      "seasonType",
      "position",
      ...performanceStats(kind),
    ];
  return [
    ...new Set([
      "id",
      "position",
      "GP",
      stat,
      ...(stat === "Rating" ? ["performanceImpact"] : []),
      ...(filters.startDate || filters.endDate ? ["date"] : []),
      ...(filters.seasonType
        ? [
            kind.endsWith("Week") || kind === "teamDay"
              ? "weekId"
              : "seasonType",
          ]
        : []),
    ]),
  ];
}

/** Rebuild lines from stored columns. A column that was not stored is null. */
export function snapshotLines(
  rows: number,
  columns: readonly { name: string; values: string }[],
): PerformanceLine[] {
  const cells = new Map(
    columns.map(({ name, values }) => [name, decode(values)]),
  );
  // Rating and performanceRating share the same projected grade column.
  if (cells.has("Rating")) cells.set("performanceRating", cells.get("Rating")!);
  const meta = (name: string, index: number) =>
    text(cells.get(name)?.[index] ?? null);
  const stats = [...cells].filter(
    ([, values]) => typeof values.find((value) => value !== null) === "number",
  );
  return Array.from({ length: rows }, (_, index) => ({
    id: meta("id", index) ?? "",
    ...(cells.has("nhlPos")
      ? { nhlPos: meta("nhlPos", index)?.split(",") ?? [] }
      : {}),
    ...(cells.has("nhlTeam")
      ? { nhlTeam: meta("nhlTeam", index)?.split(",") ?? [] }
      : {}),
    playerId: meta("playerId", index),
    teamIds: meta("teamIds", index)?.split(",") ?? [],
    weekId: meta("weekId", index),
    date: meta("date", index),
    seasonType: meta("seasonType", index),
    position: meta("position", index) ?? "",
    stats: Object.fromEntries(
      stats.map(([name, values]) => [name, values[index] as number | null]),
    ),
  }));
}

/** NHL season grades rank only qualified samples unless the user sets a floor. */
function ranksQualified(filters: SeasonFilters) {
  return (
    filters.kind === "playerNhl" &&
    filters.stat === "seasonRating" &&
    filters.minimumGames === undefined
  );
}

/** One season's leaders, or every contributor for a career leaderboard. */
export function seasonPerformances(
  lines: readonly PerformanceLine[],
  filters: SeasonFilters,
  weekTypes?: ReadonlyMap<string, string>,
): PerformanceRow[] {
  const career = isCareerPerformance(filters.kind);
  const goalieCareer =
    filters.kind === "playerCareer" &&
    GOALIE_CAREER_STATS.includes(filters.stat);
  if (goalieCareer && filters.position === "skater") return [];
  // Career floors apply to the combined career, not to each season.
  const qualification = career
    ? {
        ...filters,
        minimumGames: 1,
        stat: "GP",
        position: goalieCareer ? ("goalie" as const) : filters.position,
      }
    : filters;
  const mostGames = ranksQualified(filters)
    ? mostGamesByPosition(
        lines.map(({ position, stats }) => ({
          posGroup: position,
          GP: stats.GP,
        })),
      )
    : null;
  const rows = lines
    .filter(
      ({ date, weekId, seasonType, position, stats }) =>
        (!filters.startDate || (date !== null && date >= filters.startDate)) &&
        (!filters.endDate || (date !== null && date <= filters.endDate)) &&
        qualifiesForPerformance(
          {
            ...stats,
            seasonType: weekTypes ? weekTypes.get(weekId ?? "") : seasonType,
            posGroup: position,
          },
          qualification,
        ) &&
        (!mostGames ||
          sampleStatus(stats.GP, mostGames.get(position) ?? 0) === "qualified"),
    )
    .map(
      (line): PerformanceRow => ({
        id: line.id,
        season: "",
        playerId: line.playerId,
        teamIds: line.teamIds,
        weekId: line.weekId,
        period: "",
        position: line.position,
        stats: line.stats,
        name: "",
        team: "",
      }),
    );
  return career ? rows : topPerformances(rows, filters.stat, filters.direction);
}

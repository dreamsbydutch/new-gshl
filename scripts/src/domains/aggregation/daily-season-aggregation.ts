import { daySourceRevision } from "../../../../src/lib/utils/domain/lineup";
import {
  fetchCachedCareerRows,
  fetchModel,
  fetchPlayerDayDate,
  fetchSeasonModel,
  fetchWeekScopedModel,
  patchPlayerDays,
} from "../../integrations/data/convex-store";
import { cachedCareerHistory } from "../../integrations/data/career-history-cache";
import type { DatabaseRecord } from "../../integrations/data/records";
import {
  buildSeasonStatLines,
  prepareSeasonAggregateWriteRow,
  replaceModelRowsForSeason,
} from "./season-stat-aggregation";
import type { RosterMetadata } from "../yahoo/daily-roster";
import { normalizeDateOnlyValue } from "../../utils/date";
import {
  buildCareerStatLines,
  loadCareerHistory,
} from "./career-stat-aggregation";
import {
  PLAYER_DAY_GRADE_V2,
  PLAYER_DAY_GRADE_VERSION,
} from "../../../../src/lib/utils/domain/gshl-performance-rating";
import { ratingOutputFields } from "../ranking/rating-output-fields";
import { awardFields } from "../ranking/team-publication";
import {
  rankUniformImpactSets,
  type UniformImpactRankingOptions,
} from "../../integrations/ranking/uniform-impact";
import {
  isUniformImpactVersion,
  type ImpactTable,
} from "../ranking/uniform-impact";
import { shiftYahooDate } from "../yahoo/sync-cycle";

export type DailyAggregationMode = "frequent" | "overnight";
type SeasonReadModel =
  | "PlayerDayStatLine"
  | "Week"
  | "Team"
  | "PlayerSplitStatLine"
  | "PlayerTotalStatLine";
export type DailyAggregationDependencies = {
  fetchHistoricalRows?: typeof fetchCachedCareerRows;
  fetchSeasonRows: (
    model: SeasonReadModel,
    seasonId: string,
  ) => Promise<DatabaseRecord[]>;
  fetchWeekRows: (
    seasonId: string,
    weekIds: readonly string[],
  ) => Promise<DatabaseRecord[]>;
  fetchDateRows: (seasonId: string, date: string) => Promise<DatabaseRecord[]>;
  fetchSeasons: () => Promise<DatabaseRecord[]>;
  history?: typeof cachedCareerHistory;
  rank: (
    sets: Partial<Record<ImpactTable, DatabaseRecord[]>>,
    options: UniformImpactRankingOptions,
  ) => Promise<boolean>;
  updateDays: (
    seasonId: string,
    rows: { id: string; patch: DatabaseRecord }[],
  ) => Promise<void>;
  replace: (
    model: Parameters<typeof replaceModelRowsForSeason>[0],
    seasonId: string,
    rows: DatabaseRecord[],
    deleteStale: false,
  ) => Promise<unknown>;
};
const defaults: DailyAggregationDependencies = {
  fetchHistoricalRows: fetchCachedCareerRows,
  fetchSeasonRows: (model, seasonId) =>
    fetchSeasonModel<DatabaseRecord>(model, seasonId),
  fetchWeekRows: (seasonId, weekIds) =>
    fetchWeekScopedModel<DatabaseRecord>(
      "PlayerDayStatLine",
      seasonId,
      weekIds,
    ),
  fetchDateRows: (seasonId, date) =>
    fetchPlayerDayDate<DatabaseRecord>(seasonId, date, {
      projection: "presence",
    }),
  fetchSeasons: () => fetchModel<DatabaseRecord>("Season"),
  rank: rankUniformImpactSets,
  history: cachedCareerHistory,
  updateDays: patchPlayerDays,
  replace: replaceModelRowsForSeason,
};
const ratingKeys = new Set([
  "Rating",
  "averageRating",
  "ratingVersion",
  "ratingAppearances",
]);
function writableStats(row: DatabaseRecord): DatabaseRecord {
  return Object.fromEntries(
    Object.entries(row).filter(
      ([field]) =>
        field === "performanceRating" ||
        ratingKeys.has(field) ||
        (awardFields.includes(field) &&
          (row[field] === null ||
            (row.performanceRating != null && row[field] !== ""))) ||
        !/rating$|rk$|^power|^gmLadder/i.test(field),
    ),
  );
}

/** Frequent: daily/weekly native stats and v3. Overnight: add season and career totals. */
export async function refreshDailySeasonAggregates(
  season: DatabaseRecord & { id: string },
  apply: boolean,
  previewRoster?: { date: string; days: RosterMetadata[] },
  options: {
    mode?: DailyAggregationMode;
    weekIds?: readonly string[];
    publishSeasonOnly?: boolean;
  } = {},
  dependencies: DailyAggregationDependencies = defaults,
) {
  const mode = options.mode ?? "frequent";
  if (mode !== "frequent" && mode !== "overnight")
    throw Error("Unknown daily aggregation mode");
  if (options.publishSeasonOnly && mode !== "overnight")
    throw Error("Season-only publication requires the full season calculation");
  if (mode === "overnight" && options.weekIds !== undefined)
    throw Error(
      "Overnight totals require the complete season, not a week scope",
    );
  if (apply && previewRoster)
    throw new Error(
      "Applied aggregates must use persisted NHL player-day stats.",
    );
  const [allWeeks, teams] = await Promise.all([
    dependencies.fetchSeasonRows("Week", season.id),
    dependencies.fetchSeasonRows("Team", season.id),
  ]);
  const requested =
    options.weekIds === undefined ? undefined : new Set(options.weekIds);
  if (
    requested &&
    (!requested.size ||
      requested.size !== options.weekIds!.length ||
      [...requested].some(
        (id) =>
          typeof id !== "string" ||
          !id ||
          !allWeeks.some(
            (w) => (w._id ?? w.id) === id && w.seasonId === season.id,
          ),
      ))
  )
    throw Error(
      "Frequent week scope requires nonempty unique known same-season weeks",
    );
  const weeks = requested
    ? allWeeks.filter((w) => requested.has(String(w._id ?? w.id)))
    : allWeeks;
  const storedDays = requested
    ? await dependencies.fetchWeekRows(season.id, [...requested])
    : await dependencies.fetchSeasonRows("PlayerDayStatLine", season.id);
  const boundaryDays: DatabaseRecord[] = [];
  const loadedDates = requested
    ? new Set(storedDays.map((row) => normalizeDateOnlyValue(row.date)))
    : null;
  if (requested)
    for (const date of new Set(
      weeks.map((w) => {
        const start = normalizeDateOnlyValue(w.startDate);
        if (!start)
          throw Error("Scoped refresh requires a known week start date");
        return shiftYahooDate(start, -1);
      }),
    )) {
      if (loadedDates?.has(date)) continue;
      const context = await dependencies.fetchDateRows(season.id, date);
      if (
        context.some(
          (row) =>
            row.seasonId !== season.id ||
            normalizeDateOnlyValue(row.date) !== date,
        )
      )
        throw Error("Derived-flag boundary context escaped its season/date");
      boundaryDays.push(...context);
    }
  const days = previewRoster
    ? [
        ...storedDays.filter(
          (d) => normalizeDateOnlyValue(d.date) !== previewRoster.date,
        ),
        ...previewRoster.days.map((d) => ({
          ...storedDays.find(
            (stored) =>
              stored.playerId === d.playerId &&
              normalizeDateOnlyValue(stored.date) === previewRoster.date,
          ),
          ...d,
        })),
      ]
    : storedDays;
  if (!weeks.length || !teams.length || !days.length)
    throw new Error(
      "Season aggregation requires weeks, teams and imported player days.",
    );
  const teamIds = new Set(teams.map((t) => t._id ?? t.id));
  const weekIds = new Set(weeks.map((w) => w._id ?? w.id));
  if (
    days.some(
      (d) =>
        d.seasonId !== season.id ||
        !teamIds.has(d.gshlTeamId) ||
        !weekIds.has(d.weekId),
    )
  )
    throw new Error("Season player days contain unknown teams or weeks.");
  const generated = buildSeasonStatLines(
    season.id,
    days,
    season,
    weeks,
    teams,
    undefined,
    requested ? boundaryDays : undefined,
  );
  const sets: Partial<Record<ImpactTable, DatabaseRecord[]>> = {
    playerDayStatLines: generated.playerDays,
    playerWeekStatLines: generated.playerWeeks,
    teamDayStatLines: generated.teamDays,
    teamWeekStatLines: generated.teamWeeks,
  };
  const rankingOptions: UniformImpactRankingOptions = {
    daysBySeason: new Map([[season.id, generated.playerDays]]),
    weeks: allWeeks,
    ...(Array.isArray(season.categories) && season.year
      ? { seasons: [season] }
      : {}),
  };
  let careerSplits: DatabaseRecord[] = [],
    careerTotals: DatabaseRecord[] = [];
  if (mode === "overnight") {
    const seasons = await dependencies.fetchSeasons();
    const history = await (dependencies.history ?? loadCareerHistory)(
      seasons
        .map((row) => String(row._id ?? row.id ?? ""))
        .filter((id) => id !== season.id),
      dependencies.fetchHistoricalRows ?? dependencies.fetchSeasonRows,
    );
    Object.assign(rankingOptions, { seasons, careerHistory: history });
    const careers = buildCareerStatLines({
      seasonSplits: [...history.values()].flatMap(({ splits }) => splits),
      seasonTotals: [...history.values()].flatMap(({ totals }) => totals),
      currentSeason: {
        seasonId: season.id,
        splits: generated.playerSplits,
        totals: generated.playerTotals,
      },
    });
    careerSplits = careers.careerSplits;
    careerTotals = careers.careerTotals;
    Object.assign(sets, {
      playerSplitStatLines: generated.playerSplits,
      playerTotalStatLines: generated.playerTotals,
      teamSeasonStatLines: generated.teamSeasons,
      playerCareerSplitStatLines: careerSplits,
      playerCareerTotalStatLines: careerTotals,
    });
  }
  // The SAME hypothetical/generated day cohort drives native and rating calculations.
  if (!(await dependencies.rank(sets, rankingOptions)))
    throw Error("Uniform v3 rating calculation required for daily aggregation");
  // Validate every rating before any write; no partial legacy/metadata-only publication.
  for (const [table, rows] of Object.entries(sets))
    for (const row of rows ?? []) {
      if (table === "teamSeasonStatLines") {
        if (
          row.performanceRating !== null &&
          !Number.isFinite(row.performanceRating)
        )
          throw Error("Missing season team performance");
        continue;
      }
      if (table === "teamWeekStatLines") {
        const { performanceRating, performanceImpact } = row;
        if (
          Number(row.GS) > 0
            ? !Number.isFinite(performanceRating) ||
              !Number.isFinite(performanceImpact)
            : performanceRating !== null || performanceImpact !== null
        )
          throw Error("Missing weekly team performance");
        continue;
      }
      if (!isUniformImpactVersion(row.ratingVersion))
        throw Error("Missing daily aggregation v3 rating");
      ratingOutputFields(row);
    }
  const inputs: Array<
    [Parameters<typeof replaceModelRowsForSeason>[0], DatabaseRecord[]]
  > = [
    ["PlayerWeekStatLine", generated.playerWeeks],
    ["TeamDayStatLine", generated.teamDays],
    ["TeamWeekStatLine", generated.teamWeeks],
    ...(mode === "overnight"
      ? ([
          ["PlayerSplitStatLine", generated.playerSplits],
          ["PlayerTotalStatLine", generated.playerTotals],
          ["TeamSeasonStatLine", generated.teamSeasons],
          ["PlayerCareerSplitStatLine", careerSplits],
          ["PlayerCareerTotalStatLine", careerTotals],
        ] as Array<
          [Parameters<typeof replaceModelRowsForSeason>[0], DatabaseRecord[]]
        >)
      : []),
  ];
  const previousById = new Map(
    storedDays.map((r) => [String(r._id ?? r.id ?? ""), r]),
  );
  const dayWrites = generated.playerDays.filter((row) => {
    if (options.publishSeasonOnly) return false;
    const previous = previousById.get(String(row._id ?? row.id ?? ""));
    return (
      !previous ||
      (row.performanceRatingVersion === PLAYER_DAY_GRADE_VERSION &&
        row.ratingAppearances === 1 &&
        (previous.performanceRating !== row.performanceRating ||
          // Avoid a version-only write when the v2 grade still matches.
          (previous.performanceRatingVersion !== PLAYER_DAY_GRADE_V2 &&
            previous.performanceRatingVersion !==
              row.performanceRatingVersion))) ||
      [...ratingKeys].some((key) => !Object.is(previous[key], row[key]))
    );
  });
  if (
    apply &&
    dayWrites.some(
      (row) =>
        !previousById.has(String(row._id ?? row.id ?? "")) ||
        !String(row._id ?? row.id ?? ""),
    )
  )
    throw Error(
      "Daily ratings may update only persisted canonical player-day IDs",
    );
  const summaries = [];
  if (apply && dayWrites.length)
    await dependencies.updateDays(
      season.id,
      dayWrites.map((row) => {
        const id = String(row._id ?? row.id);
        const previous = previousById.get(id)!;
        return {
          id,
          expectedSource: daySourceRevision(previous),
          patch: {
            ...ratingOutputFields(row),
            ...(previous.legacyId === undefined
              ? {}
              : { legacyId: previous.legacyId }),
          },
        };
      }),
    );
  summaries.push({
    modelName: "PlayerDayStatLine",
    seasonRows: generated.playerDays.length,
    updatedRows: apply ? dayWrites.length : 0,
    wouldUpdateRows: dayWrites.length,
    applied: apply,
    ratingOnly: true,
  });
  for (const [modelName, rows] of inputs) {
    if (
      options.publishSeasonOnly &&
      ["PlayerWeekStatLine", "TeamDayStatLine", "TeamWeekStatLine"].includes(
        modelName,
      )
    )
      continue;
    const stats = rows.map((row) =>
      writableStats(
        modelName === "TeamWeekStatLine" || modelName === "TeamSeasonStatLine"
          ? prepareSeasonAggregateWriteRow(modelName, row)
          : row,
      ),
    );
    summaries.push(
      apply
        ? await dependencies.replace(modelName, season.id, stats, false)
        : { modelName, seasonRows: stats.length, applied: false },
    );
  }
  return {
    seasonId: season.id,
    mode,
    weekIds: requested ? [...requested] : undefined,
    playerDays: days.length,
    apply,
    writes: summaries,
  };
}

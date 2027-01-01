import { listQueryArgs } from "./validators";
import { ConvexError, v } from "convex/values";
import type {
  Direction,
  ListRow,
  OpenRow,
  PublicModel,
  PublicModels,
  Row,
} from "./types/frontendReads";
import { toUtcTimestamp, utcTimestampToDateKey } from "./timestamps";
import type { Doc, TableNames } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { CompatibilityRow } from "./types/compatibilityRead";
import { tradeSigningDay } from "../../src/lib/utils/domain/contracts";
import type { GenericDataModel, GenericDatabaseReader } from "convex/server";
import {
  compatibilityIndexPlan,
  finishCompatibilityRead,
  readCompatibilityRows,
} from "./compatibilityRead";
import { selectSeasonScope } from "../../src/lib/utils/domain/season-scope";
import {
  PLAYER_NHL_DISPLAY_FIELDS,
  pickDefinedFields,
} from "./publicProjection";
import { finiteStatNumber } from "../../src/lib/utils/core/data";
import type { PlayerNHLStatLine } from "../../src/lib/types";
import { query } from "../_generated/server";
import { ratingSeason } from "./ratingSeasonYear";
import { assertPublicFields } from "./privateFields";
import {
  hasPeriodGrade,
  isGshlRatingPeriod,
  projectGshlPerformanceRating,
} from "../../src/lib/utils/domain/gshl-performance-rating";

export const listArgs = {
  ...listQueryArgs,
  take: v.optional(v.number()),
};

export function publicRow(row: Row): OpenRow {
  const output: Record<string, unknown> = { ...row, id: row._id };
  delete output._id;
  delete output._creationTime;
  delete output.draftMeritSnapshot;
  delete output.draftWatch;
  for (const [field, value] of Object.entries(output)) {
    if (typeof value !== "number") continue;
    if (field.endsWith("At")) {
      output[field] = new Date(value).toISOString();
      continue;
    }
    if (field === "birthday" || field === "date" || field.endsWith("Date")) {
      output[field] = utcTimestampToDateKey(value);
    }
  }
  return output;
}

/** Stored player details that no screen shows. Leaving them out keeps the
 * large player lists small. */
const UNUSED_PLAYER_FIELDS = [
  "legacyId",
  "otherDraftRk",
  "birthday",
  "jerseyNum",
  "nhlContractStatus",
  "nhlContractLength",
  "nhlClauses",
  "nhlStartYear",
  "nhlSigningDate",
  "nhlSigningAgent",
  "nhlSigningGm",
  "nhlSigningStatus",
  "nhlExpiryYear",
  "nhlExpiryStatus",
];

/** One player as the browser receives it. */
export function publicPlayer(row: Row): OpenRow {
  const player = publicRow(row);
  for (const field of UNUSED_PLAYER_FIELDS) delete player[field];
  return player;
}

/** One stored document as its shared model. */
export const publicModel = <T extends keyof PublicModels>(row: Doc<T>) =>
  publicRow(row) as PublicModels[T];

export async function rows<T extends TableNames>(
  ctx: QueryCtx,
  table: T,
  args: {
    where?: Record<string, unknown>;
    orderBy?: Record<string, Direction>;
    take?: number;
    maxRows?: number;
  },
): Promise<PublicModel<T>[]> {
  const serialize = (row: CompatibilityRow) => {
    const result =
      table === "players" ? publicPlayer(row) : publicRow(row);
    if (table === "contracts") {
      result.tradeSigningDate = tradeSigningDay(
        toUtcTimestamp(row.signingDate ?? row.startDate),
      );
    }
    return result as PublicModel<T>;
  };
  assertPublicFields(table, args);
  const where = { ...args.where };
  // The generic reader selects tables and indexes by name at run time.
  const reader = {
    db: ctx.db as unknown as GenericDatabaseReader<GenericDataModel>,
  };
  if ("id" in where && typeof where.id === "string") {
    try {
      const normalizedId = ctx.db.normalizeId(table, where.id);
      if (!normalizedId) return [];

      const row = (await ctx.db.get(normalizedId)) as CompatibilityRow | null;
      delete where.id;
      return row
        ? finishCompatibilityRead(
            table,
            table === "seasons" ? selectSeasonScope([row]) : [row],
            { ...args, where },
          ).map(serialize)
        : [];
    } catch {
      return [];
    }
  }

  if (table === "draftPicks" && where.teamId !== undefined) {
    where.gshlTeamId = where.teamId;
    delete where.teamId;
  }

  if (table === "seasons") {
    // Exclude reference years before applying a requested display limit.
    const all = await readCompatibilityRows(reader, table, {
      ...args,
      where,
      take: undefined,
    });
    return finishCompatibilityRead(table, selectSeasonScope(all), {
      ...args,
      where,
    }).map(serialize);
  }
  return (await readCompatibilityRows(reader, table, { ...args, where })).map(
    serialize,
  );
}

/** Index prefixes a browser may read a stat table by, and the most rows one
 * request may examine. Anything broader belongs in a purpose-built query. */
const STAT_SCOPES: Record<string, readonly string[]> = {
  matchups: ["seasonId", "weekId", "homeTeamId", "awayTeamId"],
  playerDayStatLines: ["weekId", "seasonId+playerId", "seasonId+date"],
  playerDayHighlights: ["seasonId"],
  playerWeekStatLines: ["weekId", "playerId"],
  playerSplitStatLines: ["seasonId", "gshlTeamId", "playerId"],
  playerTotalStatLines: ["seasonId", "playerId"],
  playerCareerSplitStatLines: ["gshlTeamId", "playerId"],
  playerCareerTotalStatLines: ["playerId"],
  playerNhlStatLines: ["seasonId"],
  teamDayStatLines: ["weekId", "seasonId+gshlTeamId", "seasonId+date"],
  teamWeekStatLines: ["seasonId", "weekId", "gshlTeamId"],
  teamSeasonStatLines: ["seasonId", "gshlTeamId"],
};

export const MAX_STAT_ROWS = 4000;

const PLAYER_NHL_FIELDS = [
  ...PLAYER_NHL_DISPLAY_FIELDS,
  "id",
  "posGroup",
  "nhlPos",
  "nhlTeam",
  "GS",
  "TOI",
  "age",
  "salary",
  "seasonRating",
  "overallRating",
];

function requireStatScope(table: string, where: Record<string, unknown> = {}) {
  const scopes = STAT_SCOPES[table];
  if (!scopes || typeof where.id === "string") return;
  const fields = compatibilityIndexPlan(table, where)?.constrainedFields ?? [];
  if (
    !scopes.some((scope) =>
      scope.split("+").every((field) => fields.includes(field)),
    )
  )
    throw new ConvexError(
      "Statistics must be requested by season, week, player, team or date.",
    );
}

export function nhlDisplayRow(row: OpenRow) {
  return {
    ...pickDefinedFields(row, PLAYER_NHL_FIELDS),
    seasonRating: finiteStatNumber(row.seasonRating),
    overallRating: finiteStatNumber(row.overallRating),
  } as PlayerNHLStatLine;
}

export function list<T extends TableNames>(table: T) {
  return query({
    args: listArgs,
    handler: async (ctx, args): Promise<ListRow<T>[]> => {
      requireStatScope(table, args.where);
      const result: OpenRow[] = await rows(ctx, table, {
        ...args,
        ...(STAT_SCOPES[table] ? { maxRows: MAX_STAT_ROWS } : {}),
      });
      if (table === "teamWeekStatLines") {
        for (const row of result) {
          delete row.powerObservationId;
          if (row.powerTalentDetails) {
            const details = { ...(row.powerTalentDetails as OpenRow) };
            delete details.overallGrades;
            row.powerTalentDetails = details;
          }
        }
      }
      const period =
        table === "playerDayHighlights" ? "playerDayStatLines" : table;
      if (
        period === "playerTotalStatLines" ||
        period === "playerSplitStatLines"
      ) {
        const seasonFor = ratingSeason(ctx.db);
        const projected: OpenRow[] = await Promise.all(
          result.map(async (row) =>
            projectGshlPerformanceRating(
              row,
              period,
              hasPeriodGrade(row, period) ? undefined : await seasonFor(row),
            ),
          ),
        );
        return projected as ListRow<T>[];
      }
      // Nested hockey evidence and source records stay on the server.
      if (table === "playerNhlStatLines")
        return result.map(nhlDisplayRow) as ListRow<T>[];
      if (table === "matchups")
        return result.map(
          (row): OpenRow =>
            pickDefinedFields(row, [
              "id",
              "seasonId",
              "weekId",
              "gameType",
              "homeTeamId",
              "awayTeamId",
              "homeScore",
              "awayScore",
              "homeRank",
              "awayRank",
              "homeWin",
              "awayWin",
              "tie",
              "isComplete",
              "previewRating",
              "performanceRating",
              "createdAt",
              "updatedAt",
            ]),
        ) as ListRow<T>[];
      if (period === "teamWeekStatLines")
        return result.map((source): OpenRow => {
          const row = { ...source };
          delete row.powerTalentDetails;
          return projectGshlPerformanceRating(row, period);
        }) as ListRow<T>[];
      return (
        isGshlRatingPeriod(period)
          ? result.map((row) => projectGshlPerformanceRating(row, period))
          : result
      ) as ListRow<T>[];
    },
  });
}

/** Whether a week began on or before a day. */
export const startedBy = (week: Doc<"weeks">, day: string) => {
  const start = utcTimestampToDateKey(week.startDate);
  return start !== null && start <= day;
};

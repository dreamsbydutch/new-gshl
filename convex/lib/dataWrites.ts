/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import { invalidateDay as invalidateActivityDay } from "./activityDays";
import type { Id } from "../_generated/dataModel";
import { powerWrites } from "./powerSnapshots";
import { syncPlayerDayPerformanceIndex } from "./playerDayPerformanceIndex";
import { invalidatePerformanceSnapshot } from "./performanceSnapshots";
import type { UpsertArgs } from "./types/dataWrites";
import {
  compositeKey,
  indexesForTable,
  normalizeDoc,
  normalizeWhere,
  upsertCandidateWhere,
} from "./dataRows";
import {
  compatibilityEquals as equals,
  matchesWhere,
  readCandidateRows,
} from "./compatibilityRead";
import type { Row } from "./types/dataRows";
import { ratingSeason } from "./ratingSeasonYear";
import { withPlayerGrade } from "./playerGrades";
import { checkMatchupPreview } from "./matchupRating";
import {
  PLAYER_AWARDS_TABLE,
  TEAM_AWARDS_TABLE,
  normalizeId,
  toAwardStorageDoc,
  translateAwardDeleteMissing,
  translateAwardKeyColumns,
} from "./awardRows";
import { dropStoredLists, syncStoredLists } from "./storedLists";

// New transactions are detected by the newest-ID guard. In-place asset
// corrections must also invalidate the lookup for newly associated players.
export async function invalidateDerivedReads(
  ...args: Parameters<typeof invalidateActivityDay>
) {
  const [db, table, before, after] = args;
  if (table !== "yahooTransactions" || !before || !after)
    return invalidateActivityDay(...args);
  if (before.seasonId === after.seasonId && before.assets === after.assets)
    return;
  const seasonId = after.seasonId as Id<"seasons">;
  const buckets = await db
    .query("transactionLookups")
    .withIndex("by_season_bucket", (q) => q.eq("seasonId", seasonId))
    .take(16);
  await Promise.all(buckets.map((bucket) => db.delete(bucket._id)));
}

export async function deleteAllRows(
  ctx: { db: any },
  table: string,
): Promise<number> {
  const rows = await ctx.db.query(table as never).collect();
  const power = powerWrites(ctx.db, table);
  for (const row of rows) {
    await power.prepare(row);
    await invalidateDerivedReads(ctx.db, table, row);
    await syncPlayerDayPerformanceIndex(ctx.db, table, row._id, null);
    await invalidatePerformanceSnapshot(ctx.db, table, row.seasonId);
    await ctx.db.delete(row._id);
  }
  await power.flush();
  if (["players", "contracts", "seasons"].includes(table))
    await dropStoredLists(ctx.db);
  return rows.length;
}

export async function applyUpsertByCompositeKey(
  ctx: { db: any },
  args: UpsertArgs,
) {
  if (args.table === "matchups" && args.keyColumns.includes("id"))
    throw Error("Use canonical matchup patches by ID");
  const deleteMissingFilter =
    args.deleteMissing && typeof args.deleteMissing === "object"
      ? normalizeWhere(args.table, args.deleteMissing.filter)
      : undefined;
  const rowIndexedFilter = Object.fromEntries(
    Object.entries(args.rows[0] ?? {}).filter(([field, value]) => {
      return (
        value !== undefined &&
        indexesForTable(args.table).has(field) &&
        args.rows.every((row) => equals(row[field], value))
      );
    }),
  );
  const existingRows = await readCandidateRows(ctx, args.table, {
    where: upsertCandidateWhere(
      args.table,
      deleteMissingFilter ??
        (Object.keys(rowIndexedFilter).length > 0
          ? rowIndexedFilter
          : undefined),
    ),
  });
  const existingByKey = new Map<
    string,
    Row & { _id: string; _creationTime: number }
  >();
  for (const row of existingRows) {
    existingByKey.set(compositeKey(row, args.keyColumns), row);
  }

  const power = powerWrites(ctx.db, args.table);
  const incomingKeys = new Set<string>();
  const touched: string[] = [];
  let updated = 0;
  let inserted = 0;
  let unchanged = 0;
  const now = Date.now();
  const seasonFor = ratingSeason(ctx.db);

  for (const rawRow of args.rows) {
    const doc = normalizeDoc(args.table, rawRow);
    const key = compositeKey(doc, args.keyColumns);
    if (!key || incomingKeys.has(key)) continue;
    incomingKeys.add(key);

    const existing = existingByKey.get(key);
    const row = await withPlayerGrade(
      args.table,
      existing ?? null,
      doc,
      seasonFor,
    );
    await power.prepare(existing, row);
    if (existing) {
      const patch = {
        ...((args.merge ?? true)
          ? {}
          : Object.fromEntries(
              Object.keys(existing).map((k) => [k, undefined]),
            )),
        ...row,
        updatedAt: row.updatedAt ?? now,
      };
      if (args.table === "matchups") {
        await checkMatchupPreview(ctx.db, existing, patch);
        if (row.isComplete === false && existing.performanceRating != null)
          Object.assign(patch, { performanceRating: null });
      }
      const changed = Object.entries(patch).some(([field, value]) => {
        if (
          field === "_id" ||
          field === "_creationTime" ||
          (field === "updatedAt" && row.updatedAt == null)
        )
          return false;
        return !equals(existing[field], value);
      });
      if (!changed) {
        unchanged += 1;
        continue;
      }
      await invalidateDerivedReads(ctx.db, args.table, existing, {
        ...existing,
        ...patch,
      });
      await ctx.db.patch(existing._id as never, patch as never);
      await syncPlayerDayPerformanceIndex(ctx.db, args.table, existing._id, {
        ...existing,
        ...patch,
      });
      touched.push(existing._id);
      updated += 1;
      continue;
    }

    const insertedId = await ctx.db.insert(
      args.table as never,
      {
        ...row,
        createdAt: row.createdAt ?? now,
        updatedAt: row.updatedAt ?? now,
      } as never,
    );
    await invalidateDerivedReads(ctx.db, args.table, undefined, row);
    await syncPlayerDayPerformanceIndex(ctx.db, args.table, insertedId, row);
    touched.push(insertedId);
    inserted += 1;
  }

  let deleted = 0;
  if (args.deleteMissing) {
    const filter = deleteMissingFilter;
    for (const row of existingRows) {
      if (filter && !matchesWhere(args.table, row, filter)) continue;
      if (incomingKeys.has(compositeKey(row, args.keyColumns))) continue;
      await power.prepare(row);
      await invalidateDerivedReads(ctx.db, args.table, row);
      await ctx.db.delete(row._id as never);
      await syncPlayerDayPerformanceIndex(ctx.db, args.table, row._id, null);
      await invalidatePerformanceSnapshot(ctx.db, args.table, row.seasonId);
      touched.push(row._id);
      deleted += 1;
    }
  }

  await power.flush();
  await syncStoredLists(ctx as never, args.table, touched);
  return {
    updated,
    inserted,
    deleted,
    duplicateDeletes: 0,
    unchanged,
    total: updated + inserted,
  };
}

export async function applyAwardsUpsertByCompositeKey(
  ctx: { db: any },
  args: UpsertArgs,
) {
  const rowsByTable = {
    [PLAYER_AWARDS_TABLE]: [] as Row[],
    [TEAM_AWARDS_TABLE]: [] as Row[],
  };
  const missing: Array<{
    legacyId: string | null;
    award: unknown;
    field: string;
  }> = [];

  for (const rawRow of args.rows) {
    const mapped = await toAwardStorageDoc(ctx, rawRow);
    if ("missing" in mapped) {
      missing.push({
        legacyId: normalizeId(rawRow.legacyId ?? rawRow.id),
        award: rawRow.award,
        field: mapped.missing,
      });
      continue;
    }
    rowsByTable[mapped.table].push(mapped.doc);
  }

  if (missing.length > 0) {
    throw new Error(
      `Unable to resolve award references: ${JSON.stringify(missing)}`,
    );
  }

  const playerResult = await applyUpsertByCompositeKey(ctx, {
    ...args,
    table: PLAYER_AWARDS_TABLE,
    keyColumns: translateAwardKeyColumns(args.keyColumns, "player"),
    rows: rowsByTable[PLAYER_AWARDS_TABLE],
    deleteMissing: translateAwardDeleteMissing(args.deleteMissing, "player"),
  });
  const teamResult = await applyUpsertByCompositeKey(ctx, {
    ...args,
    table: TEAM_AWARDS_TABLE,
    keyColumns: translateAwardKeyColumns(args.keyColumns, "team"),
    rows: rowsByTable[TEAM_AWARDS_TABLE],
    deleteMissing: translateAwardDeleteMissing(args.deleteMissing, "team"),
  });

  return {
    updated: playerResult.updated + teamResult.updated,
    inserted: playerResult.inserted + teamResult.inserted,
    deleted: playerResult.deleted + teamResult.deleted,
    duplicateDeletes: 0,
    unchanged: playerResult.unchanged + teamResult.unchanged,
    total: playerResult.total + teamResult.total,
  };
}

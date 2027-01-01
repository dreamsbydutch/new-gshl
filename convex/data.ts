/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import { withFrozenDraft } from "./lib/draftForecast";
import { powerWrites } from "./lib/powerSnapshots";
import type { Id } from "./_generated/dataModel";
import { normalizeIdList } from "../src/lib/utils/core/ids";
import { checkMatchupPreview } from "./lib/matchupRating";
import { requireServerSecret } from "./lib/auth";
import { listQueryArgs } from "./lib/validators";
import { mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import {
  compatibilityEquals as equals,
  compatibilityQuery,
  finishCompatibilityRead,
  matchesWhere,
  readCandidateRows,
  readCompatibilityRows,
} from "./lib/compatibilityRead";
import { rebuildTeamLineup as rebuildLineup } from "./lib/teamLineup";
import { pickDefinedFields } from "./lib/publicProjection";
import { syncPlayerDayPerformanceIndex } from "./lib/playerDayPerformanceIndex";
import { withPlayerGrade } from "./lib/playerGrades";
import { ratingSeason } from "./lib/ratingSeasonYear";
import { requireRatingVersions } from "../src/lib/utils/domain/rating-versions";
import {
  applyAwardsUpsertByCompositeKey,
  applyUpsertByCompositeKey,
  deleteAllRows,
  invalidateDerivedReads,
} from "./lib/dataWrites";
import type { ConvexRow, Row } from "./lib/types/dataRows";
import {
  keyPart,
  normalizeDoc,
  normalizeWhere,
  publicRow,
  resolvePageIndex,
} from "./lib/dataRows";
import {
  AWARDS_TABLE,
  PLAYER_AWARDS_TABLE,
  TEAM_AWARDS_TABLE,
  isAwardsTable,
  isTeamAwardsTable,
  normalizeId,
  publicAwardRow,
  publicTeamAwardRow,
  readAwardRows,
  resolveAwardNomineeIds,
  resolveTeamAwardOwnerId,
  safeGet,
  teamAwardCandidateWhere,
  toAwardStorageDoc,
} from "./lib/awardRows";
import { syncStoredLists } from "./lib/storedLists";

const queryArgs = {
  serverSecret: v.string(),
  table: v.string(),
  ...listQueryArgs,
  take: v.optional(v.number()),
  skip: v.optional(v.number()),
};

const pageQueryArgs = {
  serverSecret: v.string(),
  table: v.string(),
  ...listQueryArgs,
  cursor: v.optional(v.string()),
  limit: v.number(),
};

export const list = queryGeneric({
  args: {
    ...queryArgs,
    draftCutoff: v.optional(v.number()),
    fields: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const where = normalizeWhere(args.table, args.where);
    const normalizedArgs = { ...args, where };
    if (isAwardsTable(args.table)) {
      const rows = await readAwardRows(ctx, { where, orderBy: args.orderBy });
      return finishCompatibilityRead(args.table, rows, normalizedArgs);
    }
    if (isTeamAwardsTable(args.table)) {
      // Projection derives owner/team fields, so filter and limit afterwards.
      const rows = await readCandidateRows(ctx, args.table, {
        where: teamAwardCandidateWhere(where),
      });
      const normalized = await Promise.all(
        rows.map((row) => publicTeamAwardRow(ctx, row)),
      );
      return finishCompatibilityRead(args.table, normalized, normalizedArgs);
    }
    const records = await readCompatibilityRows(ctx, args.table, normalizedArgs);
    if (
      args.table === "draftPicks" &&
      args.draftCutoff != null &&
      typeof where?.seasonId === "string" &&
      !args.fields
    ) {
      return withFrozenDraft(
        ctx.db,
        where.seasonId,
        args.draftCutoff,
        records.map((row) => ({ ...publicRow(row), playerId: row.playerId })),
      );
    }
    return records.map(
      (row) =>
        args.fields
          ? pickDefinedFields(publicRow(row), ["id", ...args.fields])
          : publicRow(row),
    );
  },
});

/**
 * Bounded, cursor-based collection reads for user-facing lists. The cursor is
 * the opaque Convex continuation token and never depends on a client offset.
 */
export const listPage = queryGeneric({
  args: pageQueryArgs,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50) {
      throw new Error("Page limit must be between 1 and 50");
    }

    const where = normalizeWhere(args.table, args.where);
    const pageIndex = resolvePageIndex(args.table, where, args.orderBy);
    const orderDirection = Object.values(args.orderBy ?? {})[0] ?? "asc";
    let query: any = ctx.db.query(args.table as never);

    if (pageIndex) {
      const expected = where?.[pageIndex.equalityField];
      query = query.withIndex(pageIndex.name as never, (q: any) =>
        q.eq(pageIndex.equalityField as never, expected),
      );
    } else {
      query = compatibilityQuery(ctx.db, args.table, where);
    }

    const result = await query.order(orderDirection).paginate({
      cursor: args.cursor ?? null,
      numItems: args.limit,
    });
    const items = result.page
      .map((row: ConvexRow) => publicRow(row))
      .filter((row: Row) => matchesWhere(args.table, row, where));

    return {
      items,
      nextCursor: result.isDone ? null : result.continueCursor,
      hasMore: !result.isDone,
    };
  },
});

export const byId = queryGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    id: v.string(),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (isAwardsTable(args.table)) {
      const direct = await safeGet(ctx, args.id);
      if (direct && "playerId" in direct) {
        return publicAwardRow(direct as ConvexRow, "player");
      }
      if (direct && ("ownerId" in direct || "teamId" in direct)) {
        return publicTeamAwardRow(ctx, direct as ConvexRow);
      }

      for (const [table, kind] of [
        [PLAYER_AWARDS_TABLE, "player"],
        [TEAM_AWARDS_TABLE, "team"],
      ] as const) {
        const row = await ctx.db
          .query(table as never)
          .withIndex("by_legacyId" as never, (q) =>
            q.eq("legacyId" as never, args.id),
          )
          .first();
        if (row)
          return kind === "team"
            ? publicTeamAwardRow(ctx, row as never)
            : publicAwardRow(row as never, kind);
      }
    }

    if (isTeamAwardsTable(args.table)) {
      const direct = await safeGet(ctx, args.id);
      if (direct) return publicTeamAwardRow(ctx, direct as ConvexRow);
      const legacy = await ctx.db
        .query(TEAM_AWARDS_TABLE as never)
        .withIndex("by_legacyId" as never, (q) =>
          q.eq("legacyId" as never, args.id),
        )
        .first();
      return legacy ? publicTeamAwardRow(ctx, legacy as never) : null;
    }

    const byId = await safeGet(ctx, args.id);
    if (byId) return publicRow(byId as never);

    const byLegacyId = await ctx.db
      .query(args.table as never)
      .withIndex("by_legacyId" as never, (q) =>
        q.eq("legacyId" as never, args.id),
      )
      .first();
    return byLegacyId ? publicRow(byLegacyId as never) : null;
  },
});

export const count = queryGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    where: v.optional(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const where = normalizeWhere(args.table, args.where);
    if (isAwardsTable(args.table)) {
      const rows = await readAwardRows(ctx, { where });
      return rows.length;
    }

    if (isTeamAwardsTable(args.table)) {
      const rows = await readCandidateRows(ctx, args.table, {});
      const normalized = await Promise.all(
        rows.map((row) => publicTeamAwardRow(ctx, row)),
      );
      return normalized.filter((row) => matchesWhere(args.table, row, where))
        .length;
    }

    const rows = await readCandidateRows(ctx, args.table, {
      where,
    });
    return rows.filter((row) => matchesWhere(args.table, row as never, where))
      .length;
  },
});

export const snapshot = queryGeneric({
  args: {
    serverSecret: v.string(),
    tables: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const output: Record<string, Row[]> = {};
    for (const table of args.tables) {
      if (isAwardsTable(table)) {
        output[table] = await readAwardRows(ctx, {});
        continue;
      }
      if (isTeamAwardsTable(table)) {
        const rows = await ctx.db.query(table as never).collect();
        output[table] = await Promise.all(
          rows.map((row) => publicTeamAwardRow(ctx, row as never)),
        );
        continue;
      }
      const rows = await ctx.db.query(table as never).collect();
      output[table] = rows.map((row) => publicRow(row as never));
    }
    return output;
  },
});

export const clearTables = mutationGeneric({
  args: {
    serverSecret: v.string(),
    tables: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const deleted: Record<string, number> = {};
    for (const table of args.tables) {
      if (isAwardsTable(table)) {
        deleted[table] =
          (await deleteAllRows(ctx, PLAYER_AWARDS_TABLE)) +
          (await deleteAllRows(ctx, TEAM_AWARDS_TABLE)) +
          (await deleteAllRows(ctx, AWARDS_TABLE));
        continue;
      }
      deleted[table] = await deleteAllRows(ctx, table);
    }
    return { deleted };
  },
});

export const insertMany = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    rows: v.array(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const power = powerWrites(ctx.db, args.table);
    const inserted: Array<{ legacyId: string | null; id: string }> = [];
    for (const row of args.rows) {
      if (isAwardsTable(args.table) || isTeamAwardsTable(args.table)) {
        const mapped = await toAwardStorageDoc(ctx, row);
        if ("missing" in mapped) {
          throw new Error(
            `Unable to resolve award ${keyPart(row.award)} ${keyPart(
              row.legacyId ?? row.id,
            )}: missing ${mapped.missing}`,
          );
        }
        if (isTeamAwardsTable(args.table) && mapped.kind !== "team") {
          throw new Error(
            "All-star player awards cannot be stored as team awards",
          );
        }
        const id = await ctx.db.insert(
          mapped.table as never,
          mapped.doc as never,
        );
        inserted.push({
          legacyId:
            typeof mapped.doc.legacyId === "string"
              ? mapped.doc.legacyId
              : null,
          id,
        });
        continue;
      }

      const doc = normalizeDoc(args.table, row);
      requireRatingVersions(args.table, doc);
      await power.prepare(null, doc);
      const id = await ctx.db.insert(args.table as never, doc as never);
      await invalidateDerivedReads(ctx.db, args.table, undefined, doc);
      await syncPlayerDayPerformanceIndex(ctx.db, args.table, id, doc);
      inserted.push({
        legacyId: typeof doc.legacyId === "string" ? doc.legacyId : null,
        id,
      });
    }
    await power.flush();
    await syncStoredLists(
      ctx as never,
      args.table,
      inserted.map(({ id }) => id),
    );
    return { inserted };
  },
});

export const updateById = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    id: v.string(),
    data: v.record(v.string(), v.any()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (isAwardsTable(args.table) || isTeamAwardsTable(args.table)) {
      const mapped = await toAwardStorageDoc(ctx, args.data);
      if ("missing" in mapped) {
        throw new Error(
          `Unable to resolve award update ${args.id}: missing ${mapped.missing}`,
        );
      }
      if (isTeamAwardsTable(args.table) && mapped.kind !== "team") {
        throw new Error(
          "All-star player awards cannot be stored as team awards",
        );
      }

      const direct = await safeGet(ctx, args.id);
      const existing =
        (direct &&
        ("playerId" in direct || "ownerId" in direct || "teamId" in direct)
          ? (direct as ConvexRow)
          : null) ??
        (await ctx.db
          .query(mapped.table as never)
          .withIndex("by_legacyId" as never, (q) =>
            q.eq("legacyId" as never, args.id),
          )
          .first());

      if (!existing) {
        throw new Error(`${args.table} row ${args.id} not found`);
      }

      await ctx.db.patch(existing._id, mapped.doc as never);
      const updated = (await ctx.db.get(existing._id)) as ConvexRow;
      return mapped.kind === "team"
        ? publicTeamAwardRow(ctx, updated)
        : publicAwardRow(updated, mapped.kind);
    }

    const row =
      (await ctx.db.get(args.id as never)) ??
      (await ctx.db
        .query(args.table as never)
        .withIndex("by_legacyId" as never, (q) =>
          q.eq("legacyId" as never, args.id),
        )
        .first());

    if (!row) {
      throw new Error(`${args.table} row ${args.id} not found`);
    }

    const patch = await withPlayerGrade(
      args.table,
      row,
      normalizeDoc(args.table, args.data),
      ratingSeason(ctx.db),
    );
    if (args.table === "matchups") {
      await checkMatchupPreview(ctx.db, row, patch);
      if (patch.isComplete === false && row.performanceRating != null)
        patch.performanceRating = null;
    }
    const power = powerWrites(ctx.db, args.table);
    await power.prepare(row, patch);
    const next = { ...row, ...patch };
    await invalidateDerivedReads(ctx.db, args.table, row, next);
    await ctx.db.patch(row._id, patch as never);
    await power.flush();
    await syncPlayerDayPerformanceIndex(ctx.db, args.table, row._id, next);
    await syncStoredLists(ctx as never, args.table, [row._id]);
    return publicRow((await ctx.db.get(row._id)) as never);
  },
});

/** Publish changed NHL day stats and their grades with the same preimage. */
export const updatePlayerDays = mutationGeneric({
  args: {
    serverSecret: v.string(),
    rows: v.array(v.object({
      id: v.id("playerDayStatLines"),
      expected: v.record(v.string(), v.any()),
      data: v.record(v.string(), v.any()),
    })),
  },
  handler: async (ctx, { serverSecret, rows }) => {
    requireServerSecret(serverSecret);
    if (rows.length > 25 || new Set(rows.map(({ id }) => id)).size !== rows.length)
      throw Error("Require at most 25 distinct player-day rows");
    const table = "playerDayStatLines";
    const weeks = new Map<string, boolean>();
    const seasonFor = ratingSeason(ctx.db);
    for (const entry of rows) {
      const row = await ctx.db.get(entry.id);
      const expected = normalizeDoc(table, entry.expected);
      if (
        !row || !expected.weekId ||
        row.updatedAt !== expected.updatedAt ||
        Object.entries(expected).some(([key, value]) =>
          value !== undefined && !equals(row[key], value))
      )
        throw Error("Player day changed during refresh");
      const weekId = row.weekId as Id<"weeks">;
      if (!weeks.has(weekId)) {
        const week = await ctx.db.get(weekId);
        weeks.set(weekId, !!week && !week.weeklyRefreshCompletedAt);
      }
      if (!weeks.get(weekId)) throw Error("Player day week is finalized or missing");
      const patch = normalizeDoc(table, entry.data);
      if (patch.legacyId === undefined) delete patch.legacyId;
      const graded = await withPlayerGrade(table, row, patch, seasonFor);
      const next = { ...row, ...graded };
      await invalidateDerivedReads(ctx.db, table, row, next);
      await ctx.db.patch(entry.id, graded);
      await syncPlayerDayPerformanceIndex(ctx.db, table, entry.id, next);
    }
    return { updated: rows.length };
  },
});

/** Rebuild one season team's best lineup from owned active players. */
export const rebuildTeamLineup = mutationGeneric({
  args: {
    serverSecret: v.string(),
    ownerId: v.id("owners"),
    teamId: v.id("teams"),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const team = await ctx.db.get(args.teamId);
    if (!team) throw new Error("Team not found");
    const franchise = await ctx.db.get(team.franchiseId);
    if (franchise?.ownerId !== args.ownerId) {
      throw new Error("Team does not belong to the requested owner");
    }
    const assignments = await rebuildLineup(ctx as never, {
      policy: "signing",
      ownerId: args.ownerId,
      teamId: args.teamId,
      updatedAt: Date.now(),
    });
    return { assignments };
  },
});

export const upsertByCompositeKey = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    keyColumns: v.array(v.string()),
    rows: v.array(v.record(v.string(), v.any())),
    merge: v.optional(v.boolean()),
    deleteMissing: v.optional(
      v.union(
        v.boolean(),
        v.object({
          filter: v.optional(v.record(v.string(), v.any())),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (isAwardsTable(args.table)) {
      return applyAwardsUpsertByCompositeKey(ctx, args);
    }
    if (isTeamAwardsTable(args.table)) {
      const rows: Row[] = [];
      for (const row of args.rows) {
        const mapped = await toAwardStorageDoc(ctx, row);
        if ("missing" in mapped || mapped.kind !== "team") {
          throw new Error(
            `Unable to resolve team award ${keyPart(row.award)}: missing ${
              "missing" in mapped ? mapped.missing : "ownerId"
            }`,
          );
        }
        rows.push(mapped.doc);
      }
      return applyUpsertByCompositeKey(ctx, {
        ...args,
        keyColumns: args.keyColumns.map((column) =>
          column === "teamId" || column === "winnerId" ? "ownerId" : column,
        ),
        rows,
      });
    }

    return applyUpsertByCompositeKey(ctx, args);
  },
});

export const migrateTeamAwardsToOwners = mutationGeneric({
  args: { serverSecret: v.string(), apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const rows = (await ctx.db
      .query(TEAM_AWARDS_TABLE as never)
      .collect()) as ConvexRow[];
    const resolved: Array<{
      row: ConvexRow;
      ownerId: string;
      nomineeIds: string[] | null;
    }> = [];
    const missing: Array<{ id: string; award: unknown; field: string }> = [];

    for (const row of rows) {
      const ownerId = await resolveTeamAwardOwnerId(
        ctx,
        row.seasonId,
        row.ownerId ?? row.teamId,
      );
      const nomineeIds = await resolveAwardNomineeIds(
        ctx,
        "team",
        row.seasonId,
        row.nomineeIds,
      );
      if (!ownerId) {
        missing.push({ id: row._id, award: row.award, field: "ownerId" });
        continue;
      }
      if (nomineeIds === null && normalizeIdList(row.nomineeIds).length > 0) {
        missing.push({ id: row._id, award: row.award, field: "nomineeIds" });
        continue;
      }
      resolved.push({ row, ownerId, nomineeIds });
    }

    if (missing.length > 0) {
      throw new Error(
        `Team award owner migration could not resolve references: ${JSON.stringify(missing)}`,
      );
    }

    let updated = 0;
    let unchanged = 0;
    for (const entry of resolved) {
      const nextNominees = entry.nomineeIds ?? [];
      const changed =
        !equals(entry.row.ownerId, entry.ownerId) ||
        !equals(entry.row.nomineeIds, nextNominees) ||
        entry.row.teamId !== undefined;
      if (!changed) {
        unchanged += 1;
        continue;
      }
      if (args.apply !== true) {
        updated += 1;
        continue;
      }
      await ctx.db.patch(
        entry.row._id as never,
        {
          ownerId: entry.ownerId,
          nomineeIds: nextNominees,
          teamId: undefined,
          updatedAt: Date.now(),
        } as never,
      );
      updated += 1;
    }
    return {
      apply: args.apply === true,
      total: rows.length,
      updated: args.apply === true ? updated : 0,
      wouldUpdate: args.apply === true ? 0 : updated,
      unchanged,
    };
  },
});

export const splitLegacyAwards = mutationGeneric({
  args: { serverSecret: v.string() },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    await deleteAllRows(ctx, PLAYER_AWARDS_TABLE);
    await deleteAllRows(ctx, TEAM_AWARDS_TABLE);

    const legacyAwards = (await ctx.db
      .query(AWARDS_TABLE as never)
      .collect()) as ConvexRow[];
    const missing: Array<{
      legacyId: string | null;
      award: unknown;
      winnerId: unknown;
      field: string;
    }> = [];
    let playerAwards = 0;
    let teamAwards = 0;

    for (const row of legacyAwards) {
      const mapped = await toAwardStorageDoc(ctx, publicRow(row));
      if ("missing" in mapped) {
        missing.push({
          legacyId: normalizeId(row.legacyId),
          award: row.award,
          winnerId: row.winnerId,
          field: mapped.missing,
        });
        continue;
      }

      await ctx.db.insert(mapped.table as never, mapped.doc as never);
      if (mapped.kind === "player") {
        playerAwards += 1;
      } else {
        teamAwards += 1;
      }
    }

    return {
      sourceAwards: legacyAwards.length,
      playerAwards,
      teamAwards,
      missing,
    };
  },
});

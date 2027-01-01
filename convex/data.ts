/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-base-to-string, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import {withFrozenDraft} from "./lib/draftForecast";
import { powerWrites } from "./lib/powerSnapshots";
import type { Id } from "./_generated/dataModel";
import { invalidateDay as invalidateActivityDay } from "./lib/activityDays";
import { normalizeIdList } from "../src/lib/utils/core/ids";
import { checkMatchupPreview } from "./lib/matchupRating";
import { requireServerSecret } from "./lib/auth";
import { listQueryArgs } from "./lib/validators";
import { mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import {
  normalizeTimestampFields,
  timestampFieldsForTable,
} from "./lib/timestamps";
import {
  compatibilityEquals as equals,
  matchesWhere,
  compatibilityQuery,
  compatibilityIndexPlan,
  readCandidateRows,
  readCompatibilityRows,
  finishCompatibilityRead,
} from "./lib/compatibilityRead";
import { rebuildTeamLineup as rebuildLineup } from "./lib/teamLineup";
import { pickDefinedFields } from "./lib/publicProjection";
import { invalidatePerformanceSnapshot } from "./lib/performanceSnapshots";
import { syncPlayerDayPerformanceIndex } from "./lib/playerDayPerformanceIndex";
import { withPlayerGrade } from "./lib/playerGrades";
import { ratingSeason } from "./lib/ratingSeasonYear";
import { requireRatingVersions } from "../src/lib/utils/domain/rating-versions";

// New transactions are detected by the newest-ID guard. In-place asset
// corrections must also invalidate the lookup for newly associated players.
async function invalidateDerivedReads(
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

type Row = Record<string, unknown>;
type ConvexRow = Row & { _id: string; _creationTime: number };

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

function publicRow(row: Row & { _id: string; _creationTime: number }) {
  return {
    ...row,
    id: row._id,
  };
}

const defaultIndexes = ["legacyId"] as const;
const TABLE_INDEX_FIELDS: Record<string, Set<string>> = {
  seasons: new Set(defaultIndexes),
  conferences: new Set(defaultIndexes),
  franchises: new Set(["legacyId", "ownerId", "confId"]),
  teams: new Set(["legacyId", "seasonId", "franchiseId", "confId"]),
  owners: new Set(defaultIndexes),
  players: new Set(["legacyId", "ownerId", "isActive"]),
  playerNhlSalaries: new Set([
    "legacyId",
    "playerId",
    "nhlApiId",
    "seasonStartYear",
  ]),
  contracts: new Set(["legacyId", "playerId", "ownerId", "seasonId"]),
  weeks: new Set(["legacyId", "seasonId"]),
  matchups: new Set([
    "legacyId",
    "seasonId",
    "weekId",
    "homeTeamId",
    "awayTeamId",
  ]),
  events: new Set(["legacyId", "seasonId", "date"]),
  awards: new Set(["legacyId", "seasonId", "winnerId"]),
  playerAwards: new Set(["legacyId", "seasonId", "playerId"]),
  teamAwards: new Set(["legacyId", "seasonId", "ownerId", "teamId"]),
  draftPicks: new Set(["legacyId", "seasonId", "gshlTeamId", "playerId"]),
  nhlTeams: new Set(defaultIndexes),
  playerDayStatLines: new Set([
    "legacyId",
    "seasonId",
    "gshlTeamId",
    "playerId",
    "weekId",
    "date",
  ]),
  playerWeekStatLines: new Set([
    "legacyId",
    "seasonId",
    "gshlTeamId",
    "playerId",
    "weekId",
  ]),
  playerSplitStatLines: new Set([
    "legacyId",
    "seasonId",
    "gshlTeamId",
    "playerId",
    "seasonType",
  ]),
  playerTotalStatLines: new Set([
    "legacyId",
    "seasonId",
    "playerId",
    "seasonType",
  ]),
  playerCareerSplitStatLines: new Set([
    "legacyId",
    "gshlTeamId",
    "playerId",
    "seasonType",
  ]),
  playerCareerTotalStatLines: new Set(["legacyId", "playerId", "seasonType"]),
  playerNhlStatLines: new Set(["legacyId", "seasonId", "playerId"]),
  teamDayStatLines: new Set([
    "legacyId",
    "seasonId",
    "gshlTeamId",
    "weekId",
    "date",
  ]),
  teamWeekStatLines: new Set(["legacyId", "seasonId", "gshlTeamId", "weekId"]),
  teamSeasonStatLines: new Set([
    "legacyId",
    "seasonId",
    "seasonType",
    "gshlTeamId",
  ]),
};

// Upsert scope stays independent of longer read prefixes: batches may differ
// on later compound fields, and every existing incoming key is needed.
function indexesForTable(table: string) {
  return TABLE_INDEX_FIELDS[table] ?? new Set(defaultIndexes);
}
function upsertCandidateWhere(table: string, where?: Record<string, unknown>) {
  if (
    table === "players" &&
    ["isActive", "isSignable", "isResignable"].every(
      (field) => where?.[field] !== undefined,
    )
  ) {
    return Object.fromEntries(
      ["isActive", "isSignable", "isResignable"].map((field) => [
        field,
        where?.[field],
      ]),
    );
  }
  const entry = Object.entries(where ?? {}).find(
    ([field, value]) =>
      value !== undefined &&
      indexesForTable(table).has(field) &&
      !timestampFieldsForTable(table).includes(field),
  );
  return entry ? Object.fromEntries([entry]) : undefined;
}

const TABLE_PAGE_INDEXES: Record<
  string,
  Array<{ name: string; equalityField: string; orderFields: string[] }>
> = {
  players: [
    {
      name: "by_isActive_overallRk",
      equalityField: "isActive",
      orderFields: ["overallRk"],
    },
  ],
  draftPicks: [
    {
      name: "by_seasonId_round_pick",
      equalityField: "seasonId",
      orderFields: ["round", "pick"],
    },
  ],
};

function resolvePageIndex(
  table: string,
  where?: Record<string, unknown>,
  orderBy?: Record<string, "asc" | "desc">,
) {
  const orderFields = Object.keys(orderBy ?? {});
  return TABLE_PAGE_INDEXES[table]?.find(
    (index) =>
      compatibilityIndexPlan(table, where)?.constrainedFields.includes(
        index.equalityField,
      ) &&
      orderFields.length === index.orderFields.length &&
      orderFields.every(
        (field, position) => field === index.orderFields[position],
      ),
  );
}

function normalizeDoc(table: string, input: Row): Row {
  const { id, ...rest } = input;
  delete rest._id;
  delete rest._creationTime;
  return normalizeTimestampFields(table, {
    ...rest,
    legacyId:
      rest.legacyId ??
      (typeof id === "string" || typeof id === "number"
        ? String(id)
        : undefined),
  });
}

function normalizeWhere(
  table: string,
  where: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  return where ? normalizeTimestampFields(table, where) : undefined;
}

function keyPart(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(",");
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value).trim();
  }
  return JSON.stringify(value);
}

function compositeKey(row: Row, columns: readonly string[]): string {
  return columns.map((column) => keyPart(row[column])).join("|");
}

const AWARDS_TABLE = "awards";
const PLAYER_AWARDS_TABLE = "playerAwards";
const TEAM_AWARDS_TABLE = "teamAwards";
const ALL_STAR_AWARDS = new Set(["firstAS", "secondAS", "playoffAS"]);

type AwardKind = "player" | "team";
type UpsertArgs = {
  table: string;
  keyColumns: string[];
  rows: Row[];
  merge?: boolean;
  deleteMissing?: boolean | { filter?: Record<string, unknown> };
};

function isAwardsTable(table: string): boolean {
  return table === AWARDS_TABLE;
}

function isTeamAwardsTable(table: string): boolean {
  return table === TEAM_AWARDS_TABLE;
}

function isAllStarAward(award: unknown): boolean {
  return ALL_STAR_AWARDS.has(String(award ?? ""));
}

function normalizeId(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

async function safeGet(
  ctx: { db: any },
  idValue: unknown,
): Promise<Row | null> {
  const id = normalizeId(idValue);
  if (!id) return null;
  try {
    return ((await ctx.db.get(id as never)) as Row | null) ?? null;
  } catch {
    return null;
  }
}

async function firstByIndex(
  ctx: { db: any },
  table: string,
  field: string,
  value: unknown,
): Promise<ConvexRow | null> {
  const normalized = normalizeId(value);
  if (!normalized) return null;
  return ((await ctx.db
    .query(table as never)
    .withIndex(`by_${field}` as never, (q: any) =>
      q.eq(field as never, normalized),
    )
    .first()) ?? null) as ConvexRow | null;
}

function isPlayerRow(row: Row | null): boolean {
  return Boolean(row && ("fullName" in row || "posGroup" in row));
}

function isOwnerRow(row: Row | null): boolean {
  return Boolean(
    row && "firstName" in row && "lastName" in row && "owing" in row,
  );
}

function isFranchiseRow(row: Row | null): boolean {
  return Boolean(row && "ownerId" in row && "abbr" in row && "isActive" in row);
}

function isTeamRow(row: Row | null): boolean {
  return Boolean(
    row && "seasonId" in row && "franchiseId" in row && "confId" in row,
  );
}

async function resolvePlayerId(
  ctx: { db: any },
  value: unknown,
): Promise<string | null> {
  const normalized = normalizeId(value);
  if (!normalized) return null;

  const direct = await safeGet(ctx, normalized);
  if (isPlayerRow(direct)) return normalized;

  const byLegacyId = await firstByIndex(ctx, "players", "legacyId", normalized);
  return byLegacyId?._id ?? null;
}

async function resolveOwnerId(
  ctx: { db: any },
  value: unknown,
): Promise<string | null> {
  const normalized = normalizeId(value);
  if (!normalized) return null;

  const direct = await safeGet(ctx, normalized);
  if (isOwnerRow(direct)) return normalized;

  if (isPlayerRow(direct) && direct?.legacyId) {
    const ownerByLegacyId = await firstByIndex(
      ctx,
      "owners",
      "legacyId",
      direct.legacyId,
    );
    if (ownerByLegacyId) return ownerByLegacyId._id;
  }

  const ownerByLegacyId = await firstByIndex(
    ctx,
    "owners",
    "legacyId",
    normalized,
  );
  return ownerByLegacyId?._id ?? null;
}

async function resolveFranchiseId(
  ctx: { db: any },
  value: unknown,
): Promise<string | null> {
  const normalized = normalizeId(value);
  if (!normalized) return null;

  const direct = await safeGet(ctx, normalized);
  if (isFranchiseRow(direct)) return normalized;

  const byLegacyId = await firstByIndex(
    ctx,
    "franchises",
    "legacyId",
    normalized,
  );
  if (byLegacyId) return byLegacyId._id;

  const ownerId = await resolveOwnerId(ctx, normalized);
  if (!ownerId) return null;

  const byOwnerId = await firstByIndex(ctx, "franchises", "ownerId", ownerId);
  return byOwnerId?._id ?? null;
}

async function resolveTeamIdFromPlayer(
  ctx: { db: any },
  seasonId: unknown,
  playerId: unknown,
): Promise<string | null> {
  const normalizedSeasonId = normalizeId(seasonId);
  const normalizedPlayerId = normalizeId(playerId);
  if (!normalizedSeasonId || !normalizedPlayerId) return null;

  const playerTotals = (await ctx.db
    .query("playerTotalStatLines" as never)
    .withIndex("by_playerId" as never, (q: any) =>
      q.eq("playerId" as never, normalizedPlayerId),
    )
    .collect()) as ConvexRow[];

  for (const row of playerTotals) {
    if (!equals(row.seasonId, normalizedSeasonId)) continue;
    for (const teamId of normalizeIdList(row.gshlTeamIds)) {
      const team = await safeGet(ctx, teamId);
      if (isTeamRow(team) && equals(team?.seasonId, normalizedSeasonId)) {
        return teamId;
      }
    }
  }

  return null;
}

async function resolveTeamIdFromOwner(
  ctx: { db: any },
  seasonId: unknown,
  ownerId: unknown,
): Promise<string | null> {
  const normalizedSeasonId = normalizeId(seasonId);
  const normalizedOwnerId = normalizeId(ownerId);
  if (!normalizedSeasonId || !normalizedOwnerId) return null;

  const franchise = await firstByIndex(
    ctx,
    "franchises",
    "ownerId",
    normalizedOwnerId,
  );
  if (!franchise) return null;

  const seasonTeams = (await ctx.db
    .query("teams" as never)
    .withIndex("by_seasonId" as never, (q: any) =>
      q.eq("seasonId" as never, normalizedSeasonId),
    )
    .collect()) as ConvexRow[];
  const matchingTeam = seasonTeams.find((team) =>
    equals(team.franchiseId, franchise._id),
  );
  return matchingTeam?._id ?? null;
}

async function resolveTeamIdFromPlayerContract(
  ctx: { db: any },
  seasonId: unknown,
  playerId: unknown,
): Promise<string | null> {
  const normalizedSeasonId = normalizeId(seasonId);
  const normalizedPlayerId = normalizeId(playerId);
  if (!normalizedSeasonId || !normalizedPlayerId) return null;

  const contracts = (await ctx.db
    .query("contracts" as never)
    .withIndex("by_playerId" as never, (q: any) =>
      q.eq("playerId" as never, normalizedPlayerId),
    )
    .collect()) as ConvexRow[];
  const matchingContract = contracts.find((contract) =>
    equals(contract.seasonId, normalizedSeasonId),
  );
  if (!matchingContract) return null;

  return resolveTeamIdFromOwner(
    ctx,
    normalizedSeasonId,
    matchingContract.ownerId,
  );
}

async function resolveTeamIdFromPlayerOwner(
  ctx: { db: any },
  seasonId: unknown,
  player: Row | null,
): Promise<string | null> {
  const normalizedSeasonId = normalizeId(seasonId);
  const ownerId = normalizeId(player?.ownerId);
  if (!normalizedSeasonId || !ownerId) return null;
  return resolveTeamIdFromOwner(ctx, normalizedSeasonId, ownerId);
}

async function resolveTeamAwardOwnerId(
  ctx: { db: any },
  seasonId: unknown,
  value: unknown,
): Promise<string | null> {
  const normalizedSeasonId = normalizeId(seasonId);
  const normalizedValue = normalizeId(value);
  if (!normalizedSeasonId || !normalizedValue) return null;

  const direct = await safeGet(ctx, normalizedValue);
  if (isOwnerRow(direct)) return normalizedValue;

  if (isTeamRow(direct) && equals(direct?.seasonId, normalizedSeasonId)) {
    const franchise = await safeGet(ctx, direct?.franchiseId);
    return resolveOwnerId(ctx, franchise?.ownerId);
  }

  if (isPlayerRow(direct)) {
    const playerTeamId = await resolveTeamIdFromPlayer(
      ctx,
      normalizedSeasonId,
      normalizedValue,
    );
    if (playerTeamId) {
      const team = await safeGet(ctx, playerTeamId);
      const franchise = await safeGet(ctx, team?.franchiseId);
      const ownerId = await resolveOwnerId(ctx, franchise?.ownerId);
      if (ownerId) return ownerId;
    }

    const contractTeamId = await resolveTeamIdFromPlayerContract(
      ctx,
      normalizedSeasonId,
      normalizedValue,
    );
    if (contractTeamId) {
      const team = await safeGet(ctx, contractTeamId);
      const franchise = await safeGet(ctx, team?.franchiseId);
      const ownerId = await resolveOwnerId(ctx, franchise?.ownerId);
      if (ownerId) return ownerId;
    }

    const ownerTeamId = await resolveTeamIdFromPlayerOwner(
      ctx,
      normalizedSeasonId,
      direct,
    );
    if (ownerTeamId) {
      const team = await safeGet(ctx, ownerTeamId);
      const franchise = await safeGet(ctx, team?.franchiseId);
      const ownerId = await resolveOwnerId(ctx, franchise?.ownerId);
      if (ownerId) return ownerId;
    }
  }

  const teamByLegacyId = await firstByIndex(
    ctx,
    "teams",
    "legacyId",
    normalizedValue,
  );
  if (teamByLegacyId && equals(teamByLegacyId.seasonId, normalizedSeasonId)) {
    const franchise = await safeGet(ctx, teamByLegacyId.franchiseId);
    return resolveOwnerId(ctx, franchise?.ownerId);
  }

  const playerByLegacyId = await firstByIndex(
    ctx,
    "players",
    "legacyId",
    normalizedValue,
  );
  if (playerByLegacyId) {
    const playerTeamId = await resolveTeamIdFromPlayer(
      ctx,
      normalizedSeasonId,
      playerByLegacyId._id,
    );
    if (playerTeamId) {
      const team = await safeGet(ctx, playerTeamId);
      const franchise = await safeGet(ctx, team?.franchiseId);
      const ownerId = await resolveOwnerId(ctx, franchise?.ownerId);
      if (ownerId) return ownerId;
    }

    const contractTeamId = await resolveTeamIdFromPlayerContract(
      ctx,
      normalizedSeasonId,
      playerByLegacyId._id,
    );
    if (contractTeamId) {
      const team = await safeGet(ctx, contractTeamId);
      const franchise = await safeGet(ctx, team?.franchiseId);
      const ownerId = await resolveOwnerId(ctx, franchise?.ownerId);
      if (ownerId) return ownerId;
    }

    const ownerTeamId = await resolveTeamIdFromPlayerOwner(
      ctx,
      normalizedSeasonId,
      playerByLegacyId,
    );
    if (ownerTeamId) {
      const team = await safeGet(ctx, ownerTeamId);
      const franchise = await safeGet(ctx, team?.franchiseId);
      const ownerId = await resolveOwnerId(ctx, franchise?.ownerId);
      if (ownerId) return ownerId;
    }
  }

  const franchiseId = await resolveFranchiseId(ctx, normalizedValue);
  if (!franchiseId) return null;
  const franchise = await safeGet(ctx, franchiseId);
  return resolveOwnerId(ctx, franchise?.ownerId);
}

async function resolveAwardNomineeIds(
  ctx: { db: any },
  kind: AwardKind,
  seasonId: unknown,
  value: unknown,
): Promise<string[] | null> {
  const values = normalizeIdList(value);
  if (values.length === 0) return Array.isArray(value) ? [] : null;

  const resolved: string[] = [];
  for (const entry of values) {
    const id =
      kind === "player"
        ? await resolvePlayerId(ctx, entry)
        : await resolveTeamAwardOwnerId(ctx, seasonId, entry);
    if (!id) return null;
    resolved.push(id);
  }
  return resolved;
}

async function toAwardStorageDoc(
  ctx: { db: any },
  rawRow: Row,
): Promise<
  | { table: typeof PLAYER_AWARDS_TABLE; kind: "player"; doc: Row }
  | { table: typeof TEAM_AWARDS_TABLE; kind: "team"; doc: Row }
  | { missing: string }
> {
  const row = normalizeDoc(AWARDS_TABLE, rawRow);
  const seasonId = normalizeId(row.seasonId);
  const award = normalizeId(row.award);
  if (!seasonId) return { missing: "seasonId" };
  if (!award) return { missing: "award" };

  const common = {
    ...(typeof row.legacyId === "string" ? { legacyId: row.legacyId } : {}),
    seasonId,
    award,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };

  if (isAllStarAward(award)) {
    const playerId = await resolvePlayerId(ctx, row.playerId ?? row.winnerId);
    if (!playerId) return { missing: "playerId" };

    const nomineeIds = await resolveAwardNomineeIds(
      ctx,
      "player",
      seasonId,
      row.nomineeIds,
    );

    return {
      table: PLAYER_AWARDS_TABLE,
      kind: "player",
      doc: {
        ...common,
        playerId,
        nomineeIds,
      },
    };
  }

  const ownerId = await resolveTeamAwardOwnerId(
    ctx,
    seasonId,
    row.ownerId ?? row.winnerId ?? row.teamId,
  );
  if (!ownerId) return { missing: "ownerId" };

  const nomineeIds = await resolveAwardNomineeIds(
    ctx,
    "team",
    seasonId,
    row.nomineeIds,
  );

  return {
    table: TEAM_AWARDS_TABLE,
    kind: "team",
    doc: {
      ...common,
      ownerId,
      nomineeIds,
    },
  };
}

function publicAwardRow(
  row: Row & { _id: string; _creationTime: number },
  kind: AwardKind,
) {
  const publicValue = publicRow(row) as Row;
  return {
    ...publicValue,
    winnerId: kind === "player" ? publicValue.playerId : publicValue.ownerId,
  };
}

async function publicTeamAwardRow(
  ctx: { db: any },
  row: Row & { _id: string; _creationTime: number },
) {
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
  const publicValue = publicRow(row) as Row;
  return {
    ...publicValue,
    ownerId,
    nomineeIds,
    winnerId: ownerId,
  };
}

function translateAwardWhere(
  where: Record<string, unknown> | undefined,
  kind: AwardKind,
): Record<string, unknown> | undefined {
  if (!where || !("winnerId" in where)) return where;
  const { winnerId, ...rest } = where;
  return {
    ...rest,
    [kind === "player" ? "playerId" : "ownerId"]: winnerId,
  };
}

function translateAwardKeyColumns(
  columns: readonly string[],
  kind: AwardKind,
): string[] {
  return columns.map((column) => {
    if (column !== "winnerId") return column;
    return kind === "player" ? "playerId" : "ownerId";
  });
}

function translateAwardDeleteMissing(
  deleteMissing: UpsertArgs["deleteMissing"],
  kind: AwardKind,
): UpsertArgs["deleteMissing"] {
  if (!deleteMissing || typeof deleteMissing === "boolean")
    return deleteMissing;
  return {
    ...deleteMissing,
    filter: translateAwardWhere(deleteMissing.filter, kind),
  };
}

// Owner and nominee IDs can be resolved from legacy team/player references.
// Only stored, unchanged fields may constrain candidates before that projection.
function teamAwardCandidateWhere(where?: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(where ?? {}).filter(
      ([field]) =>
        field !== "winnerId" && field !== "ownerId" && field !== "nomineeIds",
    ),
  );
}

async function readAwardRows(
  ctx: { db: any },
  args: {
    where?: Record<string, unknown>;
    orderBy?: Record<string, "asc" | "desc">;
    take?: number;
    skip?: number;
  },
): Promise<Row[]> {
  const playerRows = (
    await readCandidateRows(ctx, PLAYER_AWARDS_TABLE, {
      ...args,
      where: translateAwardWhere(args.where, "player"),
    })
  ).map((row) => publicAwardRow(row, "player"));
  const teamRows = await Promise.all(
    (
      await readCandidateRows(ctx, TEAM_AWARDS_TABLE, {
        ...args,
        where: teamAwardCandidateWhere(args.where),
      })
    ).map((row) => publicTeamAwardRow(ctx, row)),
  );
  const splitRows = finishCompatibilityRead<Row>(
    AWARDS_TABLE,
    [...playerRows, ...teamRows],
    { where: args.where, orderBy: args.orderBy },
  );

  const rows =
    splitRows.length > 0
      ? splitRows
      : (await readCandidateRows(ctx, AWARDS_TABLE, args)).map((row) =>
          publicRow(row),
        );

  return finishCompatibilityRead(AWARDS_TABLE, rows, {
    where: args.where,
    orderBy: args.orderBy,
  });
}

async function deleteAllRows(ctx: { db: any }, table: string): Promise<number> {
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
  return rows.length;
}

async function applyUpsertByCompositeKey(ctx: { db: any }, args: UpsertArgs) {
  if (args.table === "matchups" && args.keyColumns.includes("id")) throw Error("Use canonical matchup patches by ID");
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
        if (field === "_id" || field === "_creationTime" || (field === "updatedAt" && row.updatedAt == null)) return false;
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
      deleted += 1;
    }
  }

  await power.flush();
  return {
    updated,
    inserted,
    deleted,
    duplicateDeletes: 0,
    unchanged,
    total: updated + inserted,
  };
}

async function applyAwardsUpsertByCompositeKey(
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

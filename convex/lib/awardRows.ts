/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-base-to-string, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import type { ConvexRow, Row } from "./types/dataRows";
import {
  compatibilityEquals as equals,
  finishCompatibilityRead,
  readCandidateRows,
} from "./compatibilityRead";
import { normalizeIdList } from "../../src/lib/utils/core/ids";
import type { AwardKind } from "./types/awardRows";
import { normalizeDoc, publicRow } from "./dataRows";
import type { UpsertArgs } from "./types/dataWrites";

export const AWARDS_TABLE = "awards";

export const PLAYER_AWARDS_TABLE = "playerAwards";

export const TEAM_AWARDS_TABLE = "teamAwards";

const ALL_STAR_AWARDS = new Set(["firstAS", "secondAS", "playoffAS"]);

export function isAwardsTable(table: string): boolean {
  return table === AWARDS_TABLE;
}

export function isTeamAwardsTable(table: string): boolean {
  return table === TEAM_AWARDS_TABLE;
}

function isAllStarAward(award: unknown): boolean {
  return ALL_STAR_AWARDS.has(String(award ?? ""));
}

export function normalizeId(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

export async function safeGet(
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

export async function resolveTeamAwardOwnerId(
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

export async function resolveAwardNomineeIds(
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

export async function toAwardStorageDoc(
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

export function publicAwardRow(
  row: Row & { _id: string; _creationTime: number },
  kind: AwardKind,
) {
  const publicValue = publicRow(row) as Row;
  return {
    ...publicValue,
    winnerId: kind === "player" ? publicValue.playerId : publicValue.ownerId,
  };
}

export async function publicTeamAwardRow(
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

export function translateAwardKeyColumns(
  columns: readonly string[],
  kind: AwardKind,
): string[] {
  return columns.map((column) => {
    if (column !== "winnerId") return column;
    return kind === "player" ? "playerId" : "ownerId";
  });
}

export function translateAwardDeleteMissing(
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
export function teamAwardCandidateWhere(where?: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(where ?? {}).filter(
      ([field]) =>
        field !== "winnerId" && field !== "ownerId" && field !== "nomineeIds",
    ),
  );
}

export async function readAwardRows(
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

import type { DraftRatingReview } from "../../../../src/lib/types/draft-history";
import {
  isPlayerDayGradeVersion,
  gshlPerformanceRating,
  isGshlRatingPeriod,
  hasPeriodGrade,
  isMarketImpactVersion,
  requireRatingVersions,
} from "../../../../src/lib/utils/domain/gshl-performance-rating";
import { AsyncLocalStorage } from "node:async_hooks";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { env } from "../../env";
import { readHistoricalSeason } from "./historical-season-cache";
import type { DatabaseRecord } from "./records";
import { selectSeasonScope } from "../../../../src/lib/utils/domain/season-scope";
import {
  groupNhlContracts,
  type NhlContractObservation,
} from "../../domains/maintenance/nhl-contracts";
import {
  CONVEX_TABLE_TO_MODEL,
  getConvexTableName,
  type ModelName,
} from "./model-map";

type AnyRow = Record<string, unknown>;
const UTC_DATE_FIELD_NAMES = new Set([
  "birthday",
  "capHitEndDate",
  "date",
  "endDate",
  "expiryDate",
  "nhlSigningDate",
  "signingDate",
  "signingEndDate",
  "startDate",
]);

export type UpsertOptions = {
  merge?: boolean;
  updatedAtColumn?: string;
  createdAtColumn?: string;
  idColumn?: string;
  generateId?: () => string;
  deleteMissing?: boolean | { filter?: Record<string, unknown> };
  diagnostics?: boolean | { maxSamples?: number; maxFieldsPerSample?: number };
};

export type UpsertResult = {
  updated: number;
  inserted: number;
  deleted: number;
  duplicateDeletes: number;
  unchanged: number;
  total: number;
  diagnostics?: {
    changedColumns: Array<{ column: string; count: number }>;
    sampleUpdates: unknown[];
  };
};

const refs = {
  listPage: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null; hasMore: boolean }
  >("data:listPage"),
  list: makeFunctionReference<"query", Record<string, unknown>, AnyRow[]>(
    "data:list",
  ),
  playerDayBackfillPage: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null; hasMore: boolean }
  >("yahooBackfill:listPlayerDayRows"),
  dailyPlayers: makeFunctionReference<
    "query",
    Record<string, unknown>,
    AnyRow[]
  >("maintenanceScope:dailyPlayers"),
  unlinkedDailyPlayers: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null }
  >("maintenanceScope:unlinkedDailyPlayers"),
  maintenanceWeekPage: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null; hasMore: boolean }
  >("maintenanceScope:listWeekRows"),
  maintenanceSeasonPage: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null; hasMore: boolean }
  >("maintenanceScope:listSeasonRows"),
  latestPlayerDayDate: makeFunctionReference<
    "query",
    Record<string, unknown>,
    string | null
  >("maintenanceScope:latestPlayerDayDate"),
  playerDayDatePage: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null; hasMore: boolean }
  >("maintenanceScope:listPlayerDayDateRows"),
  latestPlayerDayPositions: makeFunctionReference<
    "query",
    Record<string, unknown>,
    AnyRow[]
  >("maintenanceScope:latestPlayerDayPositions"),
  maintenanceAggregatePage: makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: AnyRow[]; nextCursor: string | null; hasMore: boolean }
  >("maintenanceScope:listAggregateRows"),
  maintenanceAggregateUpsert: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { updated: number; inserted: number }
  >("maintenanceScope:upsertAggregateRows"),
  maintenanceAggregateDelete: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { deleted: number }
  >("maintenanceScope:deleteAggregateRows"),
  maintenancePatchRows: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { updated: number }
  >("maintenanceScope:patchRowsById"),
  snapshot: makeFunctionReference<
    "query",
    Record<string, unknown>,
    Record<string, AnyRow[]>
  >("data:snapshot"),
  updateById: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    AnyRow
  >("data:updateById"),
  upsertByCompositeKey: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    UpsertResult
  >("data:upsertByCompositeKey"),
  activity: makeFunctionReference<"query", Record<string, unknown>, AnyRow[]>(
    "frontend:activity",
  ),
  archiveGet: makeFunctionReference<
    "query",
    Record<string, unknown>,
    AnyRow | null
  >("playerDayArchive:getArchiveState"),
  archiveBegin: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    string
  >("playerDayArchive:beginArchive"),
  archiveUpsertHighlights: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { updated: number; inserted: number }
  >("playerDayArchive:upsertHighlightsBatch"),
  archiveRemoveStaleHighlights: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { deleted: number }
  >("playerDayArchive:removeStaleHighlightsBatch"),
  archiveFinalize: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    AnyRow
  >("playerDayArchive:finalizeVerification"),
  archivePrepareDeletion: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    AnyRow
  >("playerDayArchive:prepareDeletion"),
  archiveDeleteBatch: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { deleted: number; missing: number }
  >("playerDayArchive:deleteVerifiedSourceBatch"),
  archiveCompleteDeletion: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    AnyRow
  >("playerDayArchive:completeDeletion"),
  archiveCompleteRestore: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    AnyRow
  >("playerDayArchive:completeRestore"),
  archiveMarkFailed: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    AnyRow
  >("playerDayArchive:markFailed"),
};

let client: ConvexHttpClient | null = null;
let configuredTarget: "development" | "production" | null = null;

function productionUrlFromDeployment(): string | null {
  const deployment =
    env.CONVEX_DEPLOYMENT?.trim() ||
    env.CONVEX_DEPLOY_KEY?.split("|", 1)[0]?.trim();
  if (!deployment?.startsWith("prod:")) return null;
  const deploymentName = deployment.slice("prod:".length).trim();
  return deploymentName ? `https://${deploymentName}.convex.cloud` : null;
}

function resolveConvexUrl(): string {
  const target = configuredTarget ?? env.GSHL_CONVEX_TARGET;
  if (target === "production") {
    const url = env.CONVEX_PROD_URL ?? productionUrlFromDeployment();
    if (!url) {
      throw new Error(
        "Production-backed scripts require CONVEX_PROD_URL, a prod: CONVEX_DEPLOYMENT, or a production CONVEX_DEPLOY_KEY. Refusing to fall back to a development deployment.",
      );
    }
    return url;
  }

  const url = env.NEXT_PUBLIC_CONVEX_URL ?? env.CONVEX_URL;
  if (!url) {
    throw new Error(
      "Non-production Convex scripts require NEXT_PUBLIC_CONVEX_URL or CONVEX_URL.",
    );
  }
  return url;
}

export function configureConvexTarget(target: "development" | "production") {
  if (client && configuredTarget !== target) {
    throw new Error(
      "Convex target cannot change after the client is initialized",
    );
  }
  configuredTarget = target;
}

/** The two calls operator code makes; a Convex action can supply its own. */
export type ConvexCaller = Pick<ConvexHttpClient, "query" | "mutation">;
const callerScope = new AsyncLocalStorage<ConvexCaller>();

/** Runs operator code against the given caller instead of an HTTP client. */
export function withConvexCaller<T>(
  caller: ConvexCaller,
  run: () => Promise<T>,
): Promise<T> {
  return callerScope.run(caller, run);
}

function getClient(): ConvexCaller {
  const scoped = callerScope.getStore();
  if (scoped) return scoped;
  client ??= new ConvexHttpClient(resolveConvexUrl());
  return client;
}

function serverArgs(args: Record<string, unknown>): Record<string, unknown> {
  if (!env.CONVEX_SERVER_SECRET) {
    throw new Error("CONVEX_SERVER_SECRET is required for Convex scripts.");
  }
  return { ...args, serverSecret: env.CONVEX_SERVER_SECRET };
}

/** Calls a server function by name with the operator credential. */
export function callServerQuery<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  return getClient().query(
    makeFunctionReference<"query", Record<string, unknown>, T>(name),
    serverArgs(args),
  );
}

export function callServerMutation<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  return getClient().mutation(
    makeFunctionReference<"mutation", Record<string, unknown>, T>(name),
    serverArgs(args),
  );
}

export type NhlContractWriteSummary = {
  contractsInserted: number;
  contractsUpdated: number;
  seasonsInserted: number;
  seasonsUpdated: number;
  seasonsUnchanged: number;
};

export async function syncNhlContractHistory(
  rows: readonly NhlContractObservation[],
  apply = false,
  onProgress?: (completed: number, total: number) => void,
): Promise<NhlContractWriteSummary> {
  const summary: NhlContractWriteSummary = {
    contractsInserted: 0,
    contractsUpdated: 0,
    seasonsInserted: 0,
    seasonsUpdated: 0,
    seasonsUnchanged: 0,
  };
  const previewRef = makeFunctionReference<
    "query",
    Record<string, unknown>,
    NhlContractWriteSummary
  >("nhlContracts:preview");
  const upsertRef = makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    NhlContractWriteSummary
  >("nhlContracts:upsert");
  const groups = groupNhlContracts(rows);
  // Groups have distinct contract identities and never modify player records.
  // Bound concurrency so large historical imports do not flood the deployment.
  for (let offset = 0; offset < groups.length; offset += 4) {
    const results = await Promise.all(
      groups.slice(offset, offset + 4).map(async (group) => {
        const args = serverArgs({ rows: group });
        return apply
          ? await getClient().mutation(upsertRef, args)
          : await getClient().query(previewRef, args);
      }),
    );
    for (const result of results) {
      for (const key of Object.keys(summary) as Array<
        keyof NhlContractWriteSummary
      >)
        summary[key] += result[key];
    }
    onProgress?.(Math.min(offset + 4, groups.length), groups.length);
  }
  return summary;
}

function hydrateRow<T>(row: AnyRow): T {
  const hydrated: AnyRow = { ...row };
  for (const [key, value] of Object.entries(hydrated)) {
    if (key.endsWith("At") && typeof value === "string" && value.trim()) {
      const date = new Date(value);
      hydrated[key] = Number.isNaN(date.getTime()) ? value : date;
      continue;
    }
    if (key.endsWith("At") && typeof value === "number") {
      hydrated[key] = new Date(value);
      continue;
    }
    if (typeof value === "number" && UTC_DATE_FIELD_NAMES.has(key)) {
      hydrated[key] = new Date(value).toISOString().slice(0, 10);
    }
  }
  return hydrated as T;
}

function toConvexValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toConvexValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, entry]) =>
        entry === undefined ? [] : [[key, toConvexValue(entry)]],
      ),
    );
  }
  return value;
}

function compactRecord(
  record: Record<string, unknown>,
): Record<string, unknown> {
  return toConvexValue(record) as Record<string, unknown>;
}

/**
 * Send a calibrated grade and its version as one pair. Without one, send
 * neither: the Convex write keeps the stored pair or grades the contribution.
 */
export function compactRatedRecord(model: ModelName, row: AnyRow): AnyRow {
  const record = compactRecord(row);
  const table = getConvexTableName(model);
  requireRatingVersions(table, record);
  if (!table.startsWith("player") || !isGshlRatingPeriod(table)) return record;
  delete record.performanceValue;
  if (!isMarketImpactVersion(record.ratingVersion)) return record;
  if (
    typeof record.Rating !== "number" ||
    !Number.isFinite(record.Rating) ||
    !Number.isSafeInteger(record.ratingAppearances) ||
    Number(record.ratingAppearances) < 0
  )
    throw Error("Incomplete market rating");
  if (hasPeriodGrade(record, table)) {
    const grade = gshlPerformanceRating(record, table);
    if ((grade !== null) !== Boolean(record.ratingAppearances))
      throw Error("Invalid positional grade");
    return { ...record, performanceRating: grade };
  }
  // Rating-only patches omit GP. Preserve the calibrated grade, including
  // an explicit null for a disputed source line.
  if (
    table === "playerDayStatLines" &&
    record.ratingAppearances === 1 &&
    isPlayerDayGradeVersion(record.performanceRatingVersion)
  ) {
    const grade = record.performanceRating;
    if (
      grade !== null &&
      (typeof grade !== "number" ||
        !Number.isFinite(grade) ||
        grade < 0 ||
        grade > 100)
    )
      throw Error("Invalid player day grade");
    return record;
  }
  delete record.performanceRating;
  delete record.performanceRatingVersion;
  return record;
}

export async function fetchDailyPlayers(
  roster: string[],
  participants: string[],
) {
  const players = new Map<string, AnyRow>();
  const ids = [...new Set(participants)];
  const playerIds = [...new Set(roster.filter(Boolean))];
  const add = (rows: AnyRow[]) => {
    for (const row of rows) players.set(String(row.id), row);
  };
  try {
    for (const [key, values] of [
      ["playerIds", playerIds],
      ["nhlIds", ids.filter(Boolean)],
    ] as const) {
      for (let i = 0; i < values.length; i += 100) {
        add(
          await getClient().query(
            refs.dailyPlayers,
            serverArgs({
              playerIds: [],
              nhlIds: [],
              [key]: values.slice(i, i + 100),
            }),
          ),
        );
      }
    }
    const found = new Set(
      [...players.values()]
        .map((row) => String(row.nhlApiId ?? ""))
        .filter(Boolean),
    );
    if (ids.some((id) => !found.has(id))) {
      let cursor: string | null = null;
      do {
        const page: { items: AnyRow[]; nextCursor: string | null } =
          await getClient().query(
            refs.unlinkedDailyPlayers,
            serverArgs({ cursor }),
          );
        add(page.items);
        if (page.nextCursor && page.nextCursor === cursor)
          throw new Error("Daily identity cursor did not advance");
        cursor = page.nextCursor;
      } while (cursor);
    }
    return [...players.values()];
  } catch (error) {
    // The installed worker can update before the Convex deployment.
    if (
      error instanceof Error &&
      /Could not find public function.*maintenanceScope:(dailyPlayers|unlinkedDailyPlayers)/i.test(
        error.message,
      )
    )
      return fetchModel("Player");
    throw error;
  }
}

export async function fetchModel<T extends AnyRow>(
  model: ModelName,
  options: { includeNhlOnly?: boolean; fields?: string[] } = {},
): Promise<T[]> {
  // Full player documents exceed the execution budget for a single data:list.
  // Keep projected reads on the server so identity lookups stay lightweight.
  if (model === "Player" && !options.fields) {
    const players: T[] = [];
    let cursor: string | undefined;
    do {
      const page = await getClient().query(
        refs.listPage,
        serverArgs({
          table: getConvexTableName(model),
          limit: 50,
          ...(cursor ? { cursor } : {}),
        }),
      );
      players.push(...page.items.map(hydrateRow<T>));
      if (!page.hasMore) break;
      if (!page.nextCursor || page.nextCursor === cursor)
        throw new Error("Player pagination did not advance");
      cursor = page.nextCursor;
    } while (cursor);
    return players;
  }
  const rows = await getClient().query(
    refs.list,
    serverArgs({
      table: getConvexTableName(model),
      ...(options.fields ? { fields: options.fields } : {}),
    }),
  );
  const hydrated = rows.map(hydrateRow<T>);
  return model === "Season" ? selectSeasonScope(hydrated, options) : hydrated;
}

function draftCutoff(draftStartAt: unknown) {
  return draftStartAt instanceof Date
    ? draftStartAt.getTime()
    : typeof draftStartAt === "number"
      ? draftStartAt
      : Date.parse(String(draftStartAt));
}
export function readTeamDraftInputs<T extends AnyRow>(
  seasonId: string,
  draftStartAt: unknown,
) {
  const cutoff = draftCutoff(draftStartAt);
  return getClient().query(
    makeFunctionReference<
      "query",
      Record<string, unknown>,
      { teamIds: string[]; picks: T[] }
    >("gshlImpactRatings:readTeamDraftInputs"),
    serverArgs({ seasonId, ...(Number.isFinite(cutoff) ? { cutoff } : {}) }),
  );
}

export function previewDraftRatings(seasonId: string) {
  return getClient().query(
    makeFunctionReference<"query", Record<string, unknown>, DraftRatingReview>(
      "gshlImpactRatings:previewDraftRatings",
    ),
    serverArgs({ seasonId }),
  );
}
export function publishDraftRatings(seasonId: string, revision: string) {
  return getClient().mutation(
    makeFunctionReference<"mutation", Record<string, unknown>, number>(
      "gshlImpactRatings:publishDraftRatings",
    ),
    serverArgs({ seasonId, revision }),
  );
}

export async function fetchSeasonDraftPicks<T extends AnyRow>(
  seasonId: string,
  draftStartAt?: unknown,
): Promise<T[]> {
  const cutoff = draftCutoff(draftStartAt);
  const rows = await getClient().query(
    refs.list,
    serverArgs({
      table: "draftPicks",
      where: { seasonId },
      ...(Number.isFinite(cutoff) ? { draftCutoff: cutoff } : {}),
    }),
  );
  return rows.map(hydrateRow<T>);
}

export async function fetchRawPlayerDaySeason(
  seasonId: string,
): Promise<AnyRow[]> {
  const rows: AnyRow[] = [];
  let cursor: string | null = null;
  do {
    const page: {
      items: AnyRow[];
      nextCursor: string | null;
      hasMore: boolean;
    } = await getClient().query(
      refs.maintenanceSeasonPage,
      serverArgs({ table: "playerDayStatLines", seasonId, cursor }),
    );
    rows.push(...page.items);
    cursor = page.hasMore ? page.nextCursor : null;
  } while (cursor);
  return rows;
}

export async function fetchSeasonActivity(seasonId: string): Promise<AnyRow[]> {
  return getClient().query(refs.activity, { seasonId, take: 30 });
}

export async function getPlayerDayArchiveState(
  seasonId: string,
): Promise<AnyRow | null> {
  return getClient().query(refs.archiveGet, serverArgs({ seasonId }));
}

export async function beginPlayerDayArchive(args: AnyRow): Promise<string> {
  return getClient().mutation(refs.archiveBegin, serverArgs(args));
}

export async function upsertPlayerDayHighlights(
  seasonId: string,
  sourceChecksum: string,
  rows: readonly AnyRow[],
): Promise<void> {
  for (let offset = 0; offset < rows.length; offset += 20) {
    await getClient().mutation(
      refs.archiveUpsertHighlights,
      serverArgs({
        seasonId,
        sourceChecksum,
        rows: rows.slice(offset, offset + 20).map(compactRecord),
      }),
    );
  }
}

export async function removeStalePlayerDayHighlights(
  seasonId: string,
  sourceChecksum: string,
): Promise<void> {
  for (;;) {
    const result = await getClient().mutation(
      refs.archiveRemoveStaleHighlights,
      serverArgs({ seasonId, sourceChecksum }),
    );
    if (!result.deleted) return;
  }
}

export async function finalizePlayerDayArchive(
  seasonId: string,
  sourceChecksum: string,
): Promise<void> {
  await getClient().mutation(
    refs.archiveFinalize,
    serverArgs({ seasonId, sourceChecksum }),
  );
}

export async function preparePlayerDayDeletion(args: AnyRow): Promise<void> {
  await getClient().mutation(refs.archivePrepareDeletion, serverArgs(args));
}

export async function deleteVerifiedPlayerDayBatch(args: AnyRow) {
  return getClient().mutation(refs.archiveDeleteBatch, serverArgs(args));
}

export async function completePlayerDayDeletion(
  seasonId: string,
  sourceChecksum: string,
): Promise<void> {
  await getClient().mutation(
    refs.archiveCompleteDeletion,
    serverArgs({ seasonId, sourceChecksum }),
  );
}

export async function completePlayerDayRestore(
  seasonId: string,
  sourceChecksum: string,
): Promise<void> {
  await getClient().mutation(
    refs.archiveCompleteRestore,
    serverArgs({ seasonId, sourceChecksum }),
  );
}

export async function markPlayerDayArchiveFailed(seasonId: string) {
  return getClient().mutation(refs.archiveMarkFailed, serverArgs({ seasonId }));
}

export async function fetchPlayerDaySeason<T extends AnyRow>(
  seasonId: string | number,
): Promise<T[]> {
  return fetchSeasonModel<T>("PlayerDayStatLine", String(seasonId));
}

export async function fetchPlayerDayWeeks<T extends AnyRow>(
  seasonId: string | number,
  weekIds: readonly string[],
  teamIds: readonly string[] = [],
): Promise<T[]> {
  const rows: T[] = [];
  for (const weekId of new Set(weekIds)) {
    const teamScopes =
      teamIds.length > 0 ? Array.from(new Set(teamIds)) : [null];
    for (const gshlTeamId of teamScopes) {
      let cursor: string | null = null;
      do {
        const args: Record<string, unknown> = {
          seasonId: String(seasonId),
          weekId,
          cursor,
        };
        if (gshlTeamId) args.gshlTeamId = gshlTeamId;
        const page = await getClient().query(
          refs.playerDayBackfillPage,
          serverArgs(args),
        );
        rows.push(...page.items.map(hydrateRow<T>));
        cursor = page.hasMore ? page.nextCursor : null;
      } while (cursor);
    }
  }
  return rows;
}

export async function fetchWeekScopedModel<T extends AnyRow>(
  model: Extract<
    ModelName,
    | "Matchup"
    | "PlayerDayStatLine"
    | "PlayerWeekStatLine"
    | "TeamDayStatLine"
    | "TeamWeekStatLine"
  >,
  seasonId: string,
  weekIds: readonly string[],
  teamIds: readonly string[] = [],
): Promise<T[]> {
  const rows: T[] = [];
  for (const weekId of new Set(weekIds)) {
    const teamScopes =
      teamIds.length > 0 ? Array.from(new Set(teamIds)) : [null];
    for (const gshlTeamId of teamScopes) {
      let cursor: string | null = null;
      do {
        const args: Record<string, unknown> = { seasonId, weekId, cursor };
        if (gshlTeamId) args.gshlTeamId = gshlTeamId;
        const page = await getClient().query(
          refs.maintenanceWeekPage,
          serverArgs({
            ...args,
            table: getConvexTableName(model),
          }),
        );
        rows.push(...page.items.map(hydrateRow<T>));
        cursor = page.hasMore ? page.nextCursor : null;
      } while (cursor);
    }
  }
  return rows;
}

export async function fetchPlayerNhlSeason<T extends AnyRow>(
  seasonId: string,
): Promise<T[]> {
  return fetchSeasonModel<T>("PlayerNHLStatLine", seasonId);
}

export async function fetchLatestPlayerDayDate(
  seasonId: string,
  onOrBefore: string,
): Promise<string | null> {
  return getClient().query(
    refs.latestPlayerDayDate,
    serverArgs({ seasonId, onOrBefore }),
  );
}

export async function fetchPlayerDayDate<T extends AnyRow>(
  seasonId: string,
  date: string,
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  do {
    const page: {
      items: AnyRow[];
      nextCursor: string | null;
      hasMore: boolean;
    } = await getClient().query(
      refs.playerDayDatePage,
      serverArgs({ seasonId, date, cursor }),
    );
    rows.push(...page.items.map(hydrateRow<T>));
    cursor = page.hasMore ? page.nextCursor : null;
  } while (cursor);
  return rows;
}

export async function fetchLatestPlayerDayPositions<T extends AnyRow>(
  seasonId: string,
  playerIds: readonly string[],
): Promise<T[]> {
  const rows: T[] = [];
  const uniquePlayerIds = [...new Set(playerIds.filter(Boolean))];
  for (let offset = 0; offset < uniquePlayerIds.length; offset += 100) {
    const batch = uniquePlayerIds.slice(offset, offset + 100);
    let result: AnyRow[] | null = null;
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        result = await getClient().query(
          refs.latestPlayerDayPositions,
          serverArgs({ seasonId, playerIds: batch }),
        );
        break;
      } catch (error) {
        lastError = error;
        if (attempt < 3) {
          await new Promise((resolve) =>
            setTimeout(resolve, 250 * 2 ** (attempt - 1)),
          );
        }
      }
    }
    if (!result) {
      throw new Error(
        `[production-convex] Could not read latest PlayerDay positions for season ${seasonId}, player batch ${offset + 1}-${offset + batch.length} after 3 attempts. ${lastError instanceof Error ? lastError.message : String(lastError)}`,
        { cause: lastError },
      );
    }
    rows.push(...result.map(hydrateRow<T>));
  }
  return rows;
}

export type SeasonScopedModelName = Extract<
  ModelName,
  | "Week"
  | "Team"
  | "Matchup"
  | "PlayerDayStatLine"
  | "PlayerWeekStatLine"
  | "PlayerSplitStatLine"
  | "PlayerTotalStatLine"
  | "PlayerNHLStatLine"
  | "TeamDayStatLine"
  | "TeamWeekStatLine"
  | "TeamSeasonStatLine"
>;

export function careerCacheTarget() {
  return configuredTarget ?? env.GSHL_CONVEX_TARGET ?? "development";
}

export async function careerSourceRevisions(seasonIds: string[]) {
  const ref = makeFunctionReference<
    "query",
    Record<string, unknown>,
    { seasonId: string; splits: number; totals: number }[]
  >("maintenanceScope:careerSourceRevisions");
  return getClient().query(ref, serverArgs({ seasonIds }));
}

export async function fetchSeasonModel<T extends AnyRow>(
  model: SeasonScopedModelName,
  seasonId: string,
  includePowerObservations = false,
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  try {
    do {
      const page: {
        items: AnyRow[];
        nextCursor: string | null;
        hasMore: boolean;
      } = await getClient().query(
        refs.maintenanceSeasonPage,
        serverArgs({
          table: getConvexTableName(model),
          seasonId,
          ...(includePowerObservations ? { includePowerObservations } : {}),
          cursor,
        }),
      );
      rows.push(...page.items.map(hydrateRow<T>));
      cursor = page.hasMore ? page.nextCursor : null;
    } while (cursor);
  } catch (error) {
    throw new Error(
      `[production-convex] maintenanceScope:listSeasonRows failed for ${model}, season ${seasonId}. Run "npx convex deploy" if the maintenance functions changed. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  return rows;
}

export type AggregateModelName = Extract<
  ModelName,
  | "PlayerDayStatLine"
  | "PlayerWeekStatLine"
  | "PlayerSplitStatLine"
  | "PlayerTotalStatLine"
  | "PlayerCareerSplitStatLine"
  | "PlayerCareerTotalStatLine"
  | "PlayerNHLStatLine"
  | "TeamDayStatLine"
  | "TeamWeekStatLine"
  | "TeamSeasonStatLine"
>;

export async function fetchCachedCareerRows(
  model: "PlayerSplitStatLine" | "PlayerTotalStatLine" | "PlayerNHLStatLine",
  seasonId: string,
): Promise<DatabaseRecord[]> {
  const table = getConvexTableName(model);
  const rows = await readHistoricalSeason<DatabaseRecord>(
    [
      callerScope.getStore() ? "hosted" : resolveConvexUrl(),
      table,
      seasonId,
    ],
    (knownDigest) =>
      getClient().query(
        makeFunctionReference<"query">("maintenanceScope:historicalSeasonRows"),
        serverArgs({
          table,
          seasonId,
          ...(knownDigest ? { knownDigest } : {}),
        }),
      ),
  );
  if (rows) return rows.map(hydrateRow<DatabaseRecord>);
  return model === "PlayerNHLStatLine"
    ? fetchSeasonModel<DatabaseRecord>(model,seasonId)
    : fetchAggregateRows<DatabaseRecord>(model, seasonId);
}

export async function fetchAggregateRows<T extends AnyRow>(
  model: AggregateModelName,
  seasonId?: string,
  { raw = false } = {},
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  do {
    const args: Record<string, unknown> = {
      table: getConvexTableName(model),
      cursor,
    };
    if (seasonId) args.seasonId = seasonId;
    const page: {
      items: AnyRow[];
      nextCursor: string | null;
      hasMore: boolean;
    } = await getClient().query(
      refs.maintenanceAggregatePage,
      serverArgs(args),
    );
    rows.push(...(raw ? (page.items as T[]) : page.items.map(hydrateRow<T>)));
    cursor = page.hasMore ? page.nextCursor : null;
  } while (cursor);
  return rows;
}

export async function applyNhlSeasonGrades(
  seasonId: string,
  rows: {
    id: string;
    expected: AnyRow;
    next: { seasonRating: number | null };
  }[],
): Promise<number> {
  const ref = makeFunctionReference<"mutation">(
    "gshlImpactRatings:applyMarketBatch",
  );
  let updated = 0;
  let expectedStatsRevision: number | undefined;
  if (rows.some((row) => row.expected.seasonId !== seasonId))
    throw Error("NHL grade batch spans seasons");
  for (let start = 0; start < rows.length; start += 100) {
    const result = await getClient().mutation(
      ref,
      serverArgs({
        table: "playerNhlStatLines",
        publishAfterBatches: true,
        apply: true,
        rows: rows.slice(start, start + 100),
      }),
    );
    updated += Number(result.updated);
    if (result.statsRevision !== undefined)
      expectedStatsRevision = Number(result.statsRevision);
  }
  if (updated)
    await getClient().mutation(
      makeFunctionReference<"mutation">("frontend:rebuildRankings"),
      serverArgs({ seasonId, expectedStatsRevision }),
    );
  return updated;
}

export async function upsertAggregateRows<T extends AnyRow>(
  model: AggregateModelName,
  rows: readonly T[],
): Promise<{ updated: number; inserted: number }> {
  try {
    return await getClient().mutation(
      refs.maintenanceAggregateUpsert,
      serverArgs({
        table: getConvexTableName(model),
        rows: rows.map((row) => compactRatedRecord(model, row)),
      }),
    );
  } catch (error) {
    const errorData =
      typeof error === "object" && error !== null && "data" in error
        ? JSON.stringify((error as { data: unknown }).data)
        : null;
    const message =
      errorData ?? (error instanceof Error ? error.message : String(error));
    throw new Error(
      `[production-convex] maintenanceScope:upsertAggregateRows failed for ${model} (${rows.length} row(s)): ${message}`,
      { cause: error },
    );
  }
}

export async function verifyAggregateMaintenanceFunctions(
  seasonId: string,
): Promise<void> {
  try {
    await Promise.all([
      upsertAggregateRows("PlayerDayStatLine", []),
      fetchSeasonModel("Week", seasonId),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `[stats:aggregate-season] Production Convex does not have the required aggregate maintenance functions available. Run "npx convex deploy" from the repository root, then retry. Preflight error: ${message}`,
      { cause: error },
    );
  }
}

export async function deleteAggregateRows(
  model: AggregateModelName,
  ids: readonly string[],
): Promise<{ deleted: number }> {
  return getClient().mutation(
    refs.maintenanceAggregateDelete,
    serverArgs({ table: getConvexTableName(model), ids }),
  );
}

export async function removeSupersededYahooDays(args: {
  seasonId: string;
  date: string;
  backupSha256: string;
  expected: AnyRow[];
}): Promise<{ deleted: number }> {
  return getClient().mutation(
    makeFunctionReference<
      "mutation",
      Record<string, unknown>,
      { deleted: number }
    >("yahooRosterReconciliation:removeSupersededDays"),
    serverArgs(toConvexValue(args) as Record<string, unknown>),
  );
}

export type MaintenancePatchModelName = Extract<
  ModelName,
  | "PlayerDayStatLine"
  | "PlayerSplitStatLine"
  | "Player"
  | "Matchup"
  | "TeamDayStatLine"
  | "TeamWeekStatLine"
  | "TeamSeasonStatLine"
>;

/** Keep the entire RS award race in one compare-and-set transaction. */
export async function rebuildTeamSeason(
  seasonId: string,
  before: AnyRow[],
  patches: { id: string; data: AnyRow }[],
) {
  const originals = new Map(before.map((row) => [String(row.id), row]));
  const rows = patches.map(({ id, data }) => {
    const source = originals.get(id);
    if (!source) throw Error("Missing team season preimage");
    const expected = { ...source };
    delete expected.id;
    for (const key of ["createdAt", "updatedAt"])
      if (expected[key] instanceof Date)
        expected[key] = expected[key].getTime();
    return { id, expected, next: { ...data, updatedAt: Date.now() } };
  });
  await getClient().mutation(
    makeFunctionReference<"mutation", Record<string, unknown>>(
      "gshlImpactRatings:publishTeamBatch",
    ),
    serverArgs({
      table: "teamSeasonStatLines",
      apply: true,
      rebuildSeasonId: seasonId,
      rows,
    }),
  );
}

export async function updateRowsById(
  model: MaintenancePatchModelName,
  rows: ReadonlyArray<{ id: string; data: AnyRow }>,
): Promise<number> {
  let updated = 0;
  for (let offset = 0; offset < rows.length; offset += 25) {
    const batch = rows.slice(offset, offset + 25).map((row) => ({
      id: row.id,
      data: compactRecord(row.data),
    }));
    const result = await getClient().mutation(
      refs.maintenancePatchRows,
      serverArgs({ table: getConvexTableName(model), rows: batch }),
    );
    updated += result.updated;
  }
  return updated;
}

/** Corrected history needs a full ladder rebuild to replace the checkpoint. */
export async function refreshOwnerLadder() {
  await getClient().mutation(
    makeFunctionReference<"mutation">("frontend:rebuildRankings"),
    serverArgs({}),
  );
}

export async function publishTeamRatingRows(
  model: Extract<MaintenancePatchModelName, "TeamDayStatLine" | "TeamWeekStatLine" | "TeamSeasonStatLine" | "Matchup">,
  rows: readonly { id: string; expected: AnyRow; next: AnyRow }[],
  afterWeekId?: string,
): Promise<number> {
  const publish = makeFunctionReference<"mutation", Record<string, unknown>, { changed: number }>("gshlImpactRatings:publishTeamBatch");
  let changed = 0;
  for (let offset = 0; offset < rows.length; offset += 75) {
    const batch = rows.slice(offset, offset + 75).map(({ id, expected, next }) => {
      const source = { ...expected };
      delete source.id;
      for (const [field, value] of Object.entries(source))
        if (value instanceof Date) source[field] = value.getTime();
      return { id, expected: compactRecord(source), next: compactRecord(next) };
    });
    const result = await getClient().mutation(publish, serverArgs({
      table: getConvexTableName(model), apply: true, rows: batch, ...(afterWeekId ? {afterWeekId} : {}),
    }));
    changed += result.changed;
  }
  return changed;
}

export async function fetchSnapshot<M extends readonly ModelName[]>(
  models: M,
): Promise<Record<M[number], AnyRow[]>> {
  const snapshot = await getClient().query(
    refs.snapshot,
    serverArgs({
      tables: models.map(getConvexTableName),
    }),
  );
  const output: Partial<Record<ModelName, AnyRow[]>> = {};
  for (const [table, rows] of Object.entries(snapshot)) {
    const model = CONVEX_TABLE_TO_MODEL[table];
    if (model) output[model] = rows.map(hydrateRow<AnyRow>);
  }
  return output as Record<M[number], AnyRow[]>;
}

export async function patchPlayerDays(
  seasonId: string,
  rows: readonly { id: string; patch: AnyRow }[],
) {
  const ref = makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { updated: number }
  >("maintenanceScope:patchPlayerDays");
  if (
    rows.some((row) => !row.id) ||
    new Set(rows.map((row) => row.id)).size !== rows.length
  )
    throw Error("Unique canonical player day IDs required");
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50).map(({ id, patch }) => ({
      id,
      data: compactRatedRecord("PlayerDayStatLine", patch),
    }));
    const result = await getClient().mutation(
      ref,
      serverArgs({ seasonId, rows: batch }),
    );
    if (result.updated !== batch.length)
      throw Error("Incomplete player day batch");
  }
}

export async function updateById<T extends AnyRow>(
  model: ModelName,
  id: string,
  data: Partial<T>,
): Promise<void> {
  await getClient().mutation(
    refs.updateById,
    serverArgs({
      table: getConvexTableName(model),
      id,
      data: compactRatedRecord(model, data),
    }),
  );
}

export async function updatePlayerDays(
  rows: { id: string; expected: AnyRow; data: AnyRow }[],
): Promise<void> {
  const ref = makeFunctionReference<"mutation">("data:updatePlayerDays");
  for (let start = 0; start < rows.length; start += 25) {
    await getClient().mutation(
      ref,
      serverArgs({
        rows: rows.slice(start, start + 25).map(({ id, expected, data }) => {
          const { id: _id, ...fields } = expected;
          return {
            id,
            expected: compactRecord(fields),
            data: compactRatedRecord("PlayerDayStatLine", data),
          };
        }),
      }),
    );
  }
}

export async function upsertByCompositeKey<T extends AnyRow>(
  model: ModelName,
  keyColumns: readonly string[],
  rows: T[],
  options: UpsertOptions = {},
): Promise<UpsertResult> {
  const args: Record<string, unknown> = {
    table: getConvexTableName(model),
    keyColumns: [...keyColumns],
    rows: rows.map((row) => compactRatedRecord(model, row)),
  };
  if (options.merge !== undefined) args.merge = options.merge;
  if (options.deleteMissing !== undefined) {
    args.deleteMissing = toConvexValue(options.deleteMissing);
  }
  return getClient().mutation(refs.upsertByCompositeKey, serverArgs(args));
}

export async function fetchLineupDays(scope: {
  seasonId: string;
  weekId?: string;
  teamId?: string;
  start?: string;
  end?: string;
  teamIds?: string[];
  presenceOnly?: boolean;
}) {
  const ref = makeFunctionReference<
    "query",
    Record<string, unknown>,
    { items: DatabaseRecord[]; nextCursor: string | null }
  >("maintenanceScope:lineupDays");
  const rows: DatabaseRecord[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: DatabaseRecord[]; nextCursor: string | null } =
      await getClient().query(ref, serverArgs({ ...scope, cursor }));
    rows.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return rows;
}

export async function patchLineupDays(
  rows: { expected: DatabaseRecord; patch: DatabaseRecord }[],
) {
  const ref = makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    number
  >("maintenanceScope:patchLineupDays");
  let updated = 0;
  for (let i = 0; i < rows.length; i += 25) {
    const batch = rows
      .slice(i, i + 25)
      .map(({ expected, patch }) => ({ id: expected.id, expected, patch }));
    updated += await getClient().mutation(ref, serverArgs({ rows: batch }));
  }
  return updated;
}

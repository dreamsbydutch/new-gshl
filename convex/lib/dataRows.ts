
import type { Row } from "./types/dataRows";
import {
  normalizeTimestampFields,
  timestampFieldsForTable,
} from "./timestamps";
import { compatibilityIndexPlan } from "./compatibilityRead";

export function publicRow(row: Row & { _id: string; _creationTime: number }) {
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
export function indexesForTable(table: string) {
  return TABLE_INDEX_FIELDS[table] ?? new Set(defaultIndexes);
}

export function upsertCandidateWhere(
  table: string,
  where?: Record<string, unknown>,
) {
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

export function resolvePageIndex(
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

export function normalizeDoc(table: string, input: Row): Row {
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

export function normalizeWhere(
  table: string,
  where: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  return where ? normalizeTimestampFields(table, where) : undefined;
}

export function keyPart(value: unknown): string {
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

export function compositeKey(row: Row, columns: readonly string[]): string {
  return columns.map((column) => keyPart(row[column])).join("|");
}

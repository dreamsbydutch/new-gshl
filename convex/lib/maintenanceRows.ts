
import { normalizeTimestampFields } from "./timestamps";
import { pickDefinedFields } from "./publicProjection";

export const AGGREGATE_KEYS: Record<string, string[]> = {
  playerDayStatLines: ["seasonId", "gshlTeamId", "playerId", "weekId", "date"],
  playerWeekStatLines: ["seasonId", "gshlTeamId", "playerId", "weekId"],
  playerSplitStatLines: ["seasonId", "seasonType", "gshlTeamId", "playerId"],
  playerTotalStatLines: ["seasonId", "seasonType", "playerId"],
  playerCareerSplitStatLines: ["gshlTeamId", "playerId", "seasonType"],
  playerCareerTotalStatLines: ["playerId", "seasonType"],
  playerNhlStatLines: ["seasonId", "playerId"],
  teamDayStatLines: ["seasonId", "gshlTeamId", "weekId", "date"],
  teamWeekStatLines: ["seasonId", "weekId", "gshlTeamId"],
  teamSeasonStatLines: ["seasonId", "seasonType", "gshlTeamId"],
};

export function requireAggregateTable(table: string): string[] {
  const fields = AGGREGATE_KEYS[table];
  if (!fields) throw new Error(`Unsupported aggregate table: ${table}`);
  return fields;
}

export function normalizeAggregateDoc(
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const doc = { ...row };
  const id = doc.id;
  delete doc.id;
  delete doc._id;
  delete doc._creationTime;
  doc.legacyId ??=
    typeof id === "string" || typeof id === "number" ? String(id) : undefined;
  return normalizeTimestampFields(table, doc);
}

export function diagnosticValue(value: unknown): string {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }
  return value === null || value === undefined ? "" : JSON.stringify(value);
}

export function dailyIdentity(
  player: Record<string, unknown> & { _id: string },
) {
  const {
    fullName,
    firstName,
    lastName,
    nhlApiId,
    nhlTeam,
    nhlPos,
    posGroup,
    isActive,
  } = player;
  return {
    id: player._id,
    fullName,
    firstName,
    lastName,
    nhlApiId,
    nhlTeam,
    nhlPos,
    posGroup,
    isActive,
  };
}

// Keep evidence-heavy NHL documents on small pages.
export function pageSize(table: string) {
  return table.startsWith("player") && table !== "playerNhlStatLines"
    ? 250
    : 50;
}

const lineupFields = [
  "seasonId",
  "weekId",
  "date",
  "gshlTeamId",
  "playerId",
  "nhlPos",
  "posGroup",
  "dailyPos",
  "fullPos",
  "bestPos",
  "GP",
  "GS",
  "Rating",
  "ADD",
  "MS",
  "BS",
  "lineupAccountingFinalized",
  "updatedAt",
];

export function lineupSnapshot(row: Record<string, unknown>) {
  return { id: row._id, ...pickDefinedFields(row, lineupFields) };
}

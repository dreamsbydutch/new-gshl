export const NHL_RATING_REPORTS = [
  "summary",
  "timeonice",
  "scoringRates",
  "goalsForAgainst",
  "powerplay",
  "penaltykill",
] as const;
export type NhlStatRow = Record<string, unknown>;
export type NhlRatingSource = {
  season: number;
  gameType: 2 | 3;
  profile: "core" | "edge";
  fetchedAt: string;
  skaters: Record<(typeof NHL_RATING_REPORTS)[number], NhlStatRow[]>;
  goalies: NhlStatRow[];
  edge: Record<string, NhlStatRow>;
  warnings: string[];
};

export function numeric(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}
export function indexNhlRows(
  rows: NhlStatRow[],
  season: number,
): Map<number, NhlStatRow> {
  const index = new Map<number, NhlStatRow>();
  for (const row of rows) {
    const id = numeric(row.playerId);
    if (
      id === undefined ||
      !Number.isInteger(id) ||
      id <= 0 ||
      row.seasonId !== season ||
      index.has(id)
    ) {
      throw new Error(
        "NHL report has invalid identities, duplicate players or a different season",
      );
    }
    index.set(id, row);
  }
  return index;
}

import {
  getCompositeKeyColumnsForModel,
  hasAggregateRowChanges,
  type DatabaseRecord,
} from "../../integrations/data/records";
import { convexWriter } from "../../integrations/data/writer";
import {
  fetchModel,
  publishTeamRatingRows,
} from "../../integrations/data/convex-store";
import { matchupChanges } from "./team-power";
import { scopePowerRolloverUpdates } from "./rollover-scope";
import { createPowerReads, runLocalPowerRankingsSeason } from "./power-engine";

export type RebuildPowerOptions = {
  seasonIds: string[];
  allSeasons?: boolean;
  apply: boolean;
  weekTypes?: string[];
  seasonType?: string;
  logToConsole?: boolean;
  /** Publish power only after this ended week; keep older entering snapshots. */
  afterWeekId?: string;
};

async function writeRows(
  modelName: "TeamWeekStatLine" | "TeamSeasonStatLine",
  rows: DatabaseRecord[],
  existing: DatabaseRecord[],
): Promise<number> {
  if (!rows.length) return 0;

  const keyColumns = getCompositeKeyColumnsForModel(modelName);
  const key = (row: DatabaseRecord) =>
    keyColumns.map((field) => String(row[field])).join("|");
  const byKey = new Map(existing.map((row) => [key(row), row]));
  rows = rows.filter((row) => {
    const before = byKey.get(key(row));
    return !before || hasAggregateRowChanges(before, row);
  });
  if (!rows.length) return 0;
  await convexWriter.upsertByCompositeKey(modelName, keyColumns, rows, {
    merge: true,
    idColumn: "id",
    createdAtColumn: "createdAt",
    updatedAtColumn: "updatedAt",
  });

  return rows.length;
}

/** Replays power for the chosen seasons, oldest first, and writes what changed. */
export async function rebuildPowerRatings(options: RebuildPowerOptions) {
  const seasons = await fetchModel<DatabaseRecord>("Season");
  const selectedIds = new Set(options.seasonIds);
  const seasonIds = seasons
    .filter(
      (season) =>
        options.allSeasons ||
        selectedIds.has(String(season.id ?? "")) ||
        selectedIds.has(String(season.legacyId ?? "")),
    )
    .sort((left, right) => {
      const yearDifference =
        Number(left.year ?? left.seasonYear ?? 0) -
        Number(right.year ?? right.seasonYear ?? 0);
      if (yearDifference) return yearDifference;
      return String(left.startDate ?? "").localeCompare(
        String(right.startDate ?? ""),
      );
    })
    .map((season) => String(season.id ?? ""))
    .filter(Boolean);
  if (!seasonIds.length) {
    throw new Error("[power:rebuild] No matching seasons were found.");
  }

  const reads = createPowerReads(seasons);
  const summaries = [];
  const replayedTeamWeeks: DatabaseRecord[] = [];
  for (const seasonId of seasonIds) {
    const result = await runLocalPowerRankingsSeason(seasonId, {
      reads,
      weekTypes: options.weekTypes?.length ? options.weekTypes : null,
      seasonType: options.seasonType || null,
      dryRun: true,
      returnRows: true,
      logToConsole: options.logToConsole,
      afterWeekId: options.afterWeekId,
      inputOverrides: replayedTeamWeeks.length
        ? { teamWeeks: replayedTeamWeeks }
        : undefined,
    });

    const scoped = options.afterWeekId
      ? scopePowerRolloverUpdates(
          options.afterWeekId,
          await reads.season("Week", seasonId),
          await reads.season("Matchup", seasonId),
          {
            weekUpdates: result.weekUpdates ?? [],
            matchupUpdates: result.matchupUpdates ?? [],
          },
        )
      : null;
    const weekUpdates = scoped?.weekUpdates ?? result.weekUpdates ?? [];
    const seasonUpdates = result.seasonUpdates ?? [];
    const matchupUpdates =
      scoped?.matchupUpdates ?? result.matchupUpdates ?? [];
    const changes = matchupChanges(
      await reads.season("Matchup", seasonId),
      matchupUpdates,
    );
    replayedTeamWeeks.push(...weekUpdates);
    let writtenWeekRows = 0;
    let writtenSeasonRows = 0;
    let writtenMatchupRows = 0;
    if (options.apply) {
      writtenWeekRows = await writeRows(
        "TeamWeekStatLine",
        weekUpdates,
        await reads.season("TeamWeekStatLine", seasonId, true),
      );
      writtenSeasonRows = await writeRows(
        "TeamSeasonStatLine",
        seasonUpdates,
        await reads.season("TeamSeasonStatLine", seasonId),
      );
      writtenMatchupRows = await publishTeamRatingRows(
        "Matchup",
        changes,
        options.afterWeekId,
      );
    }
    summaries.push({
      seasonId,
      updatedWeekRows: result.updatedWeekRows,
      updatedSeasonRows: result.updatedSeasonRows,
      updatedMatchupRows: changes.length,
      writtenWeekRows,
      writtenSeasonRows,
      writtenMatchupRows,
    });
  }

  return { seasonIds, apply: options.apply, summaries };
}

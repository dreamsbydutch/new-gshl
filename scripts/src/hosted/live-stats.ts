import { getFunctionName, type FunctionReference } from "convex/server";
import {
  fetchModel,
  fetchPlayerDayDate,
  fetchSeasonModel,
  withConvexCaller,
  type ConvexCaller,
} from "../integrations/data/convex-store";
import type { DatabaseRecord } from "../integrations/data/records";
import { refreshStoredNhlDay } from "../domains/nhl/refresh-nhl-day";
import { embedRuntimeSources } from "../domains/ranking/runtime-source";
import { normalizeDateOnlyValue } from "../utils/date";
import type {
  compareLiveStats as CompareLiveStats,
  LiveStatChange,
} from "./live-stats.mjs";
import runtimeSources from "./runtime-sources.json";

embedRuntimeSources(runtimeSources);

type Row = DatabaseRecord & { id: string };

/** Reads through to Convex but counts every write instead of sending it. */
export function countingCaller(caller: { query: unknown }) {
  const counts = new Map<string, number>();
  const mutation = async (
    reference: FunctionReference<"mutation">,
    args: { table?: unknown; rows?: unknown },
  ) => {
    const rows = Array.isArray(args.rows) ? args.rows.length : 1;
    const name = getFunctionName(reference);
    const write =
      typeof args.table === "string" ? `${name} ${args.table}` : name;
    counts.set(write, (counts.get(write) ?? 0) + rows);
    return { updated: rows, inserted: 0, deleted: 0 };
  };
  return {
    caller: { query: caller.query, mutation } as unknown as ConvexCaller,
    changes: (): LiveStatChange[] =>
      [...counts].map(([write, rows]) => ({ write, rows })),
  };
}

/**
 * Runs the operator's real live refresh for one date and reports what it would
 * write. An empty list means stored stats already match.
 */
export const compareLiveStats: typeof CompareLiveStats = async ({
  caller,
  seasonId,
  date,
}) => {
  const counting = countingCaller(caller);
  return withConvexCaller(counting.caller, async () => {
    const [seasons, teams, weeks, existing] = await Promise.all([
      fetchModel<Row>("Season"),
      fetchSeasonModel<Row>("Team", seasonId),
      fetchSeasonModel<Row>("Week", seasonId),
      fetchPlayerDayDate<DatabaseRecord>(seasonId, date),
    ]);
    const season = seasons.find((row) => row.id === seasonId);
    if (!season) throw new Error("Live stats need a known season.");
    const covering = weeks.filter((week) => {
      const start = normalizeDateOnlyValue(week.startDate);
      const end = normalizeDateOnlyValue(week.endDate);
      return !!start && !!end && start <= date && date <= end;
    });
    const week = covering[0];
    if (!week || covering.length !== 1)
      throw new Error(
        `Expected one scoring week covering ${date}; found ${covering.length}.`,
      );
    const { sync } = await refreshStoredNhlDay({
      season,
      week,
      teams,
      existing,
      date,
      apply: true,
      aggregateMode: "frequent",
    });
    return {
      nhlRows: sync.externalRowsFetched,
      playerDays: sync.targetPlayerDayRows,
      changes: counting.changes(),
    };
  });
};

import { toUtcTimestamp } from "../../../../convex/lib/timestamps";
import type { DatabaseRecord } from "../../integrations/data/records";
import type { LineupSlot } from "../../../../src/lib/types/lineup";
import {
  getPreviousDateKey,
  applyPlayerDayDerivedColumns,
} from "../aggregation/player-day-flags";
import { normalizeDateOnlyValue } from "../../utils/date";
import {
  reservePosition,
  isStartingPosition,
  validateAppearance,
  lineupPosition,
  lineupFlag,
} from "../../../../src/lib/utils/domain/lineup";
import { lineupBuilder } from "../../runtime/lineup-builder";
import { toStringValue } from "../../../../src/lib/utils/core/data";
const toTrimmedString = (value: unknown) => toStringValue(value).trim();
const normalizeDateKey = (value: unknown) =>
  normalizeDateOnlyValue(value) ?? "";
function getGroupKey(row: DatabaseRecord): string {
  return [normalizeDateKey(row.date), toTrimmedString(row.gshlTeamId)].join(
    "|",
  );
}

/** Merge adjacent periods after including one prior day for acquisition context. */
export function lineupRanges(
  weeks: DatabaseRecord[],
  selected: Set<string> | null,
  start?: string,
  end?: string,
) {
  if (!selected)
    return [{ from: start ? getPreviousDateKey(start) : undefined, to: end }];
  const ranges: { from: string; to: string }[] = [];
  for (const w of weeks) {
    if (!selected.has(toTrimmedString(w.id))) continue;
    const from = normalizeDateKey(w.startDate),
      to = normalizeDateKey(w.endDate);
    if (!from || !to || from > to)
      throw Error("Invalid week dates for " + String(w.id));
    ranges.push({ from: getPreviousDateKey(from), to });
  }
  const merged: typeof ranges = [];
  for (const range of ranges.sort((a, b) => a.from.localeCompare(b.from))) {
    const last = merged.at(-1);
    if (last && range.from <= last.to) {
      if (range.to > last.to) last.to = range.to;
    } else merged.push(range);
  }
  return merged;
}

export function planLineupBackfill(
  targets: DatabaseRecord[],
  context: DatabaseRecord[],
  slots: readonly LineupSlot[],
  autoMatchups: DatabaseRecord[],
) {
  const ltWeeks = new Set<string>();
  for (const matchup of autoMatchups) {
    if (toTrimmedString(matchup.gameType) !== "LT") continue;
    for (const team of [matchup.homeTeamId, matchup.awayTeamId])
      ltWeeks.add(
        toTrimmedString(team) + "|" + toTrimmedString(matchup.weekId),
      );
  }
  const groups = new Map<string, DatabaseRecord[]>();
  for (const row of targets) {
    const key = getGroupKey(row);
    if (!row.id || !row.gshlTeamId || !normalizeDateKey(row.date))
      throw Error("Incomplete lineup identity: " + key);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const optimized: DatabaseRecord[] = [];
  let skippedPendingGroups = 0;
  const originals = new Map(targets.map((r) => [r.id, r]));
  if (originals.size !== targets.length) throw Error("Duplicate player day ID");
  for (const [key, players] of groups) {
    if (players.some((p) => p.lineupAccountingFinalized === false)) {
      skippedPendingGroups++;
      continue;
    }
    const first = players[0]!;
    if (
      players.some(
        (p) => p.weekId !== first.weekId || p.seasonId !== first.seasonId,
      )
    )
      throw Error("Inconsistent team-day scope: " + key);
    const auto =
      ltWeeks.has(
        toTrimmedString(first.gshlTeamId) + "|" + toTrimmedString(first.weekId),
      ) && players.some((r) => lineupFlag(r.GP) === "1");
    try {
      players.forEach(validateAppearance);
      const solved = lineupBuilder.optimizeLineup(players, slots);
      // Keep the already optimal slot layout, including historical eligibility.
      const stable =
        auto &&
        solved.every(
          (r) =>
            isStartingPosition(r.bestPos) ===
            (lineupFlag(r.GP) === "1" && isStartingPosition(r.dailyPos)),
        );
      for (const row of solved) {
        if (auto) {
          if (stable && isStartingPosition(row.bestPos))
            row.bestPos = lineupPosition(row.dailyPos);
          row.fullPos = row.bestPos;
          if (
            lineupFlag(row.GP) === "1" ||
            (!reservePosition(row.dailyPos) &&
              lineupPosition(row.dailyPos) !== "NA")
          )
            row.dailyPos = row.bestPos;
          row.GS =
            isStartingPosition(row.dailyPos) && lineupFlag(row.GP) === "1"
              ? "1"
              : "";
        }
        optimized.push(row);
      }
    } catch (error) {
      throw Error("Lineup conflict " + key + ": " + String(error), {
        cause: error,
      });
    }
  }
  applyPlayerDayDerivedColumns(optimized, context);
  const patches: {
    id: string;
    expectedUpdatedAt: number | null;
    patch: DatabaseRecord;
  }[] = [];
  for (const row of optimized) {
    const original = originals.get(row.id)!;
    const patch: DatabaseRecord = {};
    for (const key of ["fullPos", "bestPos", "dailyPos"])
      if (toTrimmedString(original[key]) !== toTrimmedString(row[key]))
        patch[key] = row[key];
    for (const key of ["GS", "ADD", "MS", "BS"])
      if (lineupFlag(original[key]) !== lineupFlag(row[key]))
        patch[key] = lineupFlag(row[key]);
    if (Object.keys(patch).length) {
      const stamp = toUtcTimestamp(original.updatedAt);
      if (stamp === null && toTrimmedString(original.updatedAt))
        throw Error("Invalid player day timestamp");
      patches.push({
        id: toTrimmedString(row.id),
        expectedUpdatedAt: stamp,
        patch,
      });
    }
  }
  return { patches, scannedGroups: groups.size, skippedPendingGroups };
}

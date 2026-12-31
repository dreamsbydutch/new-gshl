import { previousDay } from "../../../../src/lib/utils/features/roster-tenure";
import { computePlayerDayLineupFlags } from "../../../../src/lib/utils/domain/lineup-flags";
export { computePlayerDayLineupFlags };
import type { DatabaseRecord } from "@gshl-lib/data/records";
import { normalizeDateOnlyValue } from "@gshl-lib/utils/core/date";

type PlayerDayDerivedRecord = DatabaseRecord & {
  date?: unknown;
  ADD?: unknown;
  MS?: unknown;
  BS?: unknown;
  MG?: unknown;
};

function toTrimmedString(value: unknown): string {
  return String(value ?? "").trim();
}

function toUpperToken(value: unknown): string {
  return toTrimmedString(value).toUpperCase();
}

function buildPresenceKey(
  playerId: string,
  teamId: string,
  date: string,
): string {
  return `${playerId}|${teamId}|${date}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const normalized = normalizeDateOnlyValue(dateKey);
  if (!normalized) return "";
  return previousDay(normalized);
}

export function missingPresenceDates(
  dates: readonly string[],
  loaded: ReadonlySet<string>,
) {
  return [
    ...new Set(
      dates.map(getPreviousDateKey).filter((day) => day && !loaded.has(day)),
    ),
  ];
}

/** Complete schedule coverage is required, including late games after midnight. */
export function isLineupAccountingFinalized(
  expectedGames: number | undefined,
  games: readonly {
    gameId: string;
    gameState?: string;
    gameScheduleState?: string;
  }[],
): boolean {
  return (
    expectedGames !== undefined &&
    Number.isInteger(expectedGames) &&
    expectedGames >= 0 &&
    new Set(games.map((g) => g.gameId)).size === expectedGames &&
    games.every(
      (g) =>
        !!g.gameId &&
        (["PPD", "CNCL"].includes(toUpperToken(g.gameScheduleState)) ||
          ["FINAL", "OFF"].includes(toUpperToken(g.gameState))),
    )
  );
}

/** A scheduled/live game is not evidence that an appearance was missed. */
export function computePlayerDayMissedGameValue(
  row: DatabaseRecord,
  completedTeamGame: boolean,
): string {
  return row.lineupAccountingFinalized !== false &&
    completedTeamGame &&
    toTrimmedString(row.GP) !== "1"
    ? "1"
    : "";
}

export function applyPlayerDayDerivedColumns<T extends PlayerDayDerivedRecord>(
  targetRows: T[],
  contextRows: readonly DatabaseRecord[],
): void {
  const presenceSet = new Set<string>();
  const teamDays = new Set<string>();
  for (const rows of [contextRows, targetRows]) {
    for (const row of rows) {
      const playerId = toTrimmedString(row.playerId);
      const teamId = toTrimmedString(row.gshlTeamId);
      const dateKey = normalizeDateOnlyValue(row.date);
      if (!playerId || !teamId || !dateKey) continue;
      presenceSet.add(buildPresenceKey(playerId, teamId, dateKey));
      teamDays.add(teamId + "|" + dateKey);
    }
  }

  for (const row of targetRows) {
    const normalizedDate = normalizeDateOnlyValue(row.date);
    if (normalizedDate) {
      row.date = normalizedDate;
    }
    // Only the same team's preceding snapshot establishes acquisition context.
    const prior = getPreviousDateKey(normalizedDate ?? "");
    const team = toTrimmedString(row.gshlTeamId),
      player = toTrimmedString(row.playerId);
    if (player && teamDays.has(team + "|" + prior))
      row.ADD = presenceSet.has(buildPresenceKey(player, team, prior))
        ? ""
        : "1";
    const flags = computePlayerDayLineupFlags(row);
    row.MS = flags.MS;
    row.BS = flags.BS;
    if (row.lineupAccountingFinalized === false) row.MG = "";
  }
}

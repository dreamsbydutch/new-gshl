import { finiteStatNumber, toStringValue } from "../core/data";
import type { LineupMode, LineupSlot, RatedPlayer } from "../../types/lineup";

const forwards = ["LW", "C", "RW"];
const skaters = [...forwards, "D"];
const standard = ["LW", "LW", "C", "C", "RW", "RW", "D", "D", "D", "Util", "G"];

export function lineupPosition(value: unknown) {
  const pos = toStringValue(value).trim().toUpperCase();
  if (pos === "IL") return "IR";
  if (["IR+", "IRPLUS", "IL+", "ILPLUS"].includes(pos)) return "IRplus";
  return pos === "UTIL" ? "Util" : pos;
}

export function lineupFlag(value: unknown) {
  const token = toStringValue(value).trim();
  return token === "0" ? "" : token;
}
export function isStartingPosition(value: unknown) {
  const pos = lineupPosition(value);
  return standard.includes(pos) || pos === "F";
}
export function reservePosition(value: unknown): "IR" | "IRplus" | null {
  const pos = lineupPosition(value);
  return pos === "IR" || pos === "IRplus" ? pos : null;
}
export function isBenchPosition(value: unknown) {
  const pos = lineupPosition(value);
  return pos === "BN" || pos === "NA" || !!reservePosition(pos);
}
export function lineupPositions(value: unknown): string[] {
  const values: unknown[] = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      values
        .flatMap((v) =>
          toStringValue(v)
            .replace(/[\[\]'"]/g, "")
            .split(/[,/|;]+/)
            .map(lineupPosition),
        )
        .filter(isStartingPosition),
    ),
  ];
}

export function lineupSlots(spots?: readonly unknown[] | null): LineupSlot[] {
  const positions = (spots ?? [])
    .map(lineupPosition)
    .filter(isStartingPosition);
  return (positions.length ? positions : standard).map((position) => ({
    position,
    eligiblePositions:
      position === "Util"
        ? [...skaters, "F"]
        : position === "F"
          ? [...forwards, "F"]
          : [position],
  }));
}

export function validateLineupIds(ids: readonly string[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (!id?.trim()) throw Error("Missing lineup player ID");
    if (seen.has(id)) throw Error("Duplicate lineup player ID: " + id);
    seen.add(id);
  }
}

export function storedRating(season: unknown, overall: unknown) {
  return finiteStatNumber(season) ?? finiteStatNumber(overall) ?? 0;
}

export function eligibleForSlot(
  positions: readonly string[],
  eligible: readonly string[],
) {
  return positions.some(
    (p) =>
      eligible.includes(p) ||
      (eligible.includes("F") && forwards.includes(p)) ||
      (eligible.includes("Util") && (skaters.includes(p) || p === "F")),
  );
}

/** A successful augmenting path keeps every previously accepted player.
 * Feasible player sets form a transversal matroid, so priority order maximizes
 * appearances, then rating, among fullest lineups with slot-independent scores.
 * A recorded start proves eligibility for that slot even in incomplete archives.
 */
export function matchLineup(
  players: readonly RatedPlayer[],
  slots: readonly LineupSlot[],
  mode: LineupMode = "full-reset",
) {
  validateLineupIds(players.map((p) => p.id));
  const required = (p: RatedPlayer) => mode !== "full-reset" && !!p.starter;
  const ordered = [...players].sort(
    (a, b) =>
      Number(required(b)) - Number(required(a)) ||
      Number(!!b.played) - Number(!!a.played) ||
      b.rating - a.rating ||
      Number(!!b.starter) - Number(!!a.starter) ||
      a.id.localeCompare(b.id),
  );
  const normalized = slots
    .map((s) => ({
      position: lineupPosition(s.position),
      eligiblePositions: s.eligiblePositions.map(lineupPosition),
    }))
    .sort((a, b) => a.eligiblePositions.length - b.eligiblePositions.length);
  const edges = ordered.map((p) => {
    if (!Number.isFinite(p.rating))
      throw Error("Invalid lineup rating for " + p.id);
    const starter = lineupPosition(p.starter);
    const positions = lineupPositions(p.positions);
    return normalized.flatMap((slot, index) => {
      const recorded = starter === slot.position;
      if (mode === "pin-slots" && p.starter) return recorded ? [index] : [];
      return recorded || eligibleForSlot(positions, slot.eligiblePositions)
        ? [index]
        : [];
    });
  });
  const occupied = new Map<number, number>();
  function place(i: number, seen: Set<number>): boolean {
    // Use an open slot before moving an already selected higher priority player.
    for (const j of edges[i]!) {
      if (!occupied.has(j)) {
        occupied.set(j, i);
        return true;
      }
    }
    for (const j of edges[i]!) {
      if (seen.has(j)) continue;
      seen.add(j);
      const previous = occupied.get(j);
      if (previous === undefined || place(previous, seen)) {
        occupied.set(j, i);
        return true;
      }
    }
    return false;
  }
  ordered.forEach((player, i) => {
    if (!place(i, new Set()) && required(player))
      throw Error(
        "Unable to reserve played daily-lineup slot(s) for " +
          player.id +
          " at " +
          player.starter,
      );
  });
  return new Map(
    [...occupied].map(([j, i]) => [ordered[i]!.id, normalized[j]!.position]),
  );
}

export function currentReserve(
  id: string,
  stored: unknown,
  current?: ReadonlyMap<string, unknown>,
) {
  return reservePosition(current?.has(id) ? current.get(id) : stored);
}

/** The exact inputs used for planning, including fields written by jobs that
 * do not advance updatedAt. Keep the projection and comparison in sync. */
export const lineupDayFields = [
  "playerId",
  "weekId",
  "nhlPos",
  "posGroup",
  "Rating",
  "GP",
  "GS",
  "ADD",
  "MS",
  "BS",
  "dailyPos",
  "fullPos",
  "bestPos",
  "lineupAccountingFinalized",
] as const;
export function lineupDayRevision(
  row: Record<string, unknown>,
  stamp: number | null,
  dailyWrite = false,
) {
  const fields = dailyWrite ? daySourceFields : lineupDayFields;
  return JSON.stringify([stamp, ...fields.map((key) => row[key])]);
}
export function validateAppearance(row: Record<string, unknown>) {
  const gp = Number(row.GP ?? 0),
    gs = Number(row.GS ?? 0);
  if (![0, 1].includes(gp) || ![0, 1].includes(gs) || gs > gp)
    throw Error("Invalid appearance flags");
  if (
    (gp &&
      !(isStartingPosition(row.dailyPos) || isBenchPosition(row.dailyPos))) ||
    (gs && !isStartingPosition(row.dailyPos))
  )
    throw Error("Incomplete or inconsistent lineup evidence");
}

/** Daily stat and grade writers can change fields without advancing updatedAt.
 * Compare the persisted inputs, never the freshly calculated outputs. */
export const dayRatingFields = [
  "Rating",
  "averageRating",
  "ratingVersion",
  "ratingAppearances",
  "performanceRating",
  "performanceRatingVersion",
] as const;
const daySourceFields = [
  ...lineupDayFields,
  "date",
  "gshlTeamId",
  "nhlTeam",
  "opp",
  "score",
  "MG",
  "IR",
  "IRplus",
  "G",
  "A",
  "P",
  "PM",
  "PIM",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
  "TOI",
  "days",
  "performanceValue",
  ...dayRatingFields.slice(1),
];
export function daySourceRevision(row: Record<string, unknown>) {
  return JSON.stringify(daySourceFields.map((key) => row[key]));
}

import { mostGamesByPosition, sampleStatus } from "../domain/sample-status";

export type PeerField = { field: string; values: number[] };
export function peerNumber(value: unknown) {
  return typeof value === "number" ||
    (typeof value === "string" && value.trim())
    ? Number(value)
    : null;
}

export function indexPeerFields(
  rows: readonly Record<string, unknown>[],
  position: string,
): PeerField[] {
  const peers = rows.filter(
    (row) => row.posGroup === position && Number(row.GP) > 0,
  );
  const mostGames = mostGamesByPosition(peers).get(position) ?? 0;
  const categories =
    position === "G"
      ? ["W", "GA", "GAA", "SV", "SA", "SVP", "SO"]
      : ["G", "A", "P", "PM", "PIM", "PPP", "SOG", "HIT", "BLK"];
  return ["GP", "seasonRating", ...categories].map((field) => ({
    field,
    values: peers
      .flatMap((row) => {
        if (
          field === "seasonRating" &&
          sampleStatus(row.GP, mostGames) !== "qualified"
        )
          return [];
        const value = peerNumber(row[field]);
        return value !== null && Number.isFinite(value) ? [value] : [];
      })
      .sort((a, b) => a - b),
  }));
}

// The first equal value in ranking order gives the competition rank for ties.
export function peerRank(
  fields: readonly PeerField[],
  field: string,
  value: number | null,
  inverse = false,
) {
  const values = fields.find((entry) => entry.field === field)?.values;
  if (!values?.length || value === null || !Number.isFinite(value)) return null;
  let lo = 0,
    hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (inverse ? values[mid]! < value : values[mid]! <= value) lo = mid + 1;
    else hi = mid;
  }
  if (values[inverse ? lo : lo - 1] !== value) return null;
  return {
    value,
    rank: 1 + (inverse ? lo : values.length - lo),
    count: values.length,
  };
}

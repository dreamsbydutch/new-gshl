import { createHash } from "node:crypto";
import { skaterKeys, type Side } from "../../runtime/nhl-fantasy-impact";

/** Shape of `fantasy-market-reference.json`; rows are `[year, margin, ...home, ...away]`. */
export type MarketReference = {
  keys: readonly string[];
  games: readonly (readonly number[])[];
  models?: unknown;
};

/** A reviewed game whose stored margin intentionally differs from its replay. */
export type MarginDiscrepancy = {
  index: number;
  year: number;
  stored: number;
  replay: number;
  cause: string;
  [detail: string]: unknown;
};

export type DiscrepancyRecord = {
  referenceSha256: string;
  discrepancies: MarginDiscrepancy[];
  [detail: string]: unknown;
};

const sideKeys = [
  ...skaterKeys,
  "W",
  "GA",
  "TOI",
  "SA",
  "SV",
  "qualified",
] as const;

/** Content hash independent of file formatting and line endings. */
export function referenceSha256(reference: MarketReference) {
  return createHash("sha256").update(JSON.stringify(reference)).digest("hex");
}

// Ratios compare by cross-multiplication. TOI carries two decimals, so treat
// floating-point noise as an exact tie instead of a category decision.
const compare = (x: number) => (Math.abs(x) < 1e-9 ? 0 : Math.sign(x));

/**
 * Home-minus-away category margin under the current ten categories. A side
 * below the two-appearance minimum forfeits W, GAA and SVP; when neither side
 * qualifies the goalie categories tie.
 */
export function replayMargin(home: Side, away: Side) {
  let margin = 0;
  for (const key of skaterKeys) margin += compare(home[key] - away[key]);
  if (home.qualified && away.qualified)
    return (
      margin +
      compare(home.W - away.W) +
      compare(away.GA * home.TOI - home.GA * away.TOI) +
      compare(home.SV * away.SA - away.SV * home.SA)
    );
  return margin + 3 * (Number(home.qualified) - Number(away.qualified));
}

function sides(reference: MarketReference, row: readonly number[]) {
  const width = reference.keys.length;
  const side = (offset: number) =>
    Object.fromEntries(
      reference.keys.map((k, i) => [
        k,
        k === "qualified" ? Boolean(row[offset + i]) : row[offset + i],
      ]),
    ) as Side;
  return { home: side(2), away: side(2 + width) };
}

function shapeErrors(reference: MarketReference) {
  const missing = sideKeys.filter((k) => !reference.keys.includes(k));
  if (missing.length) return ["Reference keys missing: " + missing.join(", ")];
  const width = 2 + 2 * reference.keys.length;
  const errors: string[] = [];
  reference.games.forEach((row, index) => {
    if (row.length !== width || !row.every(Number.isFinite))
      return errors.push(`Game ${index}: expected ${width} finite values`);
    const [year, margin] = row;
    if (!Number.isInteger(year) || year < 2009)
      errors.push(`Game ${index}: invalid season ending year`);
    if (!Number.isInteger(margin) || Math.abs(margin) > 10)
      errors.push(`Game ${index}: invalid margin ${margin}`);
    const { home, away } = sides(reference, row);
    for (const [name, t] of [
      ["home", home],
      ["away", away],
    ] as const) {
      const counts = [...skaterKeys, "W", "GA", "SA", "SV"] as const;
      if (counts.some((k) => !Number.isInteger(t[k]) || t[k] < 0) || t.TOI < 0)
        errors.push(`Game ${index}: ${name} has an invalid count`);
      else if (t.P !== t.G + t.A || t.SV > t.SA)
        errors.push(`Game ${index}: ${name} totals are inconsistent`);
      else if (t.qualified && (!t.TOI || !t.SA))
        errors.push(`Game ${index}: ${name} qualified without workload`);
    }
  });
  return errors;
}

/**
 * Replays every stored margin from its two stat lines. The reference passes
 * only when each difference is a reviewed, still-accurate discrepancy record
 * bound to this exact reference content.
 */
export function auditReferenceMargins(
  reference: MarketReference,
  record: DiscrepancyRecord,
) {
  const shape = shapeErrors(reference);
  const failures = [...shape];
  const sha256 = referenceSha256(reference);
  if (record.referenceSha256 !== sha256)
    failures.push(
      `Discrepancy record is bound to ${record.referenceSha256}, reference is ${sha256}`,
    );
  const reviewed = new Map<number, MarginDiscrepancy>();
  for (const d of record.discrepancies) {
    if (reviewed.has(d.index))
      failures.push(`Discrepancy ${d.index} is listed twice`);
    if (!d.cause?.trim() || /^unreviewed$/i.test(d.cause.trim()))
      failures.push(`Discrepancy ${d.index} needs a reviewed cause`);
    reviewed.set(d.index, d);
  }
  const mismatches: MarginDiscrepancy[] = [];
  if (shape.length)
    return { sha256, games: reference.games.length, mismatches, failures };
  reference.games.forEach((row, index) => {
    const { home, away } = sides(reference, row);
    const replay = replayMargin(home, away);
    const [year, stored] = row;
    const entry = reviewed.get(index);
    reviewed.delete(index);
    if (replay === stored) {
      if (entry)
        failures.push(`Discrepancy ${index} now reproduces; remove it`);
      return;
    }
    mismatches.push({ index, year, stored, replay, cause: entry?.cause ?? "" });
    if (!entry)
      failures.push(
        `Game ${index} (${year}) stores ${stored} but replays ${replay}`,
      );
    else if (
      entry.year !== year ||
      entry.stored !== stored ||
      entry.replay !== replay
    )
      failures.push(`Discrepancy ${index} no longer matches the reference`);
  });
  for (const index of reviewed.keys())
    failures.push(`Discrepancy ${index} is outside the reference`);
  return { sha256, games: reference.games.length, mismatches, failures };
}

/** Unreviewed record for a candidate reference. The audit rejects it until causes are filled in. */
export function draftDiscrepancyRecord(
  reference: MarketReference,
): DiscrepancyRecord {
  const { sha256, mismatches } = auditReferenceMargins(reference, {
    referenceSha256: "",
    discrepancies: [],
  });
  return {
    referenceSha256: sha256,
    discrepancies: mismatches.map((d) => ({ ...d, cause: "UNREVIEWED" })),
  };
}

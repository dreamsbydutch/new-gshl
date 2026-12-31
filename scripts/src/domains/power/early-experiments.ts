import type {
  EarlyTeam,
  EarlyEvidence,
  PublishedPower,
} from "../../../../src/lib/types/team-power";
import { projectTeamPower } from "../../../../src/lib/utils/domain/team-power";
import { projectAdaptivePower } from "../../../../src/lib/utils/domain/early-power";
export const liveFactors: ReadonlySet<Factor> = new Set<Factor>([
  "prior",
  "confidence",
]);
export const factors = [
  "prior",
  "confidence",
  "appearances",
  "length",
  "shooting",
  "goaltending",
  "opponent",
  "schedule",
  "continuity",
  "volume",
  "congestion",
] as const;
export type Factor = (typeof factors)[number];
const clamp = (n: number, limit = 2) => Math.max(-limit, Math.min(limit, n));
const mean = (x: number[]) =>
  x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
export function relative(values: number[]) {
  const avg = mean(values),
    sd = Math.sqrt(mean(values.map((v) => (v - avg) ** 2)));
  return values.map((v) => (sd > 1e-9 ? clamp((v - avg) / sd) : 0));
}
type Row = Record<string, unknown>;
/** Convert a closed week into evidence. Zero-shot or forfeited ratios carry no residual. */
export function weekEvidence(
  rows: Row[],
  days: number,
  opponents: number[],
): EarlyEvidence[] {
  const n = (r: Row, k: string) => Number(r[k]) || 0;
  const starts = rows.map((r) => n(r, "GS"));
  const volume = relative(starts);
  function residual(success: string, total: string, prior: number) {
    const valid = rows.filter(
      (r) => n(r, total) > 0 && r[success] != null && r[success] !== "",
    );
    const rate =
      valid.reduce((a, r) => a + n(r, success), 0) /
      Math.max(
        1,
        valid.reduce((a, r) => a + n(r, total), 0),
      );
    return rows.map((r) => {
      const count = n(r, total);
      if (!count || r[success] == null || r[success] === "") return 0;
      const z =
        (n(r, success) - count * rate) /
        Math.sqrt(Math.max(1, count * rate * (1 - rate)));
      return (clamp(z) * prior) / (prior + count);
    });
  }
  const shooting = residual("G", "SOG", 200),
    goaltending = residual("SV", "SA", 300);
  return rows.map((r, i) => ({
    starts: starts[i]!,
    days: days > 0 ? days : 7,
    volume: volume[i]!,
    congestion: n(r, "GP") > 0 ? clamp(1 - starts[i]! / n(r, "GP"), 1) : 0,
    shooting: shooting[i]!,
    goaltending: goaltending[i]!,
    opponent: opponents[i] ?? 0,
  }));
}

/** Only regular-season weeks 2 through 5. Preserve the published midseason profile exactly. */
export function earlyPower(
  teams: readonly EarlyTeam[],
  week: number,
  enabled: ReadonlySet<Factor>,
): PublishedPower[] {
  if (week < 2 || week > 5 || !enabled.size) return projectTeamPower(teams);
  const has = (f: Factor) => enabled.has(f);

  const projected = relative(teams.map((t) => t.projectedVolume));
  const congestion = relative(
    teams.map((t) => mean(t.evidence.map((e) => e.congestion))),
  );
  const inputs = teams.map((t, i) => {
    let j = 0;
    const impact = t.impact.map((v) => {
      if (v === null) return null;
      const e = t.evidence[j++]!;
      return (
        v -
        (has("shooting") ? 0.06 * e.shooting : 0) -
        (has("goaltending") ? 0.06 * e.goaltending : 0) -
        (has("schedule") ? 0.05 * e.volume : 0) +
        (has("opponent") ? 0.03 * e.opponent : 0)
      );
    });
    return {
      ...t,
      impact,
      openingRoster:
        t.openingRoster + (has("continuity") ? 0.5 * t.continuity : 0),
    };
  });
  return projectAdaptivePower(inputs, week, {
    endWeek: 6,
    prior: has("prior"),
    confidence: has("confidence"),
    exposure: teams.map((t) =>
      t.evidence.reduce(
        (sum, e) =>
          sum +
          (has("appearances")
            ? Math.max(0.4, Math.min(1.6, (e.starts * 7) / (40 * e.days)))
            : 1) *
            (has("length") ? e.days / 7 : 1),
        0,
      ),
    ),
    shifts: teams.map(
      (_, i) =>
        (has("volume") ? projected[i]! * 2 : 0) -
        (has("congestion") ? congestion[i]! * 1.5 : 0),
    ),
  });
}

import { NHL_HOCKEY_OVERALL_VERSION } from "./rating-versions";
import war23 from "../../data/nhl-war23.json";
import { predictNhlWar2, projectedNhlWarRate } from "./nhl-war2";
import type { NhlConditionalTalentArtifact } from "../../types/nhl-conditional-talent";
import type {
  NhlCurrentTalentSnapshot,
  NhlNightlySignals,
} from "../../types/nhl-current-talent";
import type { NhlContractTalentSeason } from "../../types/nhl-contract-talent";
import { predictConditionalNhlTalent } from "./nhl-conditional-talent";
import reviewed from "../../data/nhl-current-talent.json";
import { completeNhlSignals, validNhlExposure } from "./nhl-nightly-validation";

type Nightly = typeof reviewed & {
  unrankedIds?: number[];
  war23?: NhlNightlySignals;
};
function indexed(snapshot: Nightly) {
  return {
    ...snapshot,
    byId: new Map(snapshot.rows.map((r) => [r.nhlPlayerId, r])),
  };
}
export const bundledTalent = indexed(reviewed);

export function parseNightlyTalent(input: unknown) {
  const s = input as Nightly;
  if (
    s?.seasonStartYear !== reviewed.seasonStartYear ||
    !Number.isFinite(s.goalieSavingPer60) ||
    s.modelVersion !== reviewed.modelVersion ||
    typeof s.through !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(s.through) ||
    s.through < reviewed.through ||
    !Number.isSafeInteger(s.sourceFetchedAt) ||
    s.sourceFetchedAt < reviewed.sourceFetchedAt ||
    !(Date.parse(s.through) <= s.sourceFetchedAt) ||
    typeof s.sourceHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(s.sourceHash) ||
    !Array.isArray(s.rows) ||
    s.rows.length < reviewed.rows.length ||
    !s.rows.every(
      (r) =>
        r &&
        typeof r.name === "string" &&
        r.name.trim() &&
        typeof r.team === "string" &&
        r.team.trim() &&
        Number.isSafeInteger(r.nhlPlayerId) &&
        r.nhlPlayerId > 0 &&
        ["F", "D", "G"].includes(r.position) &&
        validNhlExposure(r, s.seasonStartYear, s.through) &&
        Number.isFinite(r.goalsAboveReplacement),
    )
  )
    return;
  if (s.war23 !== undefined && !completeNhlSignals(s.war23, s.through, s.rows))
    return;
  const result = indexed(s);
  // An official qualification change may legitimately remove a ranked player.
  if (
    s.unrankedIds !== undefined &&
    (!Array.isArray(s.unrankedIds) ||
      !s.unrankedIds.every(
        (id) => Number.isSafeInteger(id) && id > 0 && !result.byId.has(id),
      ))
  )
    return;
  const unranked = new Set(s.unrankedIds);
  if (
    result.byId.size === s.rows.length &&
    reviewed.rows.every(
      (row) =>
        result.byId.has(row.nhlPlayerId) || unranked.has(row.nhlPlayerId),
    )
  )
    return result;
}

/** Use one reviewed measurement at a time, never a mixture of two cutoffs. */
export function currentTalentObservation(
  player: { id: string; nhlPlayerId: number | null; position: string },
  seasonStartYear: number,
  live?: NhlContractTalentSeason & { nhlPlayerId: number | null },
  snapshot = bundledTalent,
): (NhlContractTalentSeason & { nhlPlayerId: number | null }) | undefined {
  if (!player.nhlPlayerId) return;
  const row =
    live?.playerId === player.id &&
    live.nhlPlayerId === player.nhlPlayerId &&
    live.position === player.position &&
    live.seasonStartYear === seasonStartYear
      ? live
      : undefined;
  const saved = snapshot.byId.get(player.nhlPlayerId);
  if (
    !saved ||
    seasonStartYear !== snapshot.seasonStartYear ||
    saved.position !== player.position ||
    (saved.position !== "F" && saved.position !== "D" && saved.position !== "G")
  )
    return row;
  if (
    row?.qualification === "ranked" &&
    row.modelVersion === snapshot.modelVersion &&
    row.goalsAboveReplacement !== null &&
    row.minutes > 0 &&
    (row.sourceFetchedAt ?? 0) >= snapshot.sourceFetchedAt
  )
    return row;
  return {
    ...saved,
    position: saved.position,
    seasonStartYear,
    playerId: player.id,
    complete: false,
    teamGames: null,
    qualification: "ranked",
    modelVersion: snapshot.modelVersion,
    sourceFetchedAt: snapshot.sourceFetchedAt,
    sourceHash: snapshot.sourceHash,
  };
}

/** A fresh cumulative line replaces the previous snapshot; never feed the
 * previous posterior back as a prior, or the same season is counted twice.
 * Use only reviewed season measurements.
 */
export function snapshotCurrentNhlTalent(
  artifact: NhlConditionalTalentArtifact,
  nhlPlayerId: number,
  targetYear: number,
  current?: NhlContractTalentSeason & { nhlPlayerId: number | null },
  model: "conditional" | "war2" = "conditional",
  snapshot = bundledTalent,
): NhlCurrentTalentSnapshot {
  if (targetYear !== artifact.cutoffYear + 1)
    throw Error("Current talent needs the current preseason reference");
  const prediction = (
    model === "war2" ? predictNhlWar2 : predictConditionalNhlTalent
  )(artifact, nhlPlayerId, targetYear);
  const result: NhlCurrentTalentSnapshot = {
    version: "nhl-current-talent-v1",
    units: "goals-above-replacement-per-60-minutes",
    prediction,
    ratePer60: prediction.ratePer60,
    basis: "preseason-only",
    currentMinutes: 0,
    currentSeasonWeight: 0,
    sourceFetchedAt: null,
    status: prediction.status,
  };
  if (!current) return result;
  if (
    current.nhlPlayerId !== nhlPlayerId ||
    current.seasonStartYear + 1 !== targetYear ||
    !["F", "D", "G"].includes(current.position) ||
    (prediction.position !== null &&
      prediction.position !== current.position) ||
    !Number.isSafeInteger(current.games) ||
    current.games <= 0 ||
    !Number.isFinite(current.minutes) ||
    current.minutes < 0 ||
    (current.goalsAboveReplacement !== null &&
      !Number.isFinite(current.goalsAboveReplacement))
  )
    throw Error("Invalid current NHL talent identity or scope");
  result.basis = "current-unrated";
  if (
    current.modelVersion !== NHL_HOCKEY_OVERALL_VERSION ||
    current.qualification !== "ranked" ||
    current.goalsAboveReplacement === null ||
    current.minutes === 0
  )
    return result;

  const ref = artifact.references.find((r) => r.position === current.position)!;
  // The completed-history forecast already advances age to this season and
  // includes the fitted deployment/trend corrections. Do not age it again.
  // A rookie starts at the position prior, but needs real minutes to be rated.
  // A goalie observation and the league saving rate must share a cutoff.
  if (
    model === "war2" &&
    current.position === "G" &&
    (current.sourceHash !== snapshot.sourceHash ||
      current.sourceFetchedAt !== snapshot.sourceFetchedAt ||
      current.seasonStartYear !== snapshot.seasonStartYear)
  )
    return result;
  const prior =
    prediction.ratePer60 ??
    (model === "war2"
      ? projectedNhlWarRate(current.position, ref.priorMean)
      : ref.priorMean);
  const variance =
    prediction.latentStandardDeviation === null
      ? ref.priorVariance
      : prediction.latentStandardDeviation ** 2;
  const noise = ref.observationNoise / current.minutes;
  const gain = (ref.rateSignalWeight * variance) / (variance + noise);
  const rawRate = (current.goalsAboveReplacement * 60) / current.minutes;
  const observed =
    model === "war2"
      ? projectedNhlWarRate(
          current.position,
          rawRate,
          snapshot.goalieSavingPer60,
        )
      : rawRate;
  let updated = prior + gain * (observed - prior);
  const extra = snapshot.war23;
  const pos = current.position;
  const signal = extra?.players[nhlPlayerId];
  const saved = snapshot.byId.get(nhlPlayerId);
  if (
    model === "war2" &&
    targetYear === 2027 &&
    extra &&
    extra.games >= 672 &&
    extra.games <= 1344 &&
    (pos === "F" || pos === "G") &&
    signal?.pos === pos &&
    prediction.ratePer60 !== null &&
    current.sourceHash === snapshot.sourceHash &&
    current.sourceFetchedAt === snapshot.sourceFetchedAt &&
    saved?.minutes === current.minutes &&
    saved.goalsAboveReplacement === current.goalsAboveReplacement
  ) {
    const fit = war23.fits[`${pos}${extra.games >= 1008 ? 75 : 50}`];
    const goalieShift =
      pos === "G" ? (war23.goalies as Record<number, number>)[nhlPlayerId] : 0;
    if (goalieShift !== undefined) {
      const w = fit.weights;
      const correction =
        fit.bias +
        signal.value +
        w.signal * (observed - prior) +
        w.exposure * Math.log1p(current.minutes) +
        w.weight * gain +
        (1 - gain) * goalieShift;
      updated += 0.9 * correction;
    }
  }
  if (!Number.isFinite(updated)) throw Error("Current NHL talent overflow");
  return {
    ...result,
    ratePer60: updated,
    basis: "current-season-update",
    currentMinutes: current.minutes,
    currentSeasonWeight: gain,
    sourceFetchedAt: current.sourceFetchedAt ?? null,
    status: prediction.ratePer60 === null ? "limited-history" : "qualified",
  };
}

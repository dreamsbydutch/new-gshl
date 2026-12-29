import type { NhlConditionalTalentArtifact } from "../../types/nhl-conditional-talent";
import type { NhlCurrentTalentSnapshot } from "../../types/nhl-current-talent";
import type { NhlContractTalentSeason } from "../../types/nhl-contract-talent";
import { predictConditionalNhlTalent } from "./nhl-conditional-talent";

/** A fresh cumulative line replaces the previous snapshot; never feed the
 * previous posterior back as a prior, or the same season is counted twice.
 * Only source-verified rows from the existing talentSeason adapter belong here.
 */
export function snapshotCurrentNhlTalent(
  artifact: NhlConditionalTalentArtifact,
  nhlPlayerId: number,
  targetYear: number,
  current?: NhlContractTalentSeason & { nhlPlayerId: number | null },
): NhlCurrentTalentSnapshot {
  if (targetYear !== artifact.cutoffYear + 1)
    throw Error("Current talent needs the current preseason reference");
  const prediction = predictConditionalNhlTalent(
    artifact,
    nhlPlayerId,
    targetYear,
  );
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
    current.modelVersion !== "nhl-hockey-overall-reviewed-v1" ||
    current.qualification !== "ranked" ||
    current.goalsAboveReplacement === null ||
    current.minutes === 0
  )
    return result;

  const ref = artifact.references.find((r) => r.position === current.position)!;
  // The completed-history forecast already advances age to this season and
  // includes the fitted deployment/trend corrections. Do not age it again.
  // A rookie starts at the position prior, but needs real minutes to be rated.
  const prior = prediction.ratePer60 ?? ref.priorMean;
  const variance =
    prediction.latentStandardDeviation === null
      ? ref.priorVariance
      : prediction.latentStandardDeviation ** 2;
  const noise = ref.observationNoise / current.minutes;
  const gain = (ref.rateSignalWeight * variance) / (variance + noise);
  const observed = (current.goalsAboveReplacement * 60) / current.minutes;
  const updated = prior + gain * (observed - prior);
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

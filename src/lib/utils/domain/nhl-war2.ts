import calibration from "../../data/nhl-war22.json";
import { recordedNhlWarGoals } from "./nhl-recorded-war";
import artifact from "../../data/nhl-war21.json";
import type { NhlConditionalTalentArtifact } from "../../types/nhl-conditional-talent";
import { predictConditionalNhlTalent } from "./nhl-conditional-talent";

const PROJECTED_GOALIE_STRENGTH = 0.5;
const rates = new Map(artifact.rows.map((row) => [row.nhlPlayerId, row]));
if (
  artifact.version !== "nhl-war-v2.1" ||
  !rates.size ||
  rates.size !== artifact.rows.length ||
  artifact.rows.some(
    (row) =>
      !Number.isSafeInteger(row.nhlPlayerId) ||
      row.nhlPlayerId <= 0 ||
      !["F", "D", "G"].includes(row.position) ||
      !Number.isFinite(row.ratePer60),
  )
)
  throw Error("Invalid NHL WAR 2.1 forecast");

export function supportsNhlWar2(history: NhlConditionalTalentArtifact) {
  return (
    history.cutoffYear === calibration.current.seasonStartYear &&
    history.cutoffYear === artifact.cutoffYear &&
    history.sourceSha256 === artifact.sourceSha256
  );
}

// Keep history-based confidence and prior variance for the nightly update.
// The frozen replay exports goals/60, before lineup usage and win conversion.
export function predictNhlWar21(
  history: NhlConditionalTalentArtifact,
  id: number,
  year: number,
) {
  if (!supportsNhlWar2(history) || year !== artifact.cutoffYear + 1)
    throw Error("WAR 2.1 requires matching preseason history");
  const prior = predictConditionalNhlTalent(history, id, year);
  const row = rates.get(id);
  if (!row && (prior.position === null || prior.absentSeasons > 0))
    return prior;
  if (row?.position !== prior.position)
    throw Error("WAR 2.1 forecast does not match player history");
  return { ...prior, ratePer60: row.ratePer60 };
}

// WAR 2.1 centers goalies on three completed seasons. Replace only the
// saving component of that reference, preserving the other contributions.
export function projectedNhlWarRate(
  position: string,
  rate: number,
  savingPer60 = calibration.current.preseasonSavingPer60,
) {
  const recordedRate = recordedNhlWarGoals(
    calibration.current.seasonStartYear,
    position,
    60,
    rate,
    savingPer60,
  )!;
  // Match the replay by scaling only the change from the WAR 2.1 rate.
  if (position !== "G") return recordedRate;
  return (
    rate +
    (PROJECTED_GOALIE_STRENGTH / calibration.strength) * (recordedRate - rate)
  );
}

export function predictNhlWar2(
  history: NhlConditionalTalentArtifact,
  id: number,
  year: number,
) {
  const prediction = predictNhlWar21(history, id, year);
  if (prediction.position === null || prediction.ratePer60 === null)
    return prediction;
  return {
    ...prediction,
    ratePer60: projectedNhlWarRate(prediction.position, prediction.ratePer60),
  };
}

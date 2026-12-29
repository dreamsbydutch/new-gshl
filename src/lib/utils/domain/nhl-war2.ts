import artifact from "../../data/nhl-war21.json";
import type { NhlConditionalTalentArtifact } from "../../types/nhl-conditional-talent";
import { predictConditionalNhlTalent } from "./nhl-conditional-talent";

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
    history.cutoffYear === artifact.cutoffYear &&
    history.sourceSha256 === artifact.sourceSha256
  );
}

// Keep history-based confidence and prior variance for the nightly update.
// The frozen replay exports goals/60, before lineup usage and win conversion.
export function predictNhlWar2(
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

import calibration from "../../data/nhl-war22.json";
import type { NhlContractTalentSeason } from "../../types/nhl-contract-talent";

const seasons = new Map(calibration.seasons.map((s) => [s.seasonStartYear, s]));
if (
  calibration.version !== "nhl-war-v2.2" ||
  calibration.strength !== 0.8 ||
  seasons.size !== 18 ||
  calibration.seasons.some(
    (s, i) =>
      s.seasonStartYear !== 2008 + i ||
      !Number.isFinite(s.goalieDeltaPer60) ||
      ![s.F, s.D, s.G].every((n) => Number.isFinite(n) && n >= 0.5 && n <= 1.5),
  )
)
  throw Error("Invalid recorded WAR calibration");

// Return goal equivalents so existing totals, /60, /82 and display conversion
// operate on the same unrounded value. Never feed this back into talent fits.
export function recordedNhlWarGoals(
  startYear: number,
  position: string,
  minutes: number,
  gar: number | null,
) {
  const s = seasons.get(startYear);
  if (
    !s ||
    gar === null ||
    (position !== "F" && position !== "D" && position !== "G")
  )
    return gar;
  const delta = position === "G" ? (s.goalieDeltaPer60 * minutes) / 60 : 0;
  const adjusted = (gar + delta) * s[position];
  return gar + calibration.strength * (adjusted - gar);
}

export function recordedWarRow<
  T extends Pick<
    NhlContractTalentSeason,
    "seasonStartYear" | "minutes" | "goalsAboveReplacement" | "qualification"
  > & { position: string },
>(row: T) {
  if (row.qualification !== "ranked") return row;
  return {
    ...row,
    goalsAboveReplacement: recordedNhlWarGoals(
      row.seasonStartYear,
      row.position,
      row.minutes,
      row.goalsAboveReplacement,
    ),
  };
}

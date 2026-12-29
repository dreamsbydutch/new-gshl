import calibration from "../../data/nhl-war22.json";
import type { NhlContractTalentSeason } from "../../types/nhl-contract-talent";

import type { bundledTalent } from "./nhl-current-talent";
import type { NhlContractTalentPopulation } from "../../types/nhl-contract-talent-view";

const current = calibration.current;
const seasons = new Map(calibration.seasons.map((s) => [s.seasonStartYear, s]));
if (
  calibration.version !== "nhl-war-v2.2" ||
  calibration.strength !== 0.8 ||
  current.seasonStartYear !== 2026 ||
  !Number.isFinite(current.reservePer60) ||
  !Number.isFinite(current.preseasonSavingPer60) ||
  ![current.F, current.D, current.G].every((n) => n >= 0.5 && n <= 1.5) ||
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
  goalieSavingPer60?: number,
) {
  const s =
    startYear === current.seasonStartYear &&
    goalieSavingPer60 !== undefined &&
    Number.isFinite(goalieSavingPer60)
      ? {
          ...current,
          goalieDeltaPer60: current.reservePer60 - goalieSavingPer60,
        }
      : seasons.get(startYear);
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

/** Calculate the entire ranked cohort from one nightly cutoff. */
export function currentRecordedWar(snapshot: typeof bundledTalent) {
  const {
    seasonStartYear,
    modelVersion,
    sourceHash,
    sourceFetchedAt,
    goalieSavingPer60,
  } = snapshot;
  return snapshot.rows.map((row) => {
    const { position, minutes, goalsAboveReplacement } = row;
    if (position !== "F" && position !== "D" && position !== "G")
      throw Error("Invalid NHL position");
    return {
      ...row,
      position,
      seasonStartYear,
      modelVersion,
      sourceHash,
      sourceFetchedAt,
      playerId: "nhl:" + row.nhlPlayerId,
      teams: row.team.split(",").map((t) => t.trim()),
      teamGames: null,
      complete: false,
      qualification: "ranked",
      goalsAboveReplacement: recordedNhlWarGoals(
        seasonStartYear,
        position,
        minutes,
        goalsAboveReplacement,
        goalieSavingPer60,
      ),
    } as const;
  });
}

export function recordedContractSeasons(
  populations: readonly NhlContractTalentPopulation[],
  contracts: readonly { playerId?: string; nhlPlayerId?: number | null }[],
  snapshot: typeof bundledTalent,
) {
  const ids = new Map<string, number>();
  for (const p of populations)
    for (const row of p.observations)
      if (row.nhlPlayerId) ids.set(row.playerId, row.nhlPlayerId);
  for (const c of contracts)
    if (c.playerId && c.nhlPlayerId && !ids.has(c.playerId))
      ids.set(c.playerId, c.nhlPlayerId);
  const rows = new Map(
    currentRecordedWar(snapshot).map((row) => [row.nhlPlayerId, row]),
  );
  return populations.map((p) =>
    p.seasonStartYear !== snapshot.seasonStartYear
      ? { ...p, observations: p.observations.map(recordedWarRow) }
      : {
          ...p,
          populationComplete: false,
          teamGames: null,
          observations: Array.from(ids).flatMap(([playerId, id]) => {
            const row = rows.get(id);
            return row ? [{ ...row, playerId }] : [];
          }),
        },
  );
}

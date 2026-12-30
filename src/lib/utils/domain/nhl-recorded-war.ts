import { nhlWar } from "./nhl-war-units";
import calibration from "../../data/nhl-war22.json";
import goalieQuality from "../../data/nhl-goalie-quality.json";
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

const goalieSeasons = new Map(
  goalieQuality.seasons.map((s) => [s.seasonStartYear, s]),
);
if (
  goalieQuality.version !== "nhl-goalie-quality-v1" ||
  !(goalieQuality.priorMinutes > 0) ||
  goalieQuality.current.seasonStartYear !== current.seasonStartYear ||
  goalieSeasons.size !== seasons.size ||
  goalieQuality.seasons.some(
    (s) =>
      !seasons.has(s.seasonStartYear) ||
      ![s.savingPer60, s.reservePer60, s.G].every(Number.isFinite),
  )
)
  throw Error("Invalid goalie quality calibration");

/**
 * Goal equivalents shown for a recorded season. Skaters use WAR 2.2. Goalies
 * are scored on quality, then given the same reserve reference and wins scale:
 * the rate above the season's average goalie is discounted by how little ice
 * time supports it. Season totals only: never pass a per-60 rate.
 */
export function recordedSeasonWarGoals(
  startYear: number,
  position: string,
  minutes: number,
  gar: number | null,
  goalieSavingPer60?: number,
) {
  if (position !== "G")
    return recordedNhlWarGoals(
      startYear,
      position,
      minutes,
      gar,
      goalieSavingPer60,
    );
  const season =
    startYear === goalieQuality.current.seasonStartYear
      ? goalieSavingPer60 !== undefined && Number.isFinite(goalieSavingPer60)
        ? { ...goalieQuality.current, savingPer60: goalieSavingPer60 }
        : undefined
      : goalieSeasons.get(startYear);
  if (!season || gar === null || !(minutes > 0)) return gar;
  const hours = minutes / 60;
  const aboveAverage = gar - season.savingPer60 * hours;
  const reliability = minutes / (minutes + goalieQuality.priorMinutes);
  return season.G * (aboveAverage * reliability + season.reservePer60 * hours);
}

// WAR 2.2 for skaters and goalie projections. Return goal equivalents so existing totals, /60, /82 and display conversion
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

/** Current-season WAR needs the nightly cohort baseline, even for skaters. */
export function historicalSeasonWar(
  year: number,
  position: string,
  minutes: number,
  goals: number | null,
) {
  if (year === current.seasonStartYear) return null;
  return nhlWar(recordedSeasonWarGoals(year, position, minutes, goals));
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
    goalsAboveReplacement: recordedSeasonWarGoals(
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
    const adjusted = recordedSeasonWarGoals(
      seasonStartYear,
      position,
      minutes,
      goalsAboveReplacement,
      goalieSavingPer60,
    );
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
      goalsAboveReplacement: adjusted,
      winsAboveReplacement: nhlWar(adjusted),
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

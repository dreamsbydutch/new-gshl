import type { Infer } from "convex/values";
import { type nhlSeasonValueResult } from "./nhlSeasonValueFields";
import {
  NHL_HOCKEY_OVERALL_VERSION,
  NHL_SEASON_VALUE_V1,
  NHL_SEASON_VALUE_VERSION,
} from "../../src/lib/utils/domain/rating-versions";
import { canonicalJson } from "./canonicalJson";

export function validateSeasonValue(
  result: Infer<typeof nhlSeasonValueResult>,
  modelVersion = NHL_SEASON_VALUE_V1,
) {
  const gameModel = modelVersion === NHL_SEASON_VALUE_VERSION;
  const overallModel = modelVersion === NHL_HOCKEY_OVERALL_VERSION;
  if (gameModel !== Boolean(result.gameValue))
    throw new Error("Model version and game-value details differ");
  if (overallModel !== Boolean(result.hockeyOverall))
    throw new Error("Model version and hockey-overall details differ");
  if (gameModel) {
    const detail = result.gameValue!;
    const checkFinite = (value: unknown): void => {
      if (typeof value === "number" && !Number.isFinite(value))
        throw new Error("Non-finite game value");
      if (value && typeof value === "object")
        Object.values(value).forEach(checkFinite);
    };
    checkFinite(detail);
    const { offensiveProcess, defensiveProcess, adjustedProcess } =
      detail.components;
    if (
      (offensiveProcess === undefined) !== (defensiveProcess === undefined) ||
      (offensiveProcess !== undefined &&
        defensiveProcess !== undefined &&
        Math.abs(offensiveProcess + defensiveProcess - adjustedProcess) >
          0.000151)
    )
      throw new Error(
        "Offensive and defensive process must reconcile with adjusted process",
      );
    if (
      ![
        "2026-09-30-partial-games-and-penalty-shots",
        "2026-10-18-fitted-process-coverage",
        "2026-10-18-reviewed-process-and-penalties",
      ].includes(detail.revision) ||
      result.impactPer60 !== null ||
      !Number.isInteger(detail.includedGames) ||
      detail.includedGames < 0 ||
      detail.includedGames > result.games ||
      !Number.isInteger(detail.verifiedGames) ||
      detail.verifiedGames < 0 ||
      detail.verifiedGames > detail.includedGames ||
      detail.modeledMinutes < 0 ||
      detail.coverage < 0 ||
      Object.values(detail.componentCoverage).some((x) => x < 0)
    )
      throw new Error("Invalid game-value exposure or revision");
    if (
      result.status === "rated" &&
      (detail.abilityPer60 === null ||
        detail.abilityRank === null ||
        !Number.isInteger(detail.abilityRank) ||
        detail.abilityRank < 1)
    )
      throw new Error("Qualified game values require ability rank");
    if (result.status !== "rated" && detail.abilityRank !== null)
      throw new Error("Unqualified game values cannot have ability rank");
    if (
      result.status === "incomplete" &&
      (detail.observedValue !== null || detail.abilityPer60 !== null)
    )
      throw new Error("Incomplete game values cannot have ability scores");
    if (
      detail.samplingInterval &&
      (detail.samplingInterval.low > detail.samplingInterval.high ||
        detail.samplingInterval.bestRank < 1 ||
        detail.samplingInterval.bestRank > detail.samplingInterval.worstRank)
    )
      throw new Error("Invalid sampling interval");
  }
  for (const [name, value] of Object.entries(result)) {
    if (typeof value === "number" && !Number.isFinite(value))
      throw new Error(`Non-finite ${name}`);
  }
  if (
    !Number.isInteger(result.nhlPlayerId) ||
    result.nhlPlayerId <= 0 ||
    !Number.isInteger(result.games) ||
    result.games <= 0 ||
    result.minutes <= 0
  )
    throw new Error("Invalid NHL identity or exposure");
  if (overallModel) {
    validateHockeyOverall(result);
    return;
  }
  if (result.status === "incomplete") {
    if (
      !result.missing.length ||
      [
        result.seasonValue,
        result.seasonRating,
        result.impactPer60,
        result.rank,
      ].some((x) => x !== null)
    )
      throw new Error("Incomplete results must not have scores");
  } else {
    if (
      result.missing.length ||
      result.seasonValue === null ||
      (!gameModel && result.impactPer60 === null)
    )
      throw new Error("Complete results require values");
    if (
      result.status === "rated" &&
      (result.rank === null ||
        !Number.isInteger(result.rank) ||
        result.rank < 1 ||
        result.seasonRating === null)
    )
      throw new Error("Qualified results require rank and percentile");
    if (
      result.status === "provisional" &&
      (result.rank !== null || result.seasonRating !== null)
    )
      throw new Error("Provisional results cannot have official ranks");
  }
  for (const score of [result.seasonRating, result.impactPer60])
    if (score !== null && (score < 0 || score > 100))
      throw new Error("Display rating outside 0–100");
}

/** This model stores its sole overall score in signed goal units, never a percentile. */
function validateHockeyOverall(result: Infer<typeof nhlSeasonValueResult>) {
  const detail = result.hockeyOverall!;
  const finite = (value: unknown): void => {
    if (typeof value === "number" && !Number.isFinite(value))
      throw new Error("Non-finite hockey-overall detail");
    if (value && typeof value === "object")
      Object.values(value).forEach(finite);
  };
  finite(detail);
  const positiveRank = (value: number | null) =>
    value === null || (Number.isInteger(value) && value > 0);
  if (
    detail.method !== NHL_HOCKEY_OVERALL_VERSION ||
    detail.revision !== "2026-10-19-reviewed-annual-crossfit" ||
    detail.reference !== "annual-depth-proxy" ||
    detail.units !== "goals-above-same-position-reference" ||
    detail.sourceStatus !== result.status ||
    result.seasonRating !== null ||
    result.impactPer60 !== null
  )
    throw new Error(
      "Invalid hockey-overall method or separate ability contract",
    );
  if (
    [
      detail.sourceArtifactHash,
      detail.rawValueArtifactHash,
      detail.referenceArtifactHash,
    ].some((h) => !/^[a-f0-9]{64}$/.test(h))
  )
    throw new Error("Invalid hockey-overall provenance");
  if (
    !Number.isInteger(detail.includedGames) ||
    detail.includedGames < 0 ||
    detail.includedGames > result.games ||
    !Number.isInteger(detail.verifiedGames) ||
    detail.verifiedGames < 0 ||
    detail.verifiedGames > detail.includedGames ||
    detail.modeledMinutes < 0 ||
    !Number.isInteger(detail.coverage.missingGoals) ||
    Object.values(detail.coverage).some((v) => v < 0) ||
    !positiveRank(detail.abilityPositionRank)
  )
    throw new Error("Invalid hockey-overall exposure or ability rank");
  if (
    (result.status === "rated" &&
      (detail.abilityPer60 === null || detail.abilityPositionRank === null)) ||
    (result.status !== "rated" && detail.abilityPositionRank !== null) ||
    (result.status === "incomplete" && detail.abilityPer60 !== null)
  )
    throw new Error("Invalid separate hockey ability qualification");
  // Source qualification is independent of whether replacement references exist.
  if (result.status === "rated") {
    const minutesTolerance = 0.000051 * result.minutes + 0.000051;
    const officialMinutes = result.minutes * detail.coverage.officialMinutes;
    const modeledRatio =
      result.position === "G"
        ? detail.coverage.officialMinutes
        : detail.coverage.processMinutes;
    if (
      detail.coverage.missingGoals !== 0 ||
      [
        detail.coverage.officialMinutes,
        detail.coverage.individualShots,
        ...(result.position === "G" ? [] : [detail.coverage.processMinutes]),
      ].some((c) => c < 0.95 || c > 1.03) ||
      officialMinutes + minutesTolerance <
        (result.position === "G" ? 300 : 200) ||
      detail.modeledMinutes > result.minutes * 1.03 + minutesTolerance ||
      Math.abs(detail.modeledMinutes - modeledRatio * result.minutes) >
        minutesTolerance
    )
      throw new Error("Invalid source-rated hockey exposure");
  }
  if (detail.qualification === "ranked") {
    if (
      result.status !== "rated" ||
      result.missing.length ||
      detail.components === null ||
      result.seasonValue === null ||
      result.rank === null ||
      !positiveRank(result.rank) ||
      detail.coverage.missingGoals !== 0 ||
      [
        detail.coverage.officialMinutes,
        detail.coverage.individualShots,
        ...(result.position === "G" ? [] : [detail.coverage.processMinutes]),
      ].some((c) => c < 0.95 || c > 1.03)
    )
      throw new Error("Invalid ranked hockey-overall qualification");
    if (
      Math.abs(
        Object.values(detail.components).reduce(
          (sum, value) => sum + value,
          0,
        ) - result.seasonValue,
      ) > 1e-8
    )
      throw new Error("Hockey-overall components do not reconcile");
    if (
      result.position === "G"
        ? detail.components.offensiveProcess !== 0 ||
          detail.components.defensiveProcess !== 0
        : detail.components.saving !== 0
    )
      throw new Error("Invalid position components");
  } else {
    if (
      result.seasonValue !== null ||
      result.rank !== null ||
      detail.components !== null ||
      (detail.qualification === "insufficient-reference"
        ? result.status !== "rated"
        : detail.qualification !== result.status)
    )
      throw new Error("Unqualified hockey-overall results cannot have scores");
  }
  if ((result.status === "incomplete") !== Boolean(result.missing.length))
    throw new Error("Invalid missing-source qualification");
  for (const alternative of Object.values(detail.depthSensitivity)) {
    if (
      (alternative.value === null) !== (alternative.rank === null) ||
      !positiveRank(alternative.rank) ||
      (detail.qualification !== "ranked" &&
        result.status !== "rated" &&
        alternative.value !== null)
    )
      throw new Error("Invalid replacement-depth sensitivity");
  }
}

export const repairStatFields = [
  "GP",
  "GS",
  "G",
  "A",
  "P",
  "PM",
  "PIM",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
  "QS",
  "RBS",
  "TOI",
] as const;

export function repairObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Repair document must be an object");
  return value as Record<string, unknown>;
}

export function repairAllowFields(
  value: Record<string, unknown>,
  allowed: readonly string[],
) {
  if (Object.keys(value).some((key) => !allowed.includes(key)))
    throw new Error(
      "Repair attempts to change a protected or unsupported field",
    );
}

export function repairNhlIdentity(value: number): string {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error("Repair requires a positive integer NHL player ID");
  return String(value);
}

export function repairCompleteStats(row: Record<string, unknown>) {
  if (!["F", "D", "G"].includes(String(row.posGroup)))
    throw new Error("Repair requires an explicit NHL position group");
  const required =
    row.posGroup === "G"
      ? ["GP", "GS", "W", "GA", "GAA", "SV", "SA", "SVP", "SO", "TOI"]
      : ["GP", "G", "A", "P", "PM", "PIM", "PPP", "SOG", "HIT", "BLK", "TOI"];
  for (const key of required) {
    // A goalie with no shots has no defined save percentage. Preserve source null.
    if (key === "SVP" && row.SVP === null && row.SA === 0 && row.SV === 0)
      continue;
    if (typeof row[key] !== "number" || !Number.isFinite(row[key]))
      throw new Error(
        "Repair requires complete finite official role statistics",
      );
  }
  for (const key of repairStatFields) {
    const value = row[key];
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== "number" ||
        !Number.isFinite(value) ||
        (key !== "PM" && value < 0))
    )
      throw new Error("Invalid repaired NHL statistic");
    if (
      value !== undefined &&
      value !== null &&
      !["TOI", "GAA", "SVP"].includes(key) &&
      !Number.isInteger(value)
    )
      throw new Error("NHL counting statistics must be integers");
  }
  if (
    row.seasonRating !== null &&
    (typeof row.seasonRating !== "number" ||
      !Number.isFinite(row.seasonRating) ||
      row.seasonRating < 0)
  )
    throw new Error("Repair requires a finite category season rating");
  if (
    row.nhlPos !== undefined &&
    row.nhlPos !== null &&
    (!Array.isArray(row.nhlPos) ||
      !row.nhlPos.every((p) => typeof p === "string"))
  )
    throw new Error("Invalid repaired position list");
  if (
    row.nhlTeam !== undefined &&
    row.nhlTeam !== null &&
    (!Array.isArray(row.nhlTeam) ||
      !row.nhlTeam.every((p) => typeof p === "string"))
  )
    throw new Error("Invalid repaired NHL team list");
  if (
    row.age !== undefined &&
    row.age !== null &&
    (typeof row.age !== "number" || !Number.isFinite(row.age) || row.age < 0)
  )
    throw new Error("Invalid repaired age");
}

export function stableRatingJson(value: unknown): string {
  return canonicalJson(value);
}

export function statLinePrecondition(row: Record<string, unknown>): string {
  return stableRatingJson(
    Object.fromEntries(
      Object.entries(row).filter(([key]) => key !== "seasonRating"),
    ),
  );
}

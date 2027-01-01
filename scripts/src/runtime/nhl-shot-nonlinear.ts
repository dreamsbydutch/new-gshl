import { SHOT_FEATURES, type ShotTrainingRow } from "./nhl-shot-quality";

type Node = Readonly<{
  featureIndex: number;
  threshold: number;
  left: number;
  right: number;
  leaf: number;
  value: number;
  missingLeft: number;
}>;
export type NhlNonlinearShotModel = Readonly<{
  version: "nhl-shot-nonlinear-research-v1";
  featureNames: readonly string[];
  initialLogOdds: number;
  trees: readonly (readonly Node[])[];
  provenance: Readonly<{
    sklearnVersion: "1.7.1";
    trainedBefore: string;
    testFrom: string;
    sourceRowsSha256: string;
    sourceAnalysisSha256: string;
    sourcePredictionsSha256: string;
    learningRate: number;
    leafValuesIncludeLearningRate: true;
  }>;
}>;
/** Encoding matches the pinned Python research encoder, including explicit NaNs. */
export function nonlinearShotFeatures(row: ShotTrainingRow): number[] {
  if (
    row.features.length !== SHOT_FEATURES.length ||
    SHOT_FEATURES.some((_, i) => !Number.isFinite(row.features[i]))
  )
    throw new Error("Invalid nonlinear shot features");
  const code = row.situation,
    home = row.shootingHome;
  if (
    typeof code !== "string" ||
    code.length !== 4 ||
    typeof home !== "boolean"
  )
    return [...row.features, NaN, NaN, NaN, NaN, NaN];
  if (!/^[01][3-6][3-6][01]$/.test(code))
    return [...row.features, Number(home), NaN, NaN, NaN, NaN];
  return [
    ...row.features,
    Number(home),
    Number(home ? code[2] : code[1]),
    Number(home ? code[1] : code[2]),
    Number(home ? code[3] : code[0]),
    Number(home ? code[0] : code[3]),
  ];
}

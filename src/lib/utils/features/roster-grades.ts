import { toNumber } from "../core/data";

export type NhlOverall = {
  playerId: string;
  overallRating?: string | number | null;
};
export type RosterGrade = {
  playerId: string;
  overallRating: number;
  overallRk: number;
};

export function rosterGrades(
  current: readonly NhlOverall[],
  previous: readonly NhlOverall[],
): RosterGrade[] {
  const grades = new Map<string, number>();
  for (const row of previous) {
    const grade = toNullableNumber(row.overallRating);
    if (grade !== null) grades.set(row.playerId, grade);
  }
  for (const row of current) {
    const grade = toNullableNumber(row.overallRating);
    if (grade !== null) grades.set(row.playerId, grade);
  }
  const ranks = new Map<number, number>();
  [...grades.values()]
    .sort((a, b) => b - a)
    .forEach((grade, index) => {
      if (!ranks.has(grade)) ranks.set(grade, index + 1);
    });
  return [...grades].map(([playerId, overallRating]) => ({
    playerId,
    overallRating,
    overallRk: ranks.get(overallRating)!,
  }));
}

function toNullableNumber(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = toNumber(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

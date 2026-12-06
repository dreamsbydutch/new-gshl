const MIN_SALARY = 1_000_000;
const MAX_SALARY = 10_000_000;
const SALARY_RANK_POINTS = [
  { rank: 3.5, salary: 10_000_000 },
  { rank: 21, salary: 9_000_000 },
  { rank: 35, salary: 8_000_000 },
  { rank: 154, salary: 5_000_000 },
  { rank: 240, salary: 2_000_000 },
  { rank: 285, salary: 1_000_000 },
] as const;

function interpolateSalaryByRank(rank: number): number {
  const highestSalaryPoint = SALARY_RANK_POINTS[0];
  const lowestSalaryPoint = SALARY_RANK_POINTS[SALARY_RANK_POINTS.length - 1];
  if (!Number.isFinite(rank) || rank <= 0) return MAX_SALARY;
  if (!highestSalaryPoint || !lowestSalaryPoint) return MIN_SALARY;
  if (rank <= highestSalaryPoint.rank) return MAX_SALARY;
  if (rank >= lowestSalaryPoint.rank) {
    return MIN_SALARY;
  }

  for (let index = 0; index < SALARY_RANK_POINTS.length - 1; index++) {
    const left = SALARY_RANK_POINTS[index];
    const right = SALARY_RANK_POINTS[index + 1];
    if (!left || !right) continue;
    if (rank <= right.rank) {
      const span = Math.max(right.rank - left.rank, 0.0001);
      const progress = (rank - left.rank) / span;
      return left.salary + progress * (right.salary - left.salary);
    }
  }

  return MIN_SALARY;
}

function roundSalary(value: number): number {
  return Math.round(value / 50_000) * 50_000;
}

export function getAgeMarketAdjustment(age: number | null): number {
  if (age === null) return 0;
  if (age <= 22) return 1.1;
  if (age <= 24) return 0.8;
  if (age <= 26) return 0.45;
  if (age <= 28) return 0.15;
  if (age <= 30) return 0;
  if (age <= 32) return -0.3;
  if (age <= 34) return -0.75;
  return -1.1;
}

export function buildSalaryByPlayerId(
  overallEntries: Array<{
    playerId: string;
    overallRating: number;
    seasonRating: number | null;
    age: number | null;
  }>,
): Map<string, number> {
  const rated = overallEntries
    .filter((entry) => Number.isFinite(entry.overallRating))
    .slice()
    .sort((left, right) => {
      const leftMarketScore =
        left.overallRating +
        0.08 * (left.seasonRating ?? left.overallRating) +
        getAgeMarketAdjustment(left.age);
      const rightMarketScore =
        right.overallRating +
        0.08 * (right.seasonRating ?? right.overallRating) +
        getAgeMarketAdjustment(right.age);
      const overallDiff = rightMarketScore - leftMarketScore;
      if (overallDiff !== 0) return overallDiff;

      const seasonDiff = (right.seasonRating ?? 0) - (left.seasonRating ?? 0);
      if (seasonDiff !== 0) return seasonDiff;

      const ageDiff =
        getAgeMarketAdjustment(right.age) - getAgeMarketAdjustment(left.age);
      if (ageDiff !== 0) return ageDiff;

      return left.playerId.localeCompare(right.playerId);
    });

  const salaryByPlayerId = new Map<string, number>();
  let index = 0;

  while (index < rated.length) {
    const score = rated[index]?.overallRating ?? 0;
    let end = index + 1;
    while ((rated[end]?.overallRating ?? Number.NaN) === score) {
      end += 1;
    }

    const averageRank = (index + 1 + end) / 2;
    const salary = roundSalary(interpolateSalaryByRank(averageRank));

    for (let current = index; current < end; current += 1) {
      const playerId = rated[current]?.playerId;
      if (!playerId) continue;
      salaryByPlayerId.set(playerId, salary);
    }

    index = end;
  }

  return salaryByPlayerId;
}

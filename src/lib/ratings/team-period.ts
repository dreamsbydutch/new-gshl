import { marketForYear, periodValue } from "./fantasy-market";
import { policy } from "./nhl-fantasy-impact";

export type TeamPeriodScope = "teamDay" | "teamWeek" | "season";

export interface TeamPeriodInput {
  year: number;
  raw: Record<string, number>;
  forwards: number;
  defense: number;
  goalies: number;
  categories?: readonly string[];
  minimum?: number;
  seasonWeeks?: number;
}

/**
 * Computes signed GSHL team expected-win impact for a team day, week, or
 * season block using the canonical market model for the given season year.
 */
export function calculateTeamPeriodImpact(
  scope: TeamPeriodScope,
  input: TeamPeriodInput,
): number {
  const market = marketForYear(
    input.year,
    input.categories,
    input.minimum ?? 2,
  );
  return periodValue(
    input.raw,
    input.forwards,
    input.defense,
    input.goalies,
    market,
    scope,
    input.seasonWeeks ?? policy.weeks,
  );
}

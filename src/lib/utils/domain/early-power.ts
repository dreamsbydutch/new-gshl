import type { TeamPowerInput, PublishedPower } from "../../types/team-power";
import { POWER_PROFILE, projectTeamPower } from "./team-power";

export const POWER_TRANSITION_END = 16;

/** Enter with a full week of opening evidence in Week 2. Taper both
 * adjustments to zero by Week 16. Confidence uses completed games only. */
export function projectAdaptivePower(
  teams: readonly TeamPowerInput[],
  week: number,
  options: {
    prior: boolean;
    confidence: boolean;
    /** Keep the original Week 6 experiment reproducible. */
    endWeek?: 6 | typeof POWER_TRANSITION_END;
    exposure?: readonly number[];
    shifts?: readonly number[];
  } = { prior: true, confidence: true },
): PublishedPower[] {
  const end = options.endWeek ?? POWER_TRANSITION_END;
  if (!Number.isInteger(week) || week < 2 || week >= end)
    return projectTeamPower(teams);
  const fade = (end - week) / (end - 2);
  const rows = projectTeamPower(teams, {
    ...POWER_PROFILE,
    priorWeeks: POWER_PROFILE.priorWeeks + (options.prior ? 0.5 * fade : 0),
  });
  const adjusted = rows.map((r, i) => {
    const played = teams[i]!.impact.filter((v) => v !== null).length;
    if (!played) return r;
    const exposure = options.exposure?.[i] ?? played;
    const coverage = Math.sqrt(exposure / played);
    const reliability =
      (options.confidence ? Math.sqrt(exposure / (exposure + 4)) : 1) *
      coverage;
    const grade =
      50 +
      (r.grade - 50) * (1 + fade * (reliability - 1)) +
      fade * (options.shifts?.[i] ?? 0);
    return { ...r, grade, percentile: 50 + (grade - 50) * 1.5 };
  });
  return adjusted.map((r) => ({
    ...r,
    rank: 1 + adjusted.filter((v) => v.grade > r.grade).length,
  }));
}

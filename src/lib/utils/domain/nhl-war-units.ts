// Inverse slope of team wins on goal differential, 160 NHL team-seasons
// from 2021-22 through 2025-26. See docs/product/nhl-war.md.
export const NHL_GOALS_PER_WIN = 6.08;

export function nhlWar(goals: number | null | undefined) {
  return goals == null || !Number.isFinite(goals)
    ? null
    : goals / NHL_GOALS_PER_WIN;
}

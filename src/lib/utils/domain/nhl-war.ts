import { formatSignedScore } from "../core/format";

// Inverse slope of team wins on goal differential, 160 NHL team-seasons
// from 2021-22 through 2025-26. See docs/product/nhl-war.md.
export const NHL_GOALS_PER_WIN = 6.08;

export function nhlWar(goals: number | null | undefined) {
  return goals == null || !Number.isFinite(goals)
    ? null
    : goals / NHL_GOALS_PER_WIN;
}

export function formatNhlWar(goals: number | null | undefined, decimals = 2) {
  const wins = nhlWar(goals);
  return formatSignedScore(
    wins === null ? null : Number(wins.toFixed(decimals)),
    decimals,
  );
}

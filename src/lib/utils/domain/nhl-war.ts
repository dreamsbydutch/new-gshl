import { formatSignedScore } from "../core/format";

import { nhlWar } from "./nhl-war-units";
export { nhlWar, NHL_GOALS_PER_WIN } from "./nhl-war-units";

export function formatNhlWar(goals: number | null | undefined, decimals = 2) {
  return formatRecordedWins(nhlWar(goals), decimals);
}

export function formatRecordedWins(wins: number | null, decimals = 2) {
  return formatSignedScore(
    wins === null ? null : Number(wins.toFixed(decimals)),
    decimals,
  );
}

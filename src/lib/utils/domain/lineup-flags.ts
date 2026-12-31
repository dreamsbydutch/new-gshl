import {
  isBenchPosition,
  isStartingPosition,
  lineupFlag,
  lineupPosition,
} from "./lineup";
export function computePlayerDayLineupFlags(row: Record<string, unknown>): {
  MS: string;
  BS: string;
} {
  const played =
    row.lineupAccountingFinalized !== false && lineupFlag(row.GP) === "1";
  if (!played) {
    return { MS: "", BS: "" };
  }

  const dailyPos = lineupPosition(row.dailyPos);
  const fullPos = lineupPosition(row.fullPos);
  const bestPos = lineupPosition(row.bestPos);
  const isGoalie = lineupPosition(row.posGroup) === "G";
  const isStarter = isStartingPosition(dailyPos);

  const MS =
    !isGoalie &&
    isBenchPosition(dailyPos) &&
    isStartingPosition(fullPos) &&
    fullPos !== "G"
      ? "1"
      : "";
  const BS = isStarter && bestPos === "BN" ? "1" : "";

  return { MS, BS };
}

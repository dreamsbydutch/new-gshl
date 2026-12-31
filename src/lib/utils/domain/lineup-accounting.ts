export function lineupPosition(value: unknown): string {
  if (typeof value !== "string") return "";
  const token = value.trim().toUpperCase();
  if (token === "UTIL") return "Util";
  if (["IRPLUS", "ILPLUS", "IL+"].includes(token)) return "IR+";
  return token;
}

export function hasPlayed(value: unknown) {
  return value === 1 || (typeof value === "string" && value.trim() === "1");
}

export function missingPlayedRating(row: Readonly<Record<string, unknown>>) {
  if (!hasPlayed(row.GP)) return false;
  const rating = row.Rating;
  return (
    !(
      typeof rating === "number" ||
      (typeof rating === "string" && rating.trim())
    ) || !Number.isFinite(Number(rating))
  );
}

export const skaterPositions = ["C", "LW", "RW", "D"] as const;
export function isStarter(value: unknown) {
  return [...skaterPositions, "Util", "G"].includes(lineupPosition(value));
}

export function computePlayerDayLineupFlags(
  row: Readonly<Record<string, unknown>>,
) {
  if (row.lineupAccountingFinalized === false || !hasPlayed(row.GP))
    return { MS: "", BS: "" };
  const daily = lineupPosition(row.dailyPos);
  const full = lineupPosition(row.fullPos);
  return {
    MS:
      lineupPosition(row.posGroup) !== "G" &&
      ["BN", "IR", "IR+"].includes(daily) &&
      full !== "G" &&
      isStarter(full)
        ? "1"
        : "",
    BS: isStarter(daily) && lineupPosition(row.bestPos) === "BN" ? "1" : "",
  };
}

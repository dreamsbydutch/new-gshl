export const NHL_SEASON_MIN_GAMES = { F: 30, D: 30, G: 15 } as const;

export function nhlSeasonGamesForYear(year?: number | string | null): number {
  const numeric = Number(year);
  if (numeric === 2013) return 48;
  if (numeric === 2020) return 70;
  if (numeric === 2021) return 56;
  return 82;
}

export function nhlSeasonMinGames(
  posGroup: unknown,
  options?: { year?: number | string | null; maxGames?: number | null },
): number {
  const key =
    posGroup === "F" || posGroup === "D" || posGroup === "G" ? posGroup : "F";
  const schedule = nhlSeasonGamesForYear(options?.year);
  const maxGames = options?.maxGames;
  const games =
    maxGames != null && Number.isFinite(maxGames) && maxGames > 0
      ? Math.min(schedule, maxGames)
      : schedule;
  return Math.max(1, Math.round((NHL_SEASON_MIN_GAMES[key] * games) / 82));
}

export function hasNhlGoalieExposure(row: {
  posGroup?: unknown;
  TOI?: unknown;
  SA?: unknown;
}): boolean {
  if (row.posGroup !== "G") return true;
  const toi =
    row.TOI === undefined || row.TOI === null || row.TOI === ""
      ? null
      : Number(row.TOI);
  const sa =
    row.SA === undefined || row.SA === null || row.SA === ""
      ? null
      : Number(row.SA);
  if (toi !== null && Number.isFinite(toi) && toi <= 0) return false;
  if (sa !== null && Number.isFinite(sa) && sa <= 0) return false;
  return true;
}

export function isNhlSeasonQualified(
  row: { GP?: unknown; posGroup?: unknown; TOI?: unknown; SA?: unknown },
  options?: { year?: number | string | null; maxGames?: number | null },
): boolean {
  const gp = Number(row.GP ?? 0);
  return (
    Number.isFinite(gp) &&
    gp >= nhlSeasonMinGames(row.posGroup, options) &&
    hasNhlGoalieExposure(row)
  );
}

export function isNhlSeasonProvisional(
  row: { GP?: unknown; posGroup?: unknown; TOI?: unknown; SA?: unknown },
  options?: { year?: number | string | null; maxGames?: number | null },
): boolean {
  const gp = Number(row.GP ?? 0);
  return (
    Number.isFinite(gp) &&
    gp > 0 &&
    hasNhlGoalieExposure(row) &&
    gp < nhlSeasonMinGames(row.posGroup, options)
  );
}

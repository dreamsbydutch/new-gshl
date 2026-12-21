import { z } from "zod";

export const NHL_PLAYER_REFRESH_SECONDS = 3600;
const stat = z.number().finite().nullish();
const text = z.object({ default: z.string() }).nullish();
const logo = z
  .string()
  .url()
  .refine((value) => new URL(value).hostname === "assets.nhle.com")
  .nullish();
export const nhlPlayerProfileSchema = z.object({
  featuredStats: z
    .object({
      season: z.number().int(),
      regularSeason: z
        .object({ subSeason: z.object({ gamesPlayed: stat }).nullish() })
        .nullish(),
    })
    .nullish(),
  firstName: text,
  lastName: text,
  birthDate: z.string().nullish(),
  birthCountry: z.string().nullish(),
  birthCity: text,
  birthStateProvince: text,
  shootsCatches: z.string().nullish(),
  heightInInches: stat,
  weightInPounds: stat,
  sweaterNumber: stat,
  position: z.string().nullish(),
  currentTeamAbbrev: z.string().nullish(),
  fullTeamName: text,
  teamLogo: logo,
  seasonTotals: z
    .array(
      z.object({
        season: z.number().int(),
        gameTypeId: z.number().int(),
        leagueAbbrev: z.string(),
        teamName: text,
        teamLogo: logo,
        sequence: stat,
        gamesPlayed: stat,
        goals: stat,
        assists: stat,
        points: stat,
        plusMinus: stat,
        pim: stat,
        powerPlayPoints: stat,
        shots: stat,
        hits: stat,
        blockedShots: stat,
        shootingPctg: stat,
        wins: stat,
        losses: stat,
        gamesStarted: stat,
        goalsAgainst: stat,
        goalsAgainstAvg: stat,
        shotsAgainst: stat,
        saves: stat,
        savePctg: stat,
        shutouts: stat,
      }),
    )
    .default([]),
});

export function projectNhlPlayerProfile(
  value: unknown,
  teams: readonly { fullName: string; triCode: string }[] = [],
) {
  const data = nhlPlayerProfileSchema.parse(value);
  return {
    ...data,
    seasonTotals: data.seasonTotals
      .filter((row) => row.leagueAbbrev === "NHL")
      .map((row) => {
        const team = teams.find((t) => t.fullName === row.teamName?.default);
        return {
          ...row,
          saves:
            row.saves ??
            (row.shotsAgainst != null && row.goalsAgainst != null
              ? row.shotsAgainst - row.goalsAgainst
              : null),
          teamLogo:
            team && /^[A-Z]{2,3}$/.test(team.triCode)
              ? `https://assets.nhle.com/logos/nhl/svg/${team.triCode}_light.svg`
              : (row.teamLogo ?? null),
        };
      })
      .sort((a, b) => b.season - a.season || a.gameTypeId - b.gameTypeId),
  };
}

/** Keep career-year gaps visible in both regular-season and playoff views. */
export function nhlHistoryRows(
  totals: z.infer<typeof nhlPlayerProfileSchema>["seasonTotals"],
  phase: number,
) {
  const seasons = totals
    .filter(
      (row) => row.leagueAbbrev === "NHL" && [2, 3].includes(row.gameTypeId),
    )
    .map((row) => Math.floor(row.season / 10000));
  if (!seasons.length) return [];
  const result: typeof totals = [];
  for (let year = Math.max(...seasons); year >= Math.min(...seasons); year--) {
    const season = year * 10000 + year + 1;
    const rows = totals.filter(
      (row) =>
        row.season === season &&
        row.gameTypeId === phase &&
        row.leagueAbbrev === "NHL",
    );
    if (rows.length > 1) {
      const newerTeam = result.at(-1)?.teamName?.default;
      const olderTeams = totals.filter(
        (row) =>
          row.season === season - 10001 &&
          row.gameTypeId === phase &&
          row.leagueAbbrev === "NHL",
      );
      const olderTeamNames = new Set(
        olderTeams.map((row) => row.teamName?.default),
      );
      const boundaryOrder = (row: (typeof rows)[number]) => {
        const team = row.teamName?.default;
        if (team && team === newerTeam) return -1;
        if (team && olderTeamNames.has(team)) return 1;
        return 0;
      };
      rows.sort(
        (a, b) =>
          boundaryOrder(a) - boundaryOrder(b) ||
          (b.sequence ?? 0) - (a.sequence ?? 0),
      );
    }
    result.push(
      ...(rows.length
        ? rows
        : [{ season, gameTypeId: phase, leagueAbbrev: "NHL" }]),
    );
  }
  return result;
}

export function overviewSeasonGP(
  seasonRows: readonly {
    season: number;
    gameTypeId: number;
    leagueAbbrev: string;
    gamesPlayed?: number | null;
  }[],
  season: number | undefined,
  ...fallbacks: (number | null | undefined)[]
): number | null {
  const stints = seasonRows.filter(
    (row) =>
      row.season === season &&
      row.gameTypeId === 2 &&
      row.leagueAbbrev === "NHL",
  );
  if (stints.length && stints.every((row) => row.gamesPlayed != null)) {
    return stints.reduce((total, row) => total + (row.gamesPlayed ?? 0), 0);
  }
  const known = fallbacks.filter((value): value is number => value != null);
  return known.length ? Math.max(...known) : null;
}

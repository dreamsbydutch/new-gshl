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

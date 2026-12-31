import { z } from "zod";
import type { PlayerHistorySplit } from "@gshl-lib/types/player-history";
import { sumHistoryStats } from "./player-gshl-history";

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
        timeOnIce: z.union([z.number(), z.string()]).nullish(),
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
  const result: { season: number; lines: typeof totals }[] = [];
  for (let year = Math.max(...seasons); year >= Math.min(...seasons); year--) {
    const season = year * 10000 + year + 1;
    const rows = totals.filter(
      (row) =>
        row.season === season &&
        row.gameTypeId === phase &&
        row.leagueAbbrev === "NHL",
    );
    if (rows.length > 1) {
      const newerTeam = result.at(-1)?.lines.at(-1)?.teamName?.default;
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
    result.push({ season, lines: rows });
  }
  return result;
}

function minutesPlayed(time?: number | string | null) {
  if (typeof time === "number") return time / 60;
  if (!time || !/^\d+:[0-5]\d$/.test(time)) return null;
  const [minutes, seconds] = time.split(":");
  return Number(minutes) + Number(seconds) / 60;
}

function nhlTotals(lines: { stats: PlayerHistorySplit["stats"] }[]) {
  if (lines.length === 1) return { ...lines[0]!.stats };
  const stats = sumHistoryStats(lines);
  // Older seasons can lack entire categories. Avoid reporting partial totals.
  for (const key of Object.keys(stats)) {
    if (
      key !== "SVP" &&
      key !== "GAA" &&
      lines.some((line) => line.stats[key] == null)
    )
      delete stats[key];
  }
  if (!stats.TOI || stats.GA == null) delete stats.GAA;
  if (!stats.SA || stats.SV == null) delete stats.SVP;
  return stats;
}

export function nhlSeasonHistory(
  totals: z.infer<typeof nhlPlayerProfileSchema>["seasonTotals"],
  phase: 2 | 3,
  ratings: ReadonlyMap<number | undefined, number | string | null>,
) {
  const grouped = nhlHistoryRows(totals, phase);
  const teamsById = new Map<string, { name: string; logoUrl: string | null }>();
  const career: { stats: PlayerHistorySplit["stats"] }[] = [];
  const rows = grouped.map(({ season: year, lines }) => {
    const season = {
      id: String(year),
      name: `${String(year).slice(0, 4)}–${String(year).slice(6)}`,
    };
    const splits = lines.map((line, index) => {
      const id = `${year}:${index}`;
      if (line.teamName || line.teamLogo)
        teamsById.set(id, {
          name: line.teamName?.default ?? "NHL team",
          logoUrl: line.teamLogo ?? null,
        });
      const stats = {
        GP: line.gamesPlayed ?? null,
        G: line.goals ?? null,
        A: line.assists ?? null,
        P: line.points ?? null,
        PPP: line.powerPlayPoints ?? null,
        SOG: line.shots ?? null,
        HIT: line.hits ?? null,
        BLK: line.blockedShots ?? null,
        PM: line.plusMinus ?? null,
        PIM: line.pim ?? null,
        W: line.wins ?? null,
        GA: line.goalsAgainst ?? null,
        GAA: line.goalsAgainstAvg ?? null,
        SV: line.saves ?? null,
        SA: line.shotsAgainst ?? null,
        SVP: line.savePctg ?? null,
        SO: line.shutouts ?? null,
        TOI: minutesPlayed(line.timeOnIce),
      };
      return { id, teamId: id, stats };
    });
    career.push(...splits);
    const stats = nhlTotals(splits);
    if (phase === 2 && stats.GP != null)
      stats.Rating = ratings.get(year % 10000) ?? null;
    const teams =
      splits.length === 1 && !teamsById.has(splits[0]!.id) ? [] : splits;
    return { season, stats, teams };
  });
  return {
    rows,
    teamsById,
    totals: career.length ? nhlTotals(career) : undefined,
  };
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

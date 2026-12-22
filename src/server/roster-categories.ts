import { z } from "zod";
import { readReport } from "./nhl-leaders-data";
import {
  categoryDates,
  categoryReport,
  type categoryPeriods,
} from "../lib/utils/features/roster-categories";

const n = z.number();
const summary = z.object({
  playerId: n,
  positionCode: z.string(),
  gamesPlayed: n,
  skaterFullName: z.string(),
  teamAbbrevs: z.string().optional().default(""),
  goals: n,
  assists: n,
  points: n,
  ppPoints: n,
  shots: n,
});
const physical = z.object({
  playerId: n,
  hits: n.nullable(),
  blockedShots: n.nullable(),
});
const goalie = z.object({
  playerId: n,
  gamesPlayed: n,
  goalieFullName: z.string(),
  teamAbbrevs: z.string().optional().default(""),
  wins: n,
  goalsAgainst: n,
  goalsAgainstAverage: n.nullable(),
  saves: n,
  shotsAgainst: n,
  savePct: n.nullable(),
  timeOnIce: n,
});

async function read(url: string): Promise<unknown> {
  const response = await fetch(url, {
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("NHL stats unavailable");
  return response.json();
}

export async function loadRosterCategories(
  season: number,
  end: string,
  period: keyof typeof categoryPeriods,
  fetchReport = read,
) {
  const dates = categoryDates(end, period);
  const [skaters, extras, goalies] = await Promise.all([
    readReport("skater/summary", season, summary, fetchReport, dates),
    readReport("skater/realtime", season, physical, fetchReport, dates),
    readReport("goalie/summary", season, goalie, fetchReport, dates),
  ]);
  const byId = new Map(extras.map((row) => [row.playerId, row]));
  return categoryReport.parse([
    ...skaters
      .filter((row) => row.gamesPlayed > 0)
      .map((row) => {
        const extra = byId.get(row.playerId);
        return {
          id: row.playerId,
          name: row.skaterFullName,
          defense: row.positionCode === "D" ? true : undefined,
          teams: row.teamAbbrevs,
          values: [
            row.goals,
            row.assists,
            row.points,
            row.ppPoints,
            row.shots,
            extra?.hits ?? null,
            extra?.blockedShots ?? null,
          ],
        };
      }),
    ...goalies
      .filter((row) => row.gamesPlayed > 0)
      .map((row) => ({
        id: row.playerId,
        name: row.goalieFullName,
        teams: row.teamAbbrevs,
        goalie: true,
        values: [
          row.wins,
          row.goalsAgainst,
          row.goalsAgainstAverage,
          row.saves,
          row.shotsAgainst,
          row.savePct,
          row.timeOnIce,
        ],
      })),
  ]);
}

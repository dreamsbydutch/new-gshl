import { z } from "zod";
import { readReport } from "./nhl-leaders-data";
import {
  periodRating,
  rankMetric,
  type periodRanksSchema,
} from "../lib/utils/features/nhl-period-ranks";

const n = z.number();
const base = z.object({ playerId: n, gamesPlayed: n });
const skater = base.extend({
  positionCode: z.string(),
  goals: n,
  assists: n,
  points: n,
  plusMinus: n,
  penaltyMinutes: n,
  ppPoints: n,
  shots: n,
});
const physical = z.object({
  playerId: n,
  hits: n.nullable(),
  blockedShots: n.nullable(),
});
const goalie = base.extend({
  wins: n,
  goalsAgainst: n,
  goalsAgainstAverage: n.nullable(),
  saves: n,
  shotsAgainst: n,
  savePct: n.nullable(),
  shutouts: n,
});

async function read(url: string): Promise<unknown> {
  const r = await fetch(url, {
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error("NHL period stats unavailable");
  return r.json();
}

export async function loadPeriodRanks(
  playerId: number,
  season: number,
  end: string,
  days: number | "season",
  group: "F" | "D" | "G",
) {
  const first = new Date(end + "T00:00:00Z");
  if (typeof days === "number") first.setUTCDate(first.getUTCDate() - days + 1);
  const dates =
    days === "season"
      ? undefined
      : { start: first.toISOString().slice(0, 10), end };
  let peers: { id: number; stats: Record<string, number | null> }[];
  if (group === "G") {
    const rows = await readReport(
      "goalie/summary",
      season,
      goalie,
      read,
      dates,
    );
    peers = rows
      .filter((r) => r.gamesPlayed > 0)
      .map((r) => ({
        id: r.playerId,
        stats: {
          GP: r.gamesPlayed,
          W: r.wins,
          GA: r.goalsAgainst,
          GAA: r.goalsAgainstAverage,
          SV: r.saves,
          SA: r.shotsAgainst,
          SVP: r.savePct,
          SO: r.shutouts,
        },
      }));
  } else {
    const rows = await readReport(
      "skater/summary",
      season,
      skater,
      read,
      dates,
    );
    const extras = await readReport(
      "skater/realtime",
      season,
      physical,
      read,
      dates,
    );
    const byId = new Map(extras.map((r) => [r.playerId, r]));
    peers = rows
      .filter(
        (r) =>
          r.gamesPlayed > 0 && (r.positionCode === "D" ? "D" : "F") === group,
      )
      .map((r) => ({
        id: r.playerId,
        stats: {
          GP: r.gamesPlayed,
          G: r.goals,
          A: r.assists,
          P: r.points,
          PM: r.plusMinus,
          PIM: r.penaltyMinutes,
          PPP: r.ppPoints,
          SOG: r.shots,
          HIT: byId.get(r.playerId)?.hits ?? null,
          BLK: byId.get(r.playerId)?.blockedShots ?? null,
        },
      }));
  }
  const player = peers.find((p) => p.id === playerId);
  const metrics: z.infer<typeof periodRanksSchema>["metrics"] = {};
  for (const [field, value] of Object.entries(player?.stats ?? {})) {
    const metric = rankMetric(
      value,
      peers.map((p) => p.stats[field] ?? null),
      field === "GA" || field === "GAA",
    );
    if (metric) metrics[field] = metric;
  }
  const rating =
    days === "season" ? null : periodRating(peers, playerId, group);
  if (rating) metrics.Rating = rating;
  return { played: Boolean(player), metrics };
}

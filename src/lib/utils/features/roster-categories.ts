import { z } from "zod";
import type { PlayerPositionGroup, WaiverStat } from "@gshl-types";
import { addDaysToIsoDate } from "../core/date";
import { mostGamesByPosition, sampleStatus } from "../domain/sample-status";
import { periodRatings, rankRatings } from "./nhl-period-ranks";

export const categoryPeriods = {
  season: "Season",
  month: "Last month",
  fortnight: "Last 2 weeks",
  week: "Last week",
} as const;
export const categories = ["G", "A", "P", "PPP", "SOG", "HIT", "BLK"] as const;
export const goalieCategories = [
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SV%",
  "TOI",
] as const;
const count = z.number().nullable();
export const categoryReport = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
    teams: z.string(),
    goalie: z.boolean().default(false),
    defense: z.literal(true).optional(),
    values: z.tuple([count, count, count, count, count, count, count]),
  }),
);

export function categoryDates(
  end: string,
  period: keyof typeof categoryPeriods,
) {
  if (period === "season") return undefined;
  const days = { month: 28, fortnight: 14, week: 7 }[period];
  const start = addDaysToIsoDate(end, -(days - 1));
  return start ? { start, end } : undefined;
}

export function formatCategoryStat(
  label: WaiverStat,
  value: number | null | undefined,
): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (label === "GAA") return value.toFixed(2);
  if (label === "SV%") return value.toFixed(3).replace(/^0/, "");
  if (label === "TOI") return String(Math.round(value / 60));
  return String(value);
}

function nameKey(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

// Rank the full NHL report once per position group, before roster/waiver filtering.
function rankCategories(rows: z.infer<typeof categoryReport>) {
  const ranked = rows.map((row) => ({
    ...row,
    values: [...row.values] as typeof row.values,
  }));
  const group = (row: (typeof rows)[number]) =>
    row.goalie ? "G" : row.defense ? "D" : "F";
  for (const position of ["F", "D", "G"]) {
    const peers = ranked.filter((row) => group(row) === position);
    const labels = position === "G" ? goalieCategories : categories;
    labels.forEach((label, i) => {
      const direction = label === "GA" || label === "GAA" ? 1 : -1;
      const sorted = peers
        .filter((row) => {
          const val = row.values[i];
          return val != null && Number.isFinite(val);
        })
        .sort((a, b) => direction * (a.values[i]! - b.values[i]!));
      let previous: number | undefined;
      let rank = 0;
      sorted.forEach((row, index) => {
        const value = row.values[i]!;
        if (value !== previous) rank = index + 1;
        previous = value;
        row.values[i] = rank;
      });
    });
  }
  return ranked;
}

export function indexCategories(
  report: z.infer<typeof categoryReport>,
  ranks = false,
) {
  const find = indexRows(ranks ? rankCategories(report) : report);
  return (...args: Parameters<typeof find>) => find(...args)?.values;
}

function indexRows(rows: z.infer<typeof categoryReport>) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  // Waiver cards only carry a name and team. Never guess between namesakes.
  const byName = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = nameKey(row.name);
    const matches = byName.get(key) ?? [];
    matches.push(row);
    byName.set(key, matches);
  }
  return (
    id: string | null | undefined,
    name: string,
    team?: string | null,
    goalie = false,
  ) => {
    if (id && /^\d{7}$/.test(id)) {
      const row = byId.get(Number(id));
      return row?.goalie === goalie ? row : undefined;
    }
    const matches = byName
      .get(nameKey(name))
      ?.filter((row) => row.goalie === goalie);
    if (matches?.length === 1) return matches[0];
    const sameTeam = matches?.filter(
      (row) => team && row.teams.split(/,\s*/).includes(team),
    );
    return sameTeam?.length === 1 ? sameTeam[0] : undefined;
  };
}

// Season ratings use the published NHL lines. Rolling windows use the same
// position pools and scoring fields as the player's NHL profile.
export function indexRosterRatings(
  period: keyof typeof categoryPeriods,
  season: readonly {
    playerId: string;
    posGroup: string;
    GP: string | number | null;
    seasonRating?: string | number | null;
  }[],
  report: z.infer<typeof categoryReport>,
) {
  const ratings = new Map<
    string | number,
    { value: number; rank: number | null; group: PlayerPositionGroup }
  >();
  const find = period === "season" ? null : indexRows(report);
  const mostGames = mostGamesByPosition(season);
  for (const group of ["F", "D", "G"] as const) {
    if (period === "season") {
      const scores = new Map<string, number>();
      for (const row of season) {
        if (
          row.posGroup !== group ||
          !(Number(row.GP) > 0) ||
          !String(row.seasonRating ?? "").trim()
        )
          continue;
        const score = Number(row.seasonRating);
        if (!Number.isFinite(score)) continue;
        if (sampleStatus(row.GP, mostGames.get(group) ?? 0) === "qualified")
          scores.set(row.playerId, score);
        else ratings.set(row.playerId, { value: score, rank: null, group });
      }
      for (const [id, metric] of rankRatings(scores))
        ratings.set(id, { ...metric, group });
    } else {
      const peers = report
        .filter((row) => (row.goalie ? "G" : row.defense ? "D" : "F") === group)
        .map((row) => {
          const stats: Record<string, number | null> = {};
          const labels = row.goalie ? goalieCategories : categories;
          labels.forEach((label, i) => {
            stats[label === "SV%" ? "SVP" : label] = row.values[i] ?? null;
          });
          return { id: row.id, stats };
        });
      for (const [id, metric] of periodRatings(peers, group))
        ratings.set(id, { ...metric, group });
    }
  }
  return (
    playerId: string,
    ...args: Parameters<ReturnType<typeof indexRows>>
  ) => {
    const key = find ? find(...args)?.id : playerId;
    return key == null ? undefined : ratings.get(key);
  };
}

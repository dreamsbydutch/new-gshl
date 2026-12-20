import { z } from "zod";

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
  const start = new Date(end + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { start: start.toISOString().slice(0, 10), end };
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
        .filter((row) => row.values[i] != null)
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
  const rows = ranks ? rankCategories(report) : report;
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
      return row?.goalie === goalie ? row.values : undefined;
    }
    const matches = byName
      .get(nameKey(name))
      ?.filter((row) => row.goalie === goalie);
    if (matches?.length === 1) return matches[0]?.values;
    const sameTeam = matches?.filter(
      (row) => team && row.teams.split(/,\s*/).includes(team),
    );
    return sameTeam?.length === 1 ? sameTeam[0]?.values : undefined;
  };
}

import { z } from "zod";

export const categoryPeriods = {
  season: "Season",
  month: "Last month",
  fortnight: "Last 2 weeks",
  week: "Last week",
} as const;
export const categories = ["G", "A", "P", "PPP", "SOG", "HIT", "BLK"] as const;
export const goalieCategories = ["W", "GAA", "SV%"] as const;
const count = z.number().nullable();
export const categoryReport = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
    teams: z.string(),
    values: z.union([
      z.tuple([count, count, count, count, count, count, count]),
      z.tuple([count, count, count]),
    ]),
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

export function indexCategories(rows: z.infer<typeof categoryReport>) {
  const byId = new Map(rows.map((row) => [row.id, row.values]));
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
    const size = goalie ? goalieCategories.length : categories.length;
    if (id && /^\d{7}$/.test(id)) {
      const values = byId.get(Number(id));
      return values?.length === size ? values : undefined;
    }
    const matches = byName
      .get(nameKey(name))
      ?.filter((row) => row.values.length === size);
    if (matches?.length === 1) return matches[0]?.values;
    const sameTeam = matches?.filter(
      (row) => team && row.teams.split(/,\s*/).includes(team),
    );
    return sameTeam?.length === 1 ? sameTeam[0]?.values : undefined;
  };
}

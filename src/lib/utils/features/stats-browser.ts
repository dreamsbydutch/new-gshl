import type { StatsFilters } from "../../types/stats-browser";

export const SKATER_STATS = [
  "GP",
  "G",
  "A",
  "P",
  "PM",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "Rating",
] as const;
export const GOALIE_STATS = [
  "GP",
  "W",
  "GAA",
  "SVP",
  "SV",
  "SO",
  "Rating",
] as const;
export const STATS_PAGE_SIZE = 50;

export function statsColumns(position: StatsFilters["position"]) {
  return position === "goalie" ? GOALIE_STATS : SKATER_STATS;
}

/** A stat line before its player and teams are looked up. */
export interface StatsLine {
  id: string;
  positions: string[];
  stats: Record<string, number | null>;
}

/** Apply every filter and sort before paging, including players outside the
 * top 100. Equal values are ordered by name, so the result also holds the rest
 * of each tie that reaches the page. Name them, then call finishStatsPage. */
export function statsPageLines<T extends StatsLine>(
  lines: readonly T[],
  filters: Pick<StatsFilters, "position" | "stat" | "direction" | "page">,
) {
  const value = (line: T) => line.stats[filters.stat] ?? null;
  const sorted = lines
    .filter(({ positions, stats }) => {
      const goalie = positions.includes("G");
      return (
        (stats.GP ?? 0) > 0 &&
        (filters.position === "goalie"
          ? goalie
          : filters.position === "skater"
            ? !goalie
            : positions.includes(filters.position))
      );
    })
    .sort((a, b) => {
      const left = value(a),
        right = value(b);
      if (left === null || right === null)
        return Number(left === null) - Number(right === null);
      return filters.direction === "asc" ? left - right : right - left;
    });
  const pages = Math.max(1, Math.ceil(sorted.length / STATS_PAGE_SIZE));
  const page = Math.min(Math.max(0, filters.page), pages - 1);
  let from = page * STATS_PAGE_SIZE;
  let to = Math.min(from + STATS_PAGE_SIZE, sorted.length);
  const skip = from;
  while (from > 0 && value(sorted[from - 1]!) === value(sorted[from]!)) from--;
  while (
    to > 0 &&
    to < sorted.length &&
    value(sorted[to]!) === value(sorted[to - 1]!)
  )
    to++;
  return {
    lines: sorted.slice(from, to),
    skip: skip - from,
    total: sorted.length,
    page,
    pages,
  };
}

/** Order ties by name and keep the page's own rows. */
export function finishStatsPage<T extends StatsLine & { name: string }>(
  lines: readonly T[],
  stat: string,
  skip: number,
): T[] {
  const ties = new Map<number | null, T[]>();
  for (const line of lines) {
    const value = line.stats[stat] ?? null;
    const tie = ties.get(value);
    if (tie) tie.push(line);
    else ties.set(value, [line]);
  }
  return [...ties.values()]
    .flatMap((tie) =>
      tie.sort(
        (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
      ),
    )
    .slice(skip, skip + STATS_PAGE_SIZE);
}

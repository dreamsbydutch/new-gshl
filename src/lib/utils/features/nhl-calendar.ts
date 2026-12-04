import type { NHLSchedule } from "@gshl-lib/types/nhl";

type Day = NHLSchedule["gameWeek"][number];

/** Keep every selected date, padding calendar weeks so Monday is always first. */
export function buildNHLCalendarWeeks(days: readonly Day[]): Day[][] {
  if (!days.length) return [];
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const first = new Date(sorted[0]!.date + "T12:00:00Z");
  first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  const last = sorted[sorted.length - 1]!.date;
  const byDate = new Map(days.map((day) => [day.date, day]));
  const weeks: Day[][] = [];
  for (
    let time = first.getTime();
    new Date(time).toISOString().slice(0, 10) <= last;
    time += 7 * 86400000
  ) {
    weeks.push(
      Array.from({ length: 7 }, (_, index) => {
        const date = new Date(time + index * 86400000)
          .toISOString()
          .slice(0, 10);
        return byDate.get(date) ?? { date, games: [] };
      }),
    );
  }
  return weeks;
}

export function countNHLTeamGames(team: string, days: readonly Day[]): number {
  return days.reduce(
    (count, day) =>
      count +
      day.games.filter(
        (game) =>
          game.awayTeam.abbrev === team || game.homeTeam.abbrev === team,
      ).length,
    0,
  );
}

export function sortNHLScheduleTeams(
  teams: readonly string[],
  days: readonly Day[],
  sort: { date: string } | { games: "asc" | "desc" } | null,
): string[] {
  return [...teams].sort((a, b) => {
    if (sort && "date" in sort) {
      const day = days.filter((day) => day.date === sort.date);
      return (
        Number(countNHLTeamGames(b, day) > 0) -
          Number(countNHLTeamGames(a, day) > 0) || a.localeCompare(b)
      );
    }
    if (sort && "games" in sort) {
      const difference =
        countNHLTeamGames(a, days) - countNHLTeamGames(b, days);
      return (
        (sort.games === "asc" ? difference : -difference) || a.localeCompare(b)
      );
    }
    return a.localeCompare(b);
  });
}

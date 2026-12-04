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

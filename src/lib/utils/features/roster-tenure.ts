/** Inclusive [first, last] day keys, in date order. */
export type DayRuns = string[][];

const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
export const nextDay = (date: string) => shift(date, 1);
export const previousDay = (date: string) => shift(date, -1);
export const addDays = shift;

/** Append a day no earlier than the last recorded one. */
export function addRunDay(runs: DayRuns, date: string): DayRuns {
  const last = runs.at(-1);
  if (!last || date > nextDay(last[1]!)) return [...runs, [date, date]];
  return date > last[1]! ? [...runs.slice(0, -1), [last[0]!, date]] : runs;
}

export function clipRuns(runs: DayRuns, through: string): DayRuns {
  return runs
    .filter(([from]) => from! <= through)
    .map(([from, to]) => [from!, to! < through ? to! : through]);
}

export function runDays(runs: DayRuns): string[] {
  return runs.flatMap(([from, to]) => {
    const days: string[] = [];
    for (let day = from!; day <= to!; day = nextDay(day)) days.push(day);
    return days;
  });
}

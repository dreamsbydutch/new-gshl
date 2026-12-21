const torontoClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

/** The league day starts at 03:00 Toronto time. Shift the calendar date so
 * skipped or repeated hours during daylight saving changes don't move it. */
export function leagueDay(now: Date | number = Date.now()): string {
  const parts = torontoClock.formatToParts(now);
  const read = (key: string) =>
    Number(parts.find((part) => part.type === key)?.value);
  const date = Date.UTC(
    read("year"),
    read("month") - 1,
    read("day") - (read("hour") < 3 ? 1 : 0),
  );
  return new Date(date).toISOString().slice(0, 10);
}

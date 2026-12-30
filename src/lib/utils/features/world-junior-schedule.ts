// IIHF 2027 game numbers, UTC. The 2026 archive ends at source row 1468.
// https://www.iihf.com/tournaments/2027/iihf-world-junior-championship-2027/games
export const juniorStarts = [
  "12-26T18:00",
  "12-26T20:30",
  "12-26T23:00",
  "12-27T01:30",
  "12-27T18:00",
  "12-27T20:30",
  "12-27T23:00",
  "12-28T01:30",
  "12-28T20:30",
  "12-28T23:00",
  "12-29T18:00",
  "12-29T20:30",
  "12-29T23:00",
  "12-30T01:30",
  "12-30T19:00",
  "12-30T22:30",
  "12-31T18:00",
  "12-31T20:30",
  "12-31T23:00",
  "01-01T01:30",
  "01-02T16:00",
  "01-02T18:00",
  "01-02T20:30",
  "01-02T23:00",
  "01-03T01:30",
  "01-04T21:30",
  "01-05T01:30",
  "01-05T21:30",
  "01-06T01:30",
].map((time, i) => ({
  row: 1469 + i,
  start: Date.parse(
    (time.startsWith("12") ? "2026-" : "2027-") + time + ":00Z",
  ),
}));

export const intervalMs = 5 * 60_000;
// A missing or postponed event must never keep the scheduler alive overnight.
export function nextJuniorCheck(
  now: number,
  finished: readonly number[],
  afterCheck = false,
) {
  let next = Infinity;
  for (const { row, start } of juniorStarts) {
    if (finished.includes(row)) continue;
    if (start > now) next = Math.min(next, start);
    else {
      const check = afterCheck ? now + intervalMs : now;
      if (check < start + 4 * 3600_000) next = Math.min(next, check);
    }
  }
  return Number.isFinite(next) ? next : null;
}

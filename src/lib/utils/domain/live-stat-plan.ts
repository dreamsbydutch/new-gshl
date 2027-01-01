const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type LiveStatGame = {
  date: string;
  state: string;
  scheduleState: string;
  startsAt: number;
};

const LIVE = ["LIVE", "CRIT"];
const FINISHED = ["FINAL", "OFF"];

/** Reads the regular-season games for a date from the NHL schedule feed. */
export function parseLiveStatGames(
  payload: unknown,
  date: string,
): LiveStatGame[] {
  const weeks = (payload as { gameWeek?: unknown } | null)?.gameWeek;
  const day = (Array.isArray(weeks) ? weeks : []).find(
    (row: { date?: unknown }) => row?.date === date,
  ) as { games?: unknown } | undefined;
  if (!Array.isArray(day?.games))
    throw new Error(`The NHL schedule does not cover ${date}.`);
  return (day.games as Record<string, unknown>[])
    .filter((game) => game.gameType === 2)
    .map((game) => {
      const startsAt = Date.parse(String(game.startTimeUTC));
      if (
        typeof game.gameState !== "string" ||
        typeof game.gameScheduleState !== "string" ||
        !Number.isFinite(startsAt)
      )
        throw new Error(`The NHL schedule for ${date} has an unknown game.`);
      return {
        date,
        state: game.gameState,
        scheduleState: game.gameScheduleState,
        startsAt,
      };
    });
}

/**
 * Picks the dates worth checking and when to look again. Dates with no live or
 * newly finished game need no work, so the next look waits for the next start.
 */
export function planLiveStats(input: {
  now: number;
  games: readonly LiveStatGame[];
  /** Last date whose final stats were confirmed. */
  matchedThrough?: string;
  liveMinutes: number;
}) {
  const { now, matchedThrough = "" } = input;
  const games = input.games.filter(
    (game) => !["PPD", "CNCL"].includes(game.scheduleState),
  );
  const dates = [...new Set(games.map((game) => game.date))].sort();
  const onDate = (date: string) => games.filter((game) => game.date === date);
  const live = dates.filter((date) =>
    onDate(date).some((game) => LIVE.includes(game.state)),
  );
  const finished = dates.filter(
    (date) =>
      date > matchedThrough &&
      onDate(date).every((game) => FINISHED.includes(game.state)),
  );
  const waiting = games
    .filter((game) => ![...LIVE, ...FINISHED].includes(game.state))
    .map((game) => game.startsAt);
  // A delayed game stays unstarted past its listed time, so never look sooner
  // than the live interval.
  const nextStart = Math.max(
    Math.min(...waiting) + 5 * MINUTE,
    now + input.liveMinutes * MINUTE,
  );
  const nextAt = live.length
    ? now + input.liveMinutes * MINUTE
    : Math.min(nextStart, now + (finished.length ? HOUR : 6 * HOUR));
  return { live, finished, nextAt };
}

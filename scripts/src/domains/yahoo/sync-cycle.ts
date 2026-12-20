export type YahooSyncCheckpoint = {
  lastNhlSyncAt?: number;
  lastYahooSyncAt?: number;
  lockedRosterDates?: string[];
  reconciledThrough?: string;
  morningRecheckOn?: string;
  nightlyCompletedThrough?: string;
  nightlyGameDayThrough?: string;
  nightlyRetry?: { date: string; failures: number; retryAt: number };
};

export function nextNightlyRetry(
  checkpoint: YahooSyncCheckpoint,
  date: string,
  now: number,
) {
  const previous = checkpoint.nightlyRetry;
  const failures = previous?.date === date ? previous.failures + 1 : 1;
  return {
    date,
    failures,
    retryAt: now + ([5, 15, 30][failures - 1] ?? 60) * 60_000,
  };
}

export function shiftYahooDate(date: string, offset: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

/** Date boundaries and morning final-stat catch-up always use Toronto time. */
export function planYahooSyncCycle(input: {
  now: Date;
  startDate: string;
  endDate: string;
  nhlEndDate?: string;
  checkpoint: YahooSyncCheckpoint;
  games?: { gameState: string; gameScheduleState: string }[];
  previousGames?: { gameState: string; gameScheduleState: string }[];
  nightlyGames?: { gameState: string; gameScheduleState: string }[];
}) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(input.now);
  const part = (name: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === name)!.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const hour = Number(part("hour"));
  const active = input.startDate <= today && today <= input.endDate;
  const daytime = hour >= 8 && hour <= 22;
  const overnight = hour >= 23 || hour < 4;
  const yesterday = shiftYahooDate(today, -1);
  const isLive = (games: typeof input.games) =>
    !!games?.some(
      (g) =>
        !["PPD", "CNCL"].includes(g.gameScheduleState) &&
        ["LIVE", "CRIT"].includes(g.gameState),
    );
  const liveDates = [
    ...(isLive(input.previousGames) ? [yesterday] : []),
    ...(isLive(input.games) ? [today] : []),
  ].filter((date) => input.startDate <= date && date <= input.endDate);
  const liveGames = liveDates.length > 0;
  // A late game keeps the worker running beyond the old 03:00 cutoff.
  const nhlEndDate = input.nhlEndDate ?? input.endDate;
  const nightlyTarget = yesterday < nhlEndDate ? yesterday : nhlEndDate;
  const nightlyGames =
    nightlyTarget === yesterday ? input.previousGames : input.nightlyGames;
  const finalNightCatchup =
    today > nhlEndDate && today <= shiftYahooDate(nhlEndDate, 2);
  const nightlyDate =
    (hour < 8 || finalNightCatchup) &&
    input.startDate <= nightlyTarget &&
    (!input.checkpoint.nightlyCompletedThrough ||
      input.checkpoint.nightlyCompletedThrough < nightlyTarget) &&
    (input.checkpoint.nightlyRetry?.date !== nightlyTarget ||
      input.now.getTime() >= input.checkpoint.nightlyRetry.retryAt) &&
    nightlyGames !== undefined &&
    nightlyGames.every(
      (g) =>
        ["PPD", "CNCL"].includes(g.gameScheduleState) ||
        ["FINAL", "OFF"].includes(g.gameState),
    )
      ? nightlyTarget
      : null;
  const weeklyWindow = hour >= 3 && hour <= 22;
  const windowOpen =
    daytime || overnight || liveGames || !!nightlyDate || weeklyWindow;
  // Midnight does not end the previous evening's NHL slate.
  const nhlDate = hour < 4 ? shiftYahooDate(today, -1) : today;
  const nhlActive = input.startDate <= nhlDate && nhlDate <= input.endDate;
  const hourDue = (last?: number) =>
    !last ||
    Math.floor(input.now.getTime() / 3600000) > Math.floor(last / 3600000);
  const nhlDue = (last?: number) =>
    !last ||
    Math.floor(input.now.getTime() / (liveGames ? 300000 : 3600000)) >
      Math.floor(last / (liveGames ? 300000 : 3600000));
  const rosterLocked =
    input.checkpoint.lockedRosterDates?.includes(today) ?? false;
  const games = input.games?.filter(
    (g) => !["PPD", "CNCL"].includes(g.gameScheduleState),
  );
  const allGamesStarted =
    !!games?.length &&
    games.every((g) => ["LIVE", "CRIT", "FINAL", "OFF"].includes(g.gameState));
  const scrapeYahoo =
    active &&
    daytime &&
    !rosterLocked &&
    hourDue(input.checkpoint.lastYahooSyncAt);
  const refreshNhl =
    (liveGames || (nhlActive && (daytime || overnight))) &&
    nhlDue(input.checkpoint.lastNhlSyncAt);
  const closedThrough = [
    input.endDate,
    shiftYahooDate(today, hour >= 8 ? -1 : -2),
  ].sort()[0]!;
  const firstMissing = input.checkpoint.reconciledThrough
    ? shiftYahooDate(input.checkpoint.reconciledThrough, 1)
    : [input.startDate, shiftYahooDate(closedThrough, -1)].sort().at(-1)!;
  const dates = new Set<string>();
  for (
    let date = firstMissing;
    date <= closedThrough && dates.size < 2;
    date = shiftYahooDate(date, 1)
  )
    if (date >= input.startDate) dates.add(date);
  const recent = [shiftYahooDate(today, -2), shiftYahooDate(today, -1)].filter(
    (date) => date >= input.startDate && date <= input.endDate,
  );
  if (
    daytime &&
    input.checkpoint.morningRecheckOn !== today &&
    today <= shiftYahooDate(input.endDate, 2)
  ) {
    for (const date of recent) if (dates.size < 2) dates.add(date);
  }
  return {
    today,
    nhlDate,
    overnight,
    liveGames,
    refreshIntervalMinutes: liveGames ? 5 : 60,
    refreshDates: liveGames ? liveDates : [nhlDate],
    nightlyDate,
    active,
    windowOpen,
    scrapeYahoo,
    allGamesStarted,
    refreshNhl,
    historyDates: daytime && !liveGames ? [...dates].sort() : [],
    recent,
    morning: daytime && hour >= 12,
    weeklyWindow,
  };
}

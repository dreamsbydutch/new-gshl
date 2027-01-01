import {
  nextNightlyRetry,
  type planYahooSyncCycle,
  type YahooSyncCheckpoint,
} from "./sync-cycle";

export type StatCycleStage =
  | "weekly rollover"
  | "current rosters"
  | "NHL stats"
  | "season totals"
  | "NHL season stats"
  | "past lineups"
  | "open weeks";

/** What a stage does is up to the runner; when it runs is decided here. */
export type StatCycleRunner = {
  /** Runs one stage. A thrown error marks it failed. */
  run: (stage: StatCycleStage, date: string) => Promise<unknown>;
  gamesFinished: (date: string) => Promise<boolean>;
  /** Keeps progress after each finished stage. Omit it for a dry run. */
  save?: (checkpoint: YahooSyncCheckpoint) => Promise<void> | void;
  log?: (message: string) => void;
  /** True when a new stage should wait for the next cycle. */
  outOfTime?: () => boolean;
};

const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/** Runs every due stage in order, keeping progress as each one finishes. */
export async function runStatCycle(
  input: {
    now: number;
    startDate: string;
    endDate: string;
    plan: ReturnType<typeof planYahooSyncCycle>;
    checkpoint: YahooSyncCheckpoint;
    weeklyRollover?: boolean;
  },
  runner: StatCycleRunner,
): Promise<{ failures: string[]; complete: boolean }> {
  const { now, startDate, endDate, plan } = input;
  const checkpoint = { ...input.checkpoint };
  const failures: string[] = [];
  const save = async (changes: Partial<YahooSyncCheckpoint>) => {
    if (!runner.save) return;
    Object.assign(checkpoint, changes);
    await runner.save({ ...checkpoint });
  };
  const locked = (date: string) => [
    ...new Set([...(checkpoint.lockedRosterDates ?? []), date]),
  ];
  const late = () => runner.outOfTime?.() ?? false;
  const handOff = () => ({ failures, complete: false });

  // Weekly work checks its own sources, so daily work must not starve it.
  if (plan.weeklyWindow && !plan.liveGames && input.weeklyRollover !== false) {
    try {
      await runner.run("weekly rollover", plan.today);
    } catch (error) {
      failures.push(message(error, "Weekly rollover failed."));
    }
  }
  if (plan.scrapeYahoo) {
    if (late()) return handOff();
    try {
      await runner.run("current rosters", plan.today);
      await save({
        lastYahooSyncAt: now,
        ...(plan.allGamesStarted
          ? { lockedRosterDates: locked(plan.today) }
          : {}),
      });
    } catch (error) {
      failures.push(message(error, "Current roster stage failed."));
    }
  }
  // A Yahoo failure does not block NHL updates from stored lineups.
  const refreshed = new Set<string>();
  if (plan.refreshNhl) {
    if (late()) return handOff();
    try {
      for (const date of plan.refreshDates) {
        await runner.run("NHL stats", date);
        refreshed.add(date);
      }
      await save({ lastNhlSyncAt: now });
    } catch (error) {
      failures.push(message(error, "NHL refresh failed."));
    }
  }
  if (plan.nightlyDate) {
    if (late()) return handOff();
    const date = plan.nightlyDate;
    try {
      // Recheck now; a stale plan never authorizes finalization.
      if (!(await runner.gamesFinished(date)))
        throw new Error(
          "Nightly refresh deferred: the scoring slate is not final.",
        );
      const gameDay = date < endDate ? date : endDate;
      if (
        !checkpoint.nightlyGameDayThrough ||
        checkpoint.nightlyGameDayThrough < gameDay
      ) {
        if (!refreshed.has(gameDay)) await runner.run("NHL stats", gameDay);
        await runner.run("season totals", gameDay);
        await save({ nightlyGameDayThrough: gameDay });
      }
      if (late()) return handOff();
      try {
        await runner.run("NHL season stats", date);
      } catch (error) {
        const retry = nextNightlyRetry(checkpoint, date, Date.now());
        await save({ nightlyRetry: retry });
        if (runner.save)
          runner.log?.(
            `${retry.failures === 3 ? "ALERT: " : ""}Nightly season report failures: ${retry.failures}. Retry after ${new Date(retry.retryAt).toISOString()}`,
          );
        throw error;
      }
      await save({ nightlyRetry: undefined, nightlyCompletedThrough: date });
    } catch (error) {
      failures.push(message(error, "Nightly refresh failed."));
    }
  }
  const completed = new Set<string>();
  for (const date of plan.historyDates) {
    if (late()) return handOff();
    try {
      if (!(await runner.gamesFinished(date)))
        throw new Error(
          `NHL games for ${date} are not final; morning reconciliation will retry.`,
        );
      await runner.run(
        checkpoint.lockedRosterDates?.includes(date)
          ? "NHL stats"
          : "past lineups",
        date,
      );
      completed.add(date);
      await save({
        lockedRosterDates: locked(date),
        reconciledThrough: [checkpoint.reconciledThrough ?? startDate, date]
          .sort()
          .at(-1)!,
      });
    } catch (error) {
      failures.push(message(error, "Historical stage failed."));
      break; // Never advance the checkpoint past a failed date.
    }
  }
  if (
    plan.morning &&
    plan.recent.length &&
    plan.recent.every((date) => completed.has(date))
  )
    await save({ morningRecheckOn: plan.today });
  if (failures.length) return { failures, complete: true };
  // Correct every prior day of an open matchup, not only a two-day lookback.
  // Finalized weeks are excluded by the persisted weekly handoff marker.
  if (
    !plan.overnight &&
    !plan.liveGames &&
    (plan.refreshNhl || plan.historyDates.length)
  ) {
    if (late()) return handOff();
    try {
      await runner.run("open weeks", plan.active ? plan.today : endDate);
    } catch (error) {
      failures.push(message(error, "Open week corrections failed."));
    }
  }
  return { failures, complete: true };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * When to look again: every five minutes during games, at the next game's
 * start, and otherwise each hour. Failures back off from five minutes.
 */
export function nextStatCycleAt(input: {
  now: number;
  liveGames: boolean;
  complete: boolean;
  /** Consecutive failed cycles, including this one. */
  failures: number;
  startsAt: readonly number[];
  retryAt?: number;
}): number {
  const { now } = input;
  if (!input.complete) return now;
  const nextHour = (Math.floor(now / HOUR) + 1) * HOUR + 10_000;
  // A delayed game keeps its listed start, so past starts are ignored.
  const starts = input.startsAt
    .map((at) => at + 5 * MINUTE)
    .filter((at) => at > now + MINUTE);
  const options = [nextHour, ...starts];
  if (input.retryAt && input.retryAt > now) options.push(input.retryAt);
  if (input.failures)
    options.push(now + 5 * MINUTE * 2 ** Math.min(input.failures - 1, 2));
  // A failing stage must not slow live stats down.
  if (
    input.liveGames ||
    // A game listed as started that the NHL has not marked live yet.
    input.startsAt.some((at) => at <= now && now - at < HOUR)
  )
    options.push(now + 5 * MINUTE);
  return Math.min(...options);
}

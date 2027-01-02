import type {
  BilledMetric,
  BilledUsage,
  CollectorState,
  CronHealth,
  CronRun,
  HealthIssue,
  HealthOverview,
  UsagePoint,
  UsageReport,
  UsageRow,
  UsageSource,
  UsageWindow,
} from "@gshl-types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Convex keeps this many recent executions for log readers. */
const LOG_BUFFER = 1000;
/** Convex transaction read limits, flagged at 80% like its own insights. */
const READ_BYTES_LIMIT = 16 * 1024 * 1024;
const READ_DOCUMENTS_LIMIT = 32_000;
const HEAVY_SHARE = 0.8;

/** Upper bounds in milliseconds. The last bucket has no upper bound. */
export const LATENCY_BUCKETS = [25, 50, 100, 250, 500, 1000, 2500, 5000];
export const USAGE_SOURCES = [
  "browser",
  "server",
  "cron",
  "scheduled",
  "action",
  "cli",
] as const satisfies readonly UsageSource[];
export const USAGE_SOURCE_LABELS: Record<UsageSource, string> = {
  browser: "Browsers",
  server: "Stat worker, scripts and site server",
  cron: "Cron jobs",
  scheduled: "Background tasks",
  action: "Called by other functions",
  cli: "Command-line queries",
};
const CALLERS: Record<string, UsageSource> = {
  SyncWorker: "browser",
  HttpApi: "server",
  HttpEndpoint: "server",
  Cron: "cron",
  Scheduler: "scheduled",
  Action: "action",
  Tester: "cli",
};

/** Must match convex/crons.ts. The cron registration test compares them. */
export const WATCHED_CRONS = [
  { fn: "notificationScanner:scan", label: "Notifications", every: 5 },
  { fn: "health:collect", label: "Function monitoring", every: 10 },
  { fn: "playerNews:sync", label: "RotoWire player news", every: 10 },
  { fn: "ufa:reconcileDueGroups", label: "Free agent offers", every: 60 },
  { fn: "ufa:refreshOdds", label: "Free agent odds", every: 60 },
  {
    fn: "weeklyEditions:scanDueMilestones",
    label: "GSHL Weekly editions",
    every: 60,
  },
  { fn: "statWorkerState:tick", label: "Stat worker", every: 15 },
  { fn: "health:check", label: "Data checks", every: 8 * 60 },
  { fn: "standings:refreshPower", label: "Preseason power", every: 24 * 60 },
  { fn: "matchupPreviews:scan", label: "Matchup previews", every: 24 * 60 },
  {
    fn: "storedLists:refresh",
    label: "Player and free agent lists",
    every: 24 * 60,
  },
  { fn: "nhlPlayerBios:syncDaily", label: "NHL player bios", every: 24 * 60 },
] as const;

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" ? (value as Json) : {};
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

export function hourStart(time: number) {
  return Math.floor(time / HOUR) * HOUR;
}
/** Convex bills by UTC day. */
export function dayStart(time: number) {
  return Math.floor(time / DAY) * DAY;
}

/** Error text can quote values, so keep only a short first line. */
export function errorSummary(value: unknown) {
  return (typeof value === "string" ? value : "Failed")
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("[Request ID"))
    ?.slice(0, 160);
}

type Execution = {
  fn: string;
  source: UsageSource;
  at: number;
  row: UsageRow;
};
function execution(value: unknown): Execution | null {
  const entry = object(value);
  if (entry.kind !== "Completion" || typeof entry.identifier !== "string")
    return null;
  const usage = object(entry.usageStats);
  const source = CALLERS[String(entry.caller)] ?? "server";
  const at = number(entry.timestamp) * 1000;
  const ms = Math.max(0, number(entry.executionTime) * 1000);
  const bucket = LATENCY_BUCKETS.findIndex((bound) => ms <= bound);
  const latency = Array.from({ length: LATENCY_BUCKETS.length + 1 }, () => 0);
  latency[bucket < 0 ? LATENCY_BUCKETS.length : bucket] = 1;
  // Results returned to another function, cron or scheduler stay in Convex.
  const leaves = ["browser", "server", "cli"].includes(source);
  const failed = Boolean(entry.error) && entry.willRetry !== true;
  const fn = entry.identifier.replace(/\.js(?=:|$)/, "");
  return {
    fn,
    source,
    at,
    row: {
      fn,
      source,
      calls: 1,
      errors: Number(failed),
      cached: Number(entry.cachedResult === true),
      ioBytes:
        number(usage.databaseIoReadBytes) + number(usage.databaseIoWriteBytes),
      egressBytes:
        (leaves ? number(entry.returnBytes) : 0) +
        number(usage.networkEgressBytes) +
        number(usage.storageReadBytes),
      ms: Math.round(ms),
      maxMs: Math.round(ms),
      latency,
      heavy: Number(
        number(usage.databaseReadBytes) > READ_BYTES_LIMIT * HEAVY_SHARE ||
          number(usage.databaseReadDocuments) >
            READ_DOCUMENTS_LIMIT * HEAVY_SHARE,
      ),
      conflicts: Number(Boolean(entry.occInfo)),
      lastAt: Math.round(at),
      ...(failed
        ? { lastErrorAt: Math.round(at), lastError: errorSummary(entry.error) }
        : {}),
    },
  };
}

/** Combine usage rows by function and caller. */
export function mergeUsage(...groups: (readonly UsageRow[])[]): UsageRow[] {
  const merged = new Map<string, UsageRow>();
  for (const row of groups.flat()) {
    const key = `${row.source}|${row.fn}`;
    const prior = merged.get(key);
    if (!prior) {
      merged.set(key, { ...row, latency: [...row.latency] });
      continue;
    }
    for (const field of [
      "calls",
      "errors",
      "cached",
      "ioBytes",
      "egressBytes",
      "ms",
      "heavy",
      "conflicts",
    ] as const)
      prior[field] += row[field];
    prior.maxMs = Math.max(prior.maxMs, row.maxMs);
    prior.lastAt = Math.max(prior.lastAt, row.lastAt);
    prior.latency = prior.latency.map((n, i) => n + (row.latency[i] ?? 0));
    if ((row.lastErrorAt ?? 0) > (prior.lastErrorAt ?? 0)) {
      prior.lastErrorAt = row.lastErrorAt;
      prior.lastError = row.lastError;
    }
  }
  return [...merged.values()];
}

/** Reduce one log poll to hourly totals and the latest run of each cron. */
export function summarizeExecutions(
  entries: readonly unknown[],
  cursor: number,
): { windows: UsageWindow[]; crons: CronRun[] } {
  const runs = entries
    .flatMap((entry) => execution(entry) ?? [])
    .filter((run) => run.at > cursor);
  const hours = new Map<number, UsageWindow>();
  const window = (time: number) => {
    const start = hourStart(time);
    const found = hours.get(start) ?? { start, missedMs: 0, rows: [] };
    hours.set(start, found);
    return found;
  };
  const crons = new Map<string, CronRun>();
  for (const run of runs) {
    const hour = window(run.at);
    hour.rows.push(run.row);
    if (run.source !== "cron") continue;
    const prior = crons.get(run.fn);
    if (prior && prior.lastAt > run.at) continue;
    crons.set(run.fn, {
      fn: run.fn,
      lastAt: run.row.lastAt,
      lastMs: run.row.ms,
      ...(run.row.errors
        ? { lastOkAt: prior?.lastOkAt, error: run.row.lastError }
        : { lastOkAt: run.row.lastAt }),
    });
  }
  // A full buffer that starts after the cursor dropped what came between.
  const oldest = Math.min(...runs.map((run) => run.at));
  if (cursor && entries.length >= LOG_BUFFER && runs.length && oldest > cursor)
    window(oldest).missedMs += Math.round(Math.min(oldest - cursor, HOUR));
  return {
    windows: [...hours.values()].map((hour) => ({
      ...hour,
      rows: mergeUsage(hour.rows),
    })),
    crons: [...crons.values()],
  };
}

export function mergeCrons(before: readonly CronRun[], after: CronRun[]) {
  const runs = new Map(before.map((run) => [run.fn, run]));
  for (const run of after)
    runs.set(run.fn, {
      ...run,
      lastOkAt: run.lastOkAt ?? runs.get(run.fn)?.lastOkAt,
    });
  return [...runs.values()];
}

/** Convex's beta usage totals, per UTC day and month. */
export function parseBilledUsage(value: unknown): BilledUsage {
  const body = object(value);
  const metrics: BilledMetric[] = Object.entries(object(body.metrics)).flatMap(
    ([key, raw]) => {
      const metric = object(raw);
      const usage = object(metric.usage);
      return typeof usage.current_month === "number"
        ? [
            {
              key,
              unit: String(metric.unit),
              day: number(usage.current_day),
              month: usage.current_month,
            },
          ]
        : [];
    },
  );
  if (!metrics.length) throw new Error("Convex returned no usage totals");
  return { complete: body.seedStatus === "complete", metrics };
}

/** Latency below which this share of calls finished, as a bucket bound. */
export function latencyBound(row: Pick<UsageRow, "latency">, share = 0.95) {
  const calls = row.latency.reduce((sum, n) => sum + n, 0);
  if (!calls) return null;
  let seen = 0;
  for (const [index, count] of row.latency.entries()) {
    seen += count;
    if (seen >= calls * share) return LATENCY_BUCKETS[index] ?? Infinity;
  }
  return Infinity;
}

const bySource = (
  rows: readonly UsageRow[],
  field: "ioBytes" | "egressBytes",
) =>
  Object.fromEntries(
    USAGE_SOURCES.map((source) => [
      source,
      rows
        .filter((row) => row.source === source)
        .reduce((sum, row) => sum + row[field], 0),
    ]),
  ) as Record<UsageSource, number>;

export function usageReport(
  windows: readonly UsageWindow[],
  hourly: boolean,
): UsageReport {
  const periods = new Map<number, UsageWindow>();
  for (const window of windows) {
    const start = hourly ? window.start : dayStart(window.start);
    const prior = periods.get(start);
    periods.set(start, {
      start,
      missedMs: (prior?.missedMs ?? 0) + window.missedMs,
      rows: [...(prior?.rows ?? []), ...window.rows],
    });
  }
  const points: UsagePoint[] = [...periods.values()]
    .sort((a, b) => a.start - b.start)
    .map(({ start, missedMs, rows }) => ({
      start,
      missedMs,
      calls: rows.reduce((sum, row) => sum + row.calls, 0),
      ioBytes: bySource(rows, "ioBytes"),
      egressBytes: bySource(rows, "egressBytes"),
    }));
  const rows = mergeUsage(...windows.map((window) => window.rows));
  return {
    hourly,
    points,
    rows: rows.sort((a, b) => b.ioBytes - a.ioBytes),
    crons: rows.filter((row) => row.source === "cron"),
  };
}

function frequency(minutes: number) {
  if (minutes === 1) return "Every minute";
  if (minutes < 60) return `Every ${minutes} minutes`;
  if (minutes === 60) return "Hourly";
  return minutes < 1440 ? "Several times a day" : "Daily";
}

export function cronHealth(
  collector: CollectorState | null,
  rows: readonly UsageRow[],
  now: number,
): CronHealth[] {
  return WATCHED_CRONS.map(({ fn, label, every }) => {
    const run = collector?.crons.find((row) => row.fn === fn);
    const usage = rows.find((row) => row.fn === fn);
    // Logs arrive with the monitoring poll, so allow for one missed poll.
    const limit = every * (every < 60 ? 2 : 1) * MINUTE + 25 * MINUTE;
    return {
      fn,
      label,
      schedule: frequency(every),
      state: !run
        ? "unknown"
        : now - run.lastAt > limit
          ? "late"
          : run.error
            ? "failing"
            : "ok",
      lastAt: run?.lastAt ?? null,
      runs: usage?.calls ?? 0,
      errors: usage?.errors ?? 0,
      averageMs: usage?.calls ? usage.ms / usage.calls : null,
      ...(run?.error ? { error: run.error } : {}),
    };
  });
}

/** The hour in Toronto, where the operator schedule runs. */
function torontoHour(now: number) {
  return Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
}

const span = (ms: number) =>
  ms < 2 * HOUR
    ? `${Math.round(ms / MINUTE)} minutes`
    : ms < 2 * DAY
      ? `${Math.round(ms / HOUR)} hours`
      : `${Math.round(ms / DAY)} days`;

/** Problems visible from current state, evaluated in the viewer's browser. */
export function pipelineIssues(
  overview: HealthOverview,
  crons: readonly CronHealth[],
  now: number,
): HealthIssue[] {
  const issues: HealthIssue[] = [];
  const add = (
    key: string,
    area: HealthIssue["area"],
    severity: HealthIssue["severity"],
    title: string,
    detail: string,
  ) => issues.push({ key, area, severity, title, detail });
  const { worker, collector, check, jobs } = overview;

  if (worker && check.report?.season) {
    const hour = torontoHour(now);
    const quiet = now - worker.at;
    // Overnight it can be idle, but it must have reported since about 21:30.
    const limit =
      hour < 9
        ? (hour + 2.5) * HOUR
        : worker.liveGames
          ? 45 * MINUTE
          : 100 * MINUTE;
    if (quiet > limit)
      add(
        "worker:late",
        "worker",
        "critical",
        "The stat worker has stopped reporting",
        `Last heard from it ${span(quiet)} ago. Check the Convex logs for statWorker:cycle.`,
      );
    else if (worker.status === "failed")
      add(
        "worker:failed",
        "worker",
        !worker.okAt || now - worker.okAt > 3 * HOUR ? "critical" : "warning",
        "The last stat refresh failed",
        worker.error ?? "Check the Convex logs for statWorker:cycle.",
      );
  }
  if (collector) {
    if (now - collector.at > 35 * MINUTE)
      add(
        "collector:late",
        "functions",
        "critical",
        "Convex cron jobs may have stopped",
        `Function monitoring runs every 10 minutes and last ran ${span(now - collector.at)} ago.`,
      );
    else if (collector.error)
      add(
        "collector:error",
        "functions",
        "warning",
        "Function monitoring cannot read Convex",
        collector.error,
      );
    else if (collector.configured)
      for (const cron of crons) {
        if (cron.state === "late")
          add(
            `cron:${cron.fn}`,
            "functions",
            "critical",
            `${cron.label} has not run on time`,
            `${cron.schedule}, last seen ${span(now - cron.lastAt!)} ago.`,
          );
        if (cron.state === "failing")
          add(
            `cron:${cron.fn}`,
            "functions",
            "critical",
            `${cron.label} failed on its last run`,
            cron.error!,
          );
      }
  }
  if (check.error)
    add(
      "check:error",
      "stats",
      "warning",
      "The last data check did not finish",
      check.error,
    );
  else if (check.at !== null && now - check.at > 12 * HOUR)
    add(
      "check:late",
      "stats",
      "warning",
      "Data checks are out of date",
      `The last one finished ${span(now - check.at)} ago.`,
    );
  if (check.report?.season)
    for (const source of check.report.sources)
      if (source.at === null || now - source.at > source.maxAgeHours * HOUR)
        add(
          `source:${source.key}`,
          "publishing",
          "warning",
          `${source.label} ${source.at === null ? "has no data" : "is out of date"}`,
          source.at === null
            ? "Nothing has been saved this season."
            : `Last updated ${span(now - source.at)} ago.`,
        );
  if (jobs.failed.length)
    add(
      "jobs:failed",
      "functions",
      "warning",
      jobs.failed.length === 1
        ? `${jobs.failed[0]!.name} failed`
        : `${jobs.failed.length} admin jobs failed`,
      jobs.failed[0]!.error,
    );
  if (
    jobs.waitingTaskSince !== null &&
    now - jobs.waitingTaskSince > 30 * MINUTE
  )
    add(
      "jobs:waiting",
      "worker",
      "warning",
      "The PuckPedia browser worker is not picking up work",
      `A task has waited ${span(now - jobs.waitingTaskSince)}.`,
    );
  if (jobs.marketDeadline !== null && now - jobs.marketDeadline > 35 * MINUTE)
    add(
      "market:overdue",
      "functions",
      "critical",
      "A free agent signing is overdue",
      `Its offer deadline passed ${span(now - jobs.marketDeadline)} ago.`,
    );
  return issues;
}

/** Functions that fail or read close to Convex's limits. */
export function functionIssues(rows: readonly UsageRow[]): HealthIssue[] {
  return rows.flatMap((row): HealthIssue[] => {
    // Cron failures are reported with their schedule.
    if (row.source === "cron" || row.source === "cli") return [];
    const name = `${row.fn} (${USAGE_SOURCE_LABELS[row.source].toLowerCase()})`;
    return [
      ...(row.errors >= 5 || (row.errors > 1 && row.errors / row.calls >= 0.05)
        ? [
            {
              key: `errors:${row.source}:${row.fn}`,
              area: "functions" as const,
              severity: "warning" as const,
              title: `${row.fn} is failing`,
              detail:
                `${row.errors} of ${row.calls} calls failed in 24 hours. ${row.lastError ?? ""}`.trim(),
            },
          ]
        : []),
      ...(row.heavy
        ? [
            {
              key: `heavy:${row.source}:${row.fn}`,
              area: "functions" as const,
              severity: "warning" as const,
              title: `${row.fn} reads close to Convex's limit`,
              detail: `${row.heavy} of ${row.calls} calls to ${name} used over 80% of the per-call read limit. They fail once it is passed.`,
            },
          ]
        : []),
    ];
  });
}

export function formatBytes(bytes: number) {
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  for (const [unit, size] of [
    ["KB", 1e3],
    ["MB", 1e6],
  ] as const)
    if (bytes < size * 999.5) {
      const value = bytes / size;
      return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${unit}`;
    }
  return `${(bytes / 1e9).toFixed(2)} GB`;
}

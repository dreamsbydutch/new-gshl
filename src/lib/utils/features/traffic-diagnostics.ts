import { z } from "zod";
import type {
  Diagnostics,
  TrafficIssue,
  TrafficSample,
  VitalName,
  ViewportGroup,
  VitalSummary,
} from "@gshl-types";

const routes = new Set(
  "activity admin draft draft-roster-board draftboard headlines league leagueoffice lockerroom matchup nhl notifications players records rulebook rules schedule signin standings stats teams".split(
    " ",
  ),
);
export function trafficPage(path: string) {
  const clean = path.split(/[?#]/)[0] ?? "";
  if (
    clean === "/" ||
    [
      "/draft/my-team",
      "/draft/teams",
      "/draft-roster-board/live",
      "/draft-roster-board/available",
      "/leagueoffice/mock-draft",
    ].includes(clean)
  )
    return clean;
  if (clean === "/nhl/matchup" || clean.startsWith("/nhl/matchup/"))
    return "/nhl/matchup";
  const section = clean.split("/")[1] ?? "";
  return routes.has(section) ? "/" + section : "Other";
}
export const metricNames = [
  "Load",
  "LCP",
  "INP",
  "CLS",
  "TTFB",
  "FCP",
] as const;
const size = z.string().regex(/^[1-9]\d{1,4}x[1-9]\d{1,4}$/);
const duration = z.number().finite().min(0).max(3600000);
const framePattern =
  /^(?:[\w.-]{1,80}\.js|[\w.-]{1,80}\.tsx?):\d{1,8}:\d{1,8}$/;
const operation = z
  .string()
  .max(96)
  .regex(/^[\w/]+:\w+$/);
const requestId = z.string().regex(/^[a-f0-9]{16,32}$/i);
const safePage = z.string().max(40).transform(trafficPage);
const width = z.enum(["Small", "Medium", "Large"]).optional();
export function widthGroup(pixels: number): ViewportGroup {
  return pixels < 640 ? "Small" : pixels < 1024 ? "Medium" : "Large";
}
export const browserEvent = z.union([
  z
    .object({
      stays: z
        .array(
          z
            .object({
              page: safePage,
              next: safePage.optional(),
              seconds: z.number().int().min(0).max(1800),
            })
            .strict(),
        )
        .min(1)
        .max(10),
    })
    .strict(),
  z.object({ screen: size, viewport: size }).strict(),
  z
    .object({
      width,
      page: safePage.optional(),
      metrics: z
        .object({
          Load: duration.optional(),
          LCP: duration.optional(),
          INP: duration.optional(),
          CLS: duration.max(100).optional(),
          TTFB: duration.optional(),
          FCP: duration.optional(),
        })
        .strict()
        .refine((m) => Object.keys(m).length > 0),
    })
    .strict(),
  z
    .object({
      page: safePage,
      width,
      category: z.enum([
        "TypeError",
        "RangeError",
        "ReferenceError",
        "SyntaxError",
        "ChunkLoadError",
        "JavaScript",
        "Unhandled rejection",
        "React",
        "Convex",
        "Convex timeout",
      ]),
      operation: operation.optional(),
      requestId: requestId.optional(),
      frames: z.array(z.string().regex(framePattern)).max(6),
    })
    .strict(),
]);

export function stackLocations(stack: string) {
  return Array.from(
    stack
      .slice(0, 6000)
      .matchAll(
        /(?:^|[\/\\\s(])([\w.-]{1,80}\.(?:js|tsx?):\d{1,8}:\d{1,8})(?=\)?(?:\s|$))/gm,
      ),
    (m) => m[1]!,
  ).slice(0, 6);
}

export function browserIssue(
  reason: unknown,
  path: string,
  fallback = "JavaScript",
) {
  const error = reason instanceof Error ? reason : null;
  const message = error?.message ?? (typeof reason === "string" ? reason : "");
  const fn = /\[CONVEX [QMA]\(([\w/]+:\w+)\)\]/.exec(message)?.[1];
  const id = /\[Request ID: ([a-f0-9]{16,32})\]/i.exec(message)?.[1];
  const category = fn
    ? /timed out|timeout/i.test(message)
      ? "Convex timeout"
      : "Convex"
    : error &&
        [
          "TypeError",
          "RangeError",
          "ReferenceError",
          "SyntaxError",
          "ChunkLoadError",
        ].includes(error.name)
      ? error.name
      : fallback;
  return {
    category,
    page: trafficPage(path),
    ...(fn ? { operation: fn } : {}),
    ...(id ? { requestId: id } : {}),
    frames: stackLocations(error?.stack ?? ""),
  };
}

export function rankedCounts(entries: Iterable<[string, number]>) {
  const counts = new Map<string, number>();
  for (const [key, n] of entries) counts.set(key, (counts.get(key) ?? 0) + n);
  return Array.from(counts, ([label, count]) => ({ label, count })).sort(
    (a, b) => b.count - a.count,
  );
}
function summarizeVitals(
  samples: TrafficSample[],
  dates?: string[],
): VitalSummary[] {
  const buckets = new Map<string, TrafficSample[]>();
  if (dates) {
    const hourly = dates[0]?.includes("T");
    for (const sample of samples) {
      if (sample.at === undefined || !sample.metrics) continue;
      const time = new Date(sample.at).toISOString();
      const key = hourly ? time.slice(0, 13) + ":00:00Z" : time.slice(0, 10);
      const list = buckets.get(key) ?? [];
      list.push(sample);
      buckets.set(key, list);
    }
  }
  return metricNames.flatMap((name: VitalName) => {
    const values = samples
      .flatMap((s) =>
        s.metrics?.[name] === undefined ? [] : [s.metrics[name]],
      )
      .sort((a, b) => a - b);
    return values.length
      ? [
          {
            name,
            ...(dates
              ? {
                  history: dates.map((date) => {
                    const sorted = (buckets.get(date) ?? [])
                      .flatMap((s) =>
                        s.metrics?.[name] === undefined
                          ? []
                          : [s.metrics[name]],
                      )
                      .sort((a, b) => a - b);
                    return {
                      date,
                      p75: sorted[Math.ceil(sorted.length * 0.75) - 1] ?? null,
                      count: sorted.length,
                    };
                  }),
                }
              : {}),
            p50: values[Math.ceil(values.length * 0.5) - 1]!,
            p95: values[Math.ceil(values.length * 0.95) - 1]!,
            p75: values[Math.ceil(values.length * 0.75) - 1]!,
            count: values.length,
          },
        ]
      : [];
  });
}
export function summarizeDiagnostics(data: {
  samples: TrafficSample[];
  dates?: string[];
  issues: TrafficIssue[];
  limited: boolean;
}): Diagnostics {
  const sizes = (key: "screen" | "viewport") =>
    rankedCounts(
      data.samples.flatMap((s) =>
        s[key] ? [[s[key], 1] as [string, number]] : [],
      ),
    );
  const vitals = summarizeVitals(data.samples, data.dates);
  const groups = new Map<string, TrafficSample[]>();
  const pages = new Map<
    string,
    { label: string; seconds: number; views: number }
  >();
  const paths: [string, number][] = [];
  for (const sample of data.samples) {
    for (const stay of sample.stays ?? []) {
      const row = pages.get(stay.page) ?? {
        label: stay.page,
        seconds: 0,
        views: 0,
      };
      row.seconds += stay.seconds;
      row.views++;
      pages.set(row.label, row);
      if (stay.next) paths.push([stay.page + " to " + stay.next, 1]);
    }
    if (!sample.metrics) continue;
    for (const key of [sample.width, sample.page]) {
      if (!key) continue;
      const rows = groups.get(key) ?? [];
      rows.push(sample);
      groups.set(key, rows);
    }
  }
  const segments = Array.from(groups, ([label, samples]) => ({
    label,
    vitals: summarizeVitals(samples, data.dates),
  })).sort((a, b) => a.label.localeCompare(b.label));
  const issues: TrafficIssue[] = [];
  const known = new Map<string, TrafficIssue>();
  for (const issue of data.issues) {
    const key = issue.requestId && issue.requestId + "/" + issue.operation;
    const prior = key ? known.get(key) : undefined;
    if (prior) {
      if (issue.category === "Convex timeout") prior.category = issue.category;
      prior.frames = Array.from(
        new Set([...prior.frames, ...issue.frames]),
      ).slice(0, 12);
    } else {
      const copy = { ...issue };
      issues.push(copy);
      if (key) known.set(key, copy);
    }
  }
  return {
    status: "ready",
    dates: data.dates ?? [],
    activity: loadActivity(data.samples),
    screens: sizes("screen"),
    viewports: sizes("viewport"),
    issues,
    vitals,
    segments,
    loads: data.samples.filter((sample) => sample.screen).length,
    pages: [...pages.values()].sort((a, b) => b.seconds - a.seconds),
    transitions: rankedCounts(paths),
    limited: data.limited,
  };
}

function loadActivity(samples: TrafficSample[]) {
  const cells = new Map<
    string,
    Extract<Diagnostics, { status: "ready" }>["activity"][number]
  >();
  for (const sample of samples) {
    if (!sample.screen || !sample.viewport || sample.at === undefined) continue;
    const date = new Date(sample.at);
    const day = (date.getUTCDay() + 6) % 7;
    const hour = date.getUTCHours();
    const width = widthGroup(parseInt(sample.viewport, 10));
    const key = [day, hour, width].join("/");
    const cell = cells.get(key) ?? { day, hour, width, count: 0 };
    cell.count++;
    cells.set(key, cell);
  }
  return [...cells.values()];
}
export function vitalRating(name: VitalName, value: number) {
  const bounds =
    name === "LCP"
      ? ([2500, 4000] as const)
      : name === "INP"
        ? ([200, 500] as const)
        : name === "CLS"
          ? ([0.1, 0.25] as const)
          : null;
  if (!bounds) return null;
  return value <= bounds[0]
    ? "Good"
    : value <= bounds[1]
      ? "Needs improvement"
      : "Poor";
}
export function errorTimeline(dates: string[], issues: TrafficIssue[]) {
  const hourly = dates[0]?.includes("T");
  const buckets = new Map(dates.map((date) => [date, [] as TrafficIssue[]]));
  for (const issue of issues) {
    const stamp = new Date(issue.at).toISOString();
    buckets
      .get(hourly ? stamp.slice(0, 13) + ":00:00Z" : stamp.slice(0, 10))
      ?.push(issue);
  }
  return Array.from(buckets, ([date, items]) => ({ date, items }));
}

export function formatHourOfDay(hour: number) {
  return String(hour).padStart(2, "0") + ":00";
}

export function formatVitalValue(name: VitalName, n: number) {
  return name === "CLS"
    ? n.toFixed(3)
    : n >= 1000
      ? (n / 1000).toFixed(2) + " s"
      : Math.round(n) + " ms";
}

export const trafficNumberFormat = new Intl.NumberFormat("en-CA", {
  maximumFractionDigits: 2,
});

export const trafficDateFormat = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function formatTrafficPeriod(date: string) {
  return (
    trafficDateFormat.format(new Date(date)) +
    (date.includes("T") ? " " + date.slice(11, 16) : "")
  );
}

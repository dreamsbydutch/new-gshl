import { z } from "zod";
import type {
  Diagnostics,
  TrafficIssue,
  TrafficSample,
  VitalName,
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
export const browserEvent = z.union([
  z.object({ screen: size, viewport: size }).strict(),
  z
    .object({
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
      page: z.string().max(40).transform(trafficPage),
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

const execution = z.object({
  topic: z.literal("function_execution"),
  status: z.literal("failure"),
  timestamp: z.number().int(),
  function: z.object({ path: operation, request_id: requestId }),
  error_message: z.string().optional(),
});
export function backendIssues(input: unknown, now: number) {
  const issues: TrafficIssue[] = [];
  if (!Array.isArray(input)) return issues;
  for (const item of input) {
    const parsed = execution.safeParse(item);
    if (!parsed.success) continue;
    const {
      timestamp,
      function: fn,
      error_message: message = "",
    } = parsed.data;
    if (
      fn.path.startsWith("traffic:") ||
      timestamp < now - 86400000 ||
      timestamp > now + 60000
    )
      continue;
    issues.push({
      at: timestamp,
      category: /timed out|timeout/i.test(message)
        ? "Convex timeout"
        : "Convex",
      operation: fn.path,
      requestId: fn.request_id,
      page: "Backend",
      frames: stackLocations(message),
    });
  }
  return issues;
}
export function rankedCounts(entries: Iterable<[string, number]>) {
  const counts = new Map<string, number>();
  for (const [key, n] of entries) counts.set(key, (counts.get(key) ?? 0) + n);
  return Array.from(counts, ([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
}
export function summarizeDiagnostics(
  data: { samples: TrafficSample[]; issues: TrafficIssue[]; limited: boolean },
  stream: boolean,
): Diagnostics {
  const sizes = (key: "screen" | "viewport") =>
    rankedCounts(
      data.samples.flatMap((s) =>
        s[key] ? [[s[key], 1] as [string, number]] : [],
      ),
    );
  const vitals = metricNames.flatMap((name: VitalName) => {
    const values = data.samples
      .flatMap((s) =>
        s.metrics?.[name] === undefined ? [] : [s.metrics[name]],
      )
      .sort((a, b) => a - b);
    return values.length
      ? [
          {
            name,
            p75: values[Math.ceil(values.length * 0.75) - 1]!,
            count: values.length,
          },
        ]
      : [];
  });
  const issues: TrafficIssue[] = [];
  const known = new Map<string, TrafficIssue>();
  for (const issue of data.issues) {
    const key = issue.requestId && issue.requestId + "/" + issue.operation;
    const prior = key ? known.get(key) : undefined;
    if (prior) {
      if (issue.category === "Convex timeout") prior.category = issue.category;
      if (prior.page === "Backend") prior.page = issue.page;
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
    screens: sizes("screen"),
    viewports: sizes("viewport"),
    issues,
    vitals,
    limited: data.limited,
    stream,
  };
}

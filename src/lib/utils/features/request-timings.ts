import { z } from "zod";
import type { RequestSample } from "@gshl-types";

const API_ROUTES = [
  "/api/admin",
  "/api/auth",
  "/api/convex/jwks",
  "/api/convex/token",
  "/api/international",
  "/api/international/players",
  "/api/international/rosters",
  "/api/matchup/[id]/records",
  "/api/nhl",
  // Removed with the NHL Explorer. Stored reports still name it.
  "/api/nhl/client-error",
  "/api/nhl/game/[id]",
  "/api/nhl/game/[id]/roster",
  "/api/nhl/injuries",
  // Removed with the NHL Explorer. Stored reports still name it.
  "/api/nhl/organizations",
  "/api/nhl/period-ranks",
  "/api/nhl/player/[id]",
  "/api/nhl/player/[id]/game-log",
  "/api/nhl/player/[id]/news",
  "/api/nhl/roster-categories",
  "/api/traffic",
  "/api/uploadthing",
] as const;
export const REQUEST_ROUTES = [
  ...API_ROUTES,
  "App code and styles",
  "Optimized images",
  "Pages and navigation",
  "Site files",
] as const;
type RequestRoute = (typeof REQUEST_ROUTES)[number];
/** Keeps one report inside the 2 KB limit of /api/traffic. */
const MAX_ROWS = 16;

export const isApiRoute = (route: string) => route.startsWith("/api/");

/** An allowlisted group. IDs, query strings and other sites are never kept. */
export function requestRoute(url: string, origin: string): RequestRoute | null {
  let target: URL;
  try {
    target = new URL(url, origin);
  } catch {
    return null;
  }
  if (target.origin !== origin) return null;
  const path = target.pathname.replace(/\/$/, "");
  if (path.startsWith("/_next/static/")) return "App code and styles";
  if (path === "/_next/image") return "Optimized images";
  if (path.startsWith("/api/")) {
    if (path.startsWith("/api/auth/")) return "/api/auth";
    if (path.startsWith("/api/admin/")) return "/api/admin";
    const parts = path.split("/");
    return (
      API_ROUTES.find((route) => {
        const pattern = route.split("/");
        return (
          pattern.length === parts.length &&
          pattern.every((part, i) => part === "[id]" || part === parts[i])
        );
      }) ?? null
    );
  }
  return /\.\w+$/.test(path) ? "Site files" : "Pages and navigation";
}

/** One finished request, or null when the browser cache answered it. */
export function requestTiming(
  entry: Pick<
    PerformanceResourceTiming,
    "name" | "transferSize" | "requestStart" | "responseEnd" | "duration"
  > & { responseStatus?: number },
  origin: string,
): RequestSample | null {
  const route = requestRoute(entry.name, origin);
  const failed = (entry.responseStatus ?? 0) >= 400;
  if (!route || (!entry.transferSize && !failed)) return null;
  const ms = Math.round(
    entry.requestStart > 0
      ? Math.max(0, entry.responseEnd - entry.requestStart)
      : entry.duration,
  );
  return {
    route,
    count: 1,
    bytes: Math.round(entry.transferSize),
    ms,
    slowest: ms,
    failed: Number(failed),
  };
}

export function mergeRequests(samples: readonly RequestSample[]) {
  const rows = new Map<string, RequestSample>();
  for (const sample of samples) {
    const row = rows.get(sample.route);
    if (!row) {
      rows.set(sample.route, { ...sample });
      continue;
    }
    row.count += sample.count;
    row.bytes += sample.bytes;
    row.ms += sample.ms;
    row.failed += sample.failed;
    row.slowest = Math.max(row.slowest, sample.slowest);
  }
  return [...rows.values()].sort((a, b) => b.bytes - a.bytes);
}

const amount = (max: number) => z.number().int().min(0).max(max);
export const requestEvent = z
  .object({
    requests: z
      .array(
        z
          .object({
            route: z.enum(REQUEST_ROUTES),
            count: amount(100_000).min(1),
            bytes: amount(10_000_000_000),
            ms: amount(1_000_000_000),
            slowest: amount(3_600_000),
            failed: amount(100_000),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_ROWS),
  })
  .strict();

/** The report body for a page visit, or null when nothing was transferred. */
export function requestReportBody(samples: readonly RequestSample[]) {
  const event = requestEvent.safeParse({
    requests: mergeRequests(samples).slice(0, MAX_ROWS),
  });
  return event.success ? event.data : null;
}

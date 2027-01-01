import type {
  TrafficBucket,
  TrafficDimension,
  TrafficRange,
  TrafficReport,
} from "@gshl-types";
import {
  rankedCounts,
  trafficNumberFormat,
  trafficPage,
} from "./traffic-diagnostics";
import { z } from "zod";

export const trafficHost = "gshlapp.vercel.app";

export function canReadTraffic(
  user: { status: string; role: string } | undefined,
) {
  return user?.status === "active" && user.role === "commissioner";
}

export function canTrack(host: string, token: string) {
  return host === trafficHost && /^[a-f0-9]{32}$/i.test(token);
}

export function trafficDates(now: Date, range: TrafficRange = "7d") {
  if (range === "24h")
    return Array.from(
      { length: 25 },
      (_, i) =>
        new Date(now.getTime() - (24 - i) * 3600000)
          .toISOString()
          .slice(0, 13) + ":00:00Z",
    );
  const length = range === "7d" ? 7 : 30;
  return Array.from({ length }, (_, i) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - length + 1 + i);
    return date.toISOString().slice(0, 10);
  });
}

const count = z.number().int().safe().nonnegative();
const daily = z.object({
  dimensions: z.object({ date: z.string() }),
  count,
  sum: z.object({ visits: count }),
});
const responseSchema = z.object({
  errors: z.array(z.unknown()).max(0).nullish(),
  data: z.object({
    viewer: z.object({
      accounts: z.tuple([z.object({ daily: z.array(daily).max(30) })]),
    }),
  }),
});

export function parseTraffic(payload: unknown, dates: string[]) {
  const result = responseSchema.safeParse(payload);
  if (!result.success) return null;
  const rows = result.data.data.viewer.accounts[0].daily;
  const byDate = new Map(
    rows.map((row) => [row.dimensions.date.replace(".000Z", "Z"), row]),
  );
  if (
    byDate.size !== rows.length ||
    [...byDate.keys()].some((date) => !dates.includes(date))
  )
    return null;
  return dates.map((date) => {
    const row = byDate.get(date);
    return { date, views: row?.count ?? 0, visits: row?.sum.visits ?? 0 };
  });
}

export const dimensions: TrafficDimension[] = [
  "requestPath",
  "refererHost",
  "countryName",
  "deviceType",
  "userAgentBrowser",
  "userAgentOS",
];
export function trafficPeriod(now: Date, range: TrafficRange) {
  const dates = trafficDates(now, range);
  const end = Math.floor(now.getTime() / 1000) * 1000;
  return {
    dates,
    start: range === "24h" ? end - 86400000 : Date.parse(dates[0]!),
    end,
  };
}

export function previousPeriod(now: Date, range: TrafficRange) {
  const shift = range === "24h" ? 1 : range === "7d" ? 7 : 30;
  return trafficPeriod(new Date(now.getTime() - shift * 86400000), range);
}

export function trafficTotals(days: { views: number; visits: number }[]) {
  const views = days.reduce((n, d) => n + d.views, 0);
  const visits = days.reduce((n, d) => n + d.visits, 0);
  return { views, visits, depth: visits ? views / visits : null };
}

export function relativeChange(value: number | null, prior: number | null) {
  if (value === null || prior === null || !prior) return null;
  return Math.round((100 * (value - prior)) / prior);
}

function dimensionLabel(key: TrafficDimension, raw: string) {
  if (key === "requestPath") return trafficPage(raw);
  if (key === "refererHost") {
    if (!raw) return "Direct";
    if (raw === trafficHost) return "Internal";
    return /^[a-z0-9.-]{1,120}$/i.test(raw) ? raw.toLowerCase() : "Other";
  }
  if (key === "countryName" && /^[A-Z]{2}$/.test(raw))
    return new Intl.DisplayNames(["en"], { type: "region" }).of(raw) ?? raw;
  return raw.slice(0, 60) || "Unknown";
}

const groups = z
  .array(
    z.object({
      dimensions: z.object({ label: z.string().nullable() }),
      count,
      sum: z.object({ visits: count }),
    }),
  )
  .max(100);
export function readTrafficReport(
  payload: unknown,
  dates: string[],
): TrafficReport {
  const days = parseTraffic(payload, dates);
  if (!days) return { status: "error" };
  const extra = z
    .object({
      data: z.object({
        viewer: z.object({ accounts: z.array(z.record(z.unknown())) }),
      }),
    })
    .parse(payload);
  const account = extra.data.viewer.accounts[0]!;
  const breakdowns: Partial<
    Record<TrafficDimension, ReturnType<typeof rankedCounts>>
  > = {};
  for (const key of dimensions) {
    const result = groups.safeParse(account[key]);
    if (!result.success) continue;
    breakdowns[key] = rankedCounts(
      result.data.map((row) => [
        dimensionLabel(key, row.dimensions.label ?? ""),
        key === "refererHost" ? row.sum.visits : row.count,
      ]),
    ).filter((row) => row.count > 0);
  }
  return { status: "ready", days, breakdowns };
}

export function trafficQuery(hourly: boolean, includeGroups = true) {
  const filter =
    "filter: {datetime_geq: $start, datetime_lt: $end, requestHost: $host}";
  const parts = includeGroups
    ? dimensions
        .map(
          (key) => `
      ${key}: rumPageloadEventsAdaptiveGroups(limit: 100, orderBy: [${key === "refererHost" ? "sum_visits_DESC" : "count_DESC"}], ${filter}) {
        dimensions { label: ${key} }
        count
        sum { visits }
      }`,
        )
        .join("\n")
    : "";
  return `query Traffic($account: String!, $host: String!, $start: Time!, $end: Time!) {
    viewer {
      accounts(filter: {accountTag: $account}) {
        daily: rumPageloadEventsAdaptiveGroups(limit: 30, ${filter}) {
          dimensions { ${hourly ? "date: datetimeHour" : "date"} }
          count
          sum { visits }
        }
        ${parts}
      }
    }
  }`;
}

export function formatTrafficChange(
  value: number | null,
  prior: number | null,
) {
  const delta = relativeChange(value, prior);
  if (delta === null)
    return prior === 0 && value ? "New activity" : "No baseline";
  if (delta === 0) return "No change";
  return (delta > 0 ? "+" : "") + trafficNumberFormat.format(delta) + "%";
}

/** Builds the traffic export, with the earlier period after the current one. */
export function buildTrafficCsv(
  days: readonly TrafficBucket[],
  previous: readonly TrafficBucket[] = [],
): string {
  const rows = (period: string, buckets: readonly TrafficBucket[]) =>
    buckets.map((day) => [period, day.date, day.views, day.visits].join(","));
  return [
    "Period,UTC,Page views,Visits",
    ...rows("Current", days),
    ...rows("Previous", previous),
  ].join("\r\n");
}

"use client";

import { useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import type { TrafficBucket } from "@gshl-types";
import {
  trafficTotals,
  relativeChange,
} from "@gshl-utils/features/web-traffic";

const format = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
function label(date: string) {
  return (
    dateFormat.format(new Date(date)) +
    (date.includes("T") ? " " + date.slice(11, 16) : "")
  );
}
function change(value: number | null, prior: number | null) {
  const delta = relativeChange(value, prior);
  if (delta === null)
    return prior === 0 && value ? "New activity" : "No baseline";
  if (delta === 0) return "No change";
  return (delta > 0 ? "+" : "") + format.format(delta) + "%";
}
function download(days: TrafficBucket[], previous?: TrafficBucket[]) {
  const lines = [
    "Period,UTC,Page views,Visits",
    ...days.map((d) => ["Current", d.date, d.views, d.visits].join(",")),
    ...(previous ?? []).map((d) =>
      ["Previous", d.date, d.views, d.visits].join(","),
    ),
  ];
  const url = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/csv" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "gshl-traffic-" + days[0]?.date.slice(0, 10) + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TrafficTrend({
  days,
  previous,
  hourly,
}: {
  days: TrafficBucket[];
  previous?: TrafficBucket[];
  hourly: boolean;
}) {
  const [metric, setMetric] = useState<"views" | "visits">("views");
  const [compare, setCompare] = useState(true);
  const current = trafficTotals(days);
  const past = previous ? trafficTotals(previous) : null;
  const points = days.map((d, i) => ({
    ...d,
    label: label(d.date),
    past: previous?.[i]?.[metric],
  }));
  const peak = points.reduce(
    (best, p) => (p[metric] > best[metric] ? p : best),
    points[0]!,
  );
  const title = metric === "views" ? "Page views" : "Visits";
  const show = previous && compare;
  return (
    <section className="min-w-0 space-y-4">
      <div className="grid grid-cols-2 border-y sm:grid-cols-4">
        {(["views", "visits", "depth"] as const).map((key, i) => (
          <div
            key={key}
            className={
              "py-3 " +
              (i === 1
                ? "border-l pl-4"
                : i === 2
                  ? "border-t sm:border-l sm:border-t-0 sm:pl-4"
                  : "")
            }
          >
            <div className="text-xs text-muted-foreground">
              {
                {
                  views: "Page views",
                  visits: "Visits",
                  depth: "Views per visit",
                }[key]
              }
            </div>
            <div className="my-1 text-2xl font-semibold tracking-tight">
              {current[key] === null ? "-" : format.format(current[key])}
            </div>
            <div className="text-xs text-muted-foreground">
              {past ? change(current[key], past[key]) : "No comparison"}
            </div>
          </div>
        ))}
        <div className="border-l border-t py-3 pl-4 sm:border-t-0">
          <div className="text-xs text-muted-foreground">
            Peak {hourly ? "hour" : "day"}
          </div>
          <div className="my-1 text-2xl font-semibold tracking-tight">
            {format.format(peak[metric])}
          </div>
          <div className="text-xs text-muted-foreground">
            {peak[metric] ? peak.label : "No activity"}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-md bg-slate-100 p-1">
          {(["views", "visits"] as const).map((key) => (
            <button
              key={key}
              aria-pressed={metric === key}
              onClick={() => setMetric(key)}
              className="h-8 rounded px-3 text-xs font-semibold aria-pressed:bg-white aria-pressed:shadow-sm"
            >
              {key === "views" ? "Page views" : "Visits"}
            </button>
          ))}
        </div>
        {previous && (
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs">
            <input
              className="size-4 accent-slate-800"
              type="checkbox"
              checked={compare}
              onChange={(e) => setCompare(e.target.checked)}
            />
            <span className="w-5 border-t-2 border-dashed border-slate-400" />
            Previous period
          </label>
        )}
      </div>
      {!current.views && !current.visits && (
        <p className="text-muted-foreground">
          No Cloudflare traffic recorded for this period.
        </p>
      )}
      <div className="h-52 min-w-0 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            accessibilityLayer
            data={points}
            margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              fontSize={11}
              tickMargin={9}
              minTickGap={24}
              interval="preserveStartEnd"
              tickFormatter={(v: string) => (hourly ? v.slice(-5) : v)}
            />
            <YAxis
              allowDecimals={false}
              width={38}
              tickLine={false}
              fontSize={11}
              axisLine={false}
              tickFormatter={(v: number) =>
                v >= 1000 ? v / 1000 + "k" : String(v)
              }
            />
            <Tooltip
              isAnimationActive={false}
              labelFormatter={(_, payload) => {
                const date = (
                  payload[0]?.payload as { date?: string } | undefined
                )?.date;
                return date ? label(date) + " UTC" : "";
              }}
            />
            <Area
              dataKey={metric}
              name={title}
              type="linear"
              stroke="#0f172a"
              fill="#cbd5e1"
              fillOpacity={0.4}
              strokeWidth={2.5}
              dot={days.length <= 7}
              isAnimationActive={false}
            />
            {show && (
              <Line
                dataKey="past"
                name="Previous"
                type="linear"
                dot={false}
                stroke="#64748b"
                strokeDasharray="5 4"
                strokeWidth={2}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-muted-foreground">
        {hourly ? "The first and last hours are partial." : "Today is partial."}{" "}
        {previous
          ? "Changes compare the same elapsed time " +
            (hourly ? "24 hours" : days.length + " days") +
            " earlier."
          : ""}{" "}
        Cloudflare may delay or sample counts.
      </p>
      <div className="flex items-start justify-between gap-3 border-y">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer py-3 font-semibold">
            {hourly ? "Hourly" : "Daily"} breakdown
          </summary>
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="text-left">UTC</th>
                <th>Views</th>
                <th>Visits</th>
                {show && <th>Prior {metric}</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr className="border-t" key={p.date}>
                  <th scope="row" className="py-2 text-left font-normal">
                    {p.label}
                  </th>
                  <td>{format.format(p.views)}</td>
                  <td>{format.format(p.visits)}</td>
                  {show && <td>{p.past}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <button
          onClick={() => download(days, previous)}
          className="flex h-11 items-center gap-1 text-xs font-medium"
        >
          <Download size={14} /> CSV
        </button>
      </div>
    </section>
  );
}

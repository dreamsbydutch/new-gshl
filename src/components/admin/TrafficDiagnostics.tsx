"use client";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { useState } from "react";
import type { VitalName } from "@gshl-types";
import {
  errorTimeline,
  vitalRating,
  rankedCounts,
} from "@gshl-utils/features/traffic-diagnostics";
import { HealthStateIcon } from "./HealthStateIcon";
import { TrafficBar } from "./TrafficBar";
import { TrafficBreakdown } from "./TrafficBreakdown";
import type {
  TrafficPerformanceProps,
  TrafficErrorsProps,
} from "@gshl-lib/types/admin-props";
import { formatVitalValue } from "@gshl-utils/features/traffic-diagnostics";
const labels = {
  Load: "Whole page loaded",
  TTFB: "Server's first byte (TTFB)",
  FCP: "First content visible (FCP)",
  LCP: "Main content visible (LCP)",
  CLS: "Layout shift score (CLS)",
  INP: "Response to a tap or click (INP)",
};
const ratings = {
  Good: "ok",
  "Needs improvement": "warning",
  Poor: "critical",
} as const;
const widths = {
  Small: "Under 640 px",
  Medium: "640 to 1,023 px",
  Large: "1,024 px and up",
};
export function TrafficPerformance({ data }: TrafficPerformanceProps) {
  const [group, setGroup] = useState("");
  const [metric, setMetric] = useState<VitalName>("LCP");
  const active = data.segments.find((s) => s.label === group);
  const vitals = active?.vitals ?? data.vitals;
  const selected = vitals.find((v) => v.name === metric) ?? vitals[0];
  if (!vitals.length) return <p>No performance measurements in this period.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Load and responsiveness</h3>
        <select
          className="h-10 max-w-full rounded-md border bg-white px-2"
          aria-label="Performance segment"
          value={active?.label ?? ""}
          onChange={(e) => setGroup(e.target.value)}
        >
          <option value="">All measurements</option>
          <optgroup label="Window width">
            {Object.entries(widths)
              .filter(([key]) => data.segments.some((s) => s.label === key))
              .map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
          </optgroup>
          <optgroup label="Landing page">
            {data.segments
              .filter((s) => !(s.label in widths))
              .map((s) => (
                <option key={s.label} value={s.label}>
                  {s.label}
                </option>
              ))}
          </optgroup>
        </select>
      </div>
      {selected?.history && (
        <section className="border-y py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium">P75 trend</h4>
            <select
              className="h-9 max-w-full rounded border bg-white px-2 text-xs"
              aria-label="Trend metric"
              value={selected.name}
              onChange={(e) => {
                const match = vitals.find((v) => v.name === e.target.value);
                if (match) setMetric(match.name);
              }}
            >
              {vitals.map((v) => (
                <option key={v.name} value={v.name}>
                  {labels[v.name]}
                </option>
              ))}
            </select>
          </div>
          <div className="my-3 h-44 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart accessibilityLayer data={selected.history}>
                <XAxis
                  dataKey="date"
                  fontSize={11}
                  tickLine={false}
                  minTickGap={18}
                  tickFormatter={(v: string) =>
                    v.includes("T") ? v.slice(11, 16) : v.slice(5)
                  }
                />
                <YAxis
                  width={56}
                  axisLine={false}
                  tickLine={false}
                  fontSize={10}
                  tickFormatter={(n: number) =>
                    formatVitalValue(selected.name, n)
                  }
                />
                <Tooltip
                  isAnimationActive={false}
                  formatter={(n) => formatVitalValue(selected.name, Number(n))}
                />
                <Bar
                  dataKey="p75"
                  name="P75"
                  fill="#475569"
                  maxBarSize={40}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details>
            <summary className="cursor-pointer py-1 text-xs font-medium">
              Measurements by time (UTC)
            </summary>
            <table className="w-full text-right text-xs">
              <thead>
                <tr>
                  <th className="text-left">UTC</th>
                  <th>P75</th>
                  <th>Samples</th>
                </tr>
              </thead>
              <tbody>
                {selected.history.map((row) => (
                  <tr key={row.date} className="border-t">
                    <td className="py-2 text-left">
                      {row.date.replace("T", " ").slice(0, 16)}
                    </td>
                    <td>
                      {row.p75 === null
                        ? "-"
                        : formatVitalValue(selected.name, row.p75)}
                    </td>
                    <td>{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      )}
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
        {vitals.map(({ name, p50, p75, p95, count }) => {
          const rating = vitalRating(name, p75);
          return (
            <section className="border-t pt-3" key={name}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-medium">
                  {labels[name]}
                  {rating && (
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      <HealthStateIcon state={ratings[rating]} label={rating} />
                    </span>
                  )}
                </h4>
                <span className="text-xs text-muted-foreground">
                  {count} {count === 1 ? "sample" : "samples"}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[p50, p75, p95].map((n, i) => (
                  <div key={i} className="min-w-0">
                    <div className="text-xs text-muted-foreground">
                      {["Median", "P75", "P95"][i]}
                    </div>
                    <strong className="my-1 block text-base">
                      {formatVitalValue(name, n)}
                    </strong>
                    <TrafficBar max={p95 || 1} value={n} />
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Ratings use P75. P75 and P95 show the values that 75% and 95% of samples
        stayed at or below. Lower is better. Bars compare values within each
        metric. Layout shift has no unit. Page filters use the original document
        load, including later interactions in that document.
      </p>
    </section>
  );
}
export function TrafficErrors({ data }: TrafficErrorsProps) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(10);
  const [period, setPeriod] = useState("");
  const matching = data.issues.filter((i) =>
    [i.category, i.page, i.operation, i.requestId, i.width, ...i.frames]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const timeline = errorTimeline(data.dates, matching);
  const issues = timeline.find((t) => t.date === period)?.items ?? matching;
  const peak = Math.max(1, ...timeline.map((t) => t.items.length));
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">
          {issues.length} of {data.issues.length} browser errors
        </h3>
        <input
          type="search"
          placeholder="Page, error or request ID"
          aria-label="Filter errors"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPeriod("");
            setLimit(10);
          }}
          className="h-10 w-full rounded-md border px-3 sm:w-72"
        />
      </div>
      {matching.length > 0 && timeline.length > 0 && (
        <section className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="font-medium" aria-live="polite">
              {period
                ? period.replace("T", " ").replace(":00Z", "") +
                  " UTC · " +
                  issues.length +
                  " errors"
                : "Errors over time · UTC"}
            </h4>
            {period && (
              <button
                className="min-h-10 underline"
                onClick={() => setPeriod("")}
              >
                Clear time filter
              </button>
            )}
          </div>
          <div className="flex gap-1 overflow-x-auto pb-2">
            {timeline.map(({ date, items }) => {
              const label = date.includes("T")
                ? date.slice(11, 16)
                : date.slice(5);
              return (
                <button
                  key={date}
                  disabled={!items.length}
                  aria-label={date + " UTC, " + items.length + " errors"}
                  aria-pressed={period === date}
                  onClick={() => {
                    setPeriod(period === date ? "" : date);
                    setLimit(10);
                  }}
                  className="flex min-w-10 flex-1 flex-col items-center rounded pt-1 disabled:text-muted-foreground aria-pressed:bg-slate-200"
                >
                  {items.length}
                  <svg
                    viewBox="0 0 20 60"
                    className="my-1 h-16 w-6"
                    aria-hidden="true"
                  >
                    <rect
                      x="0"
                      width="20"
                      y={60 - (items.length / peak) * 60}
                      height={(items.length / peak) * 60}
                      rx="2"
                      className="fill-slate-600"
                    />
                  </svg>
                  {label}
                </button>
              );
            })}
          </div>
          <p className="text-muted-foreground">
            Select a bar to filter the reports below.
          </p>
        </section>
      )}
      {issues.length ? (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <TrafficBreakdown
              title="Affected pages"
              unit="Errors"
              rows={rankedCounts(issues.map((i) => [i.page, 1]))}
            />
            <TrafficBreakdown
              title="Error types"
              unit="Errors"
              rows={rankedCounts(
                issues.map((i) => [
                  i.category + (i.operation ? " / " + i.operation : ""),
                  1,
                ]),
              )}
            />
          </div>
          <div>
            <h3 className="border-b pb-2 font-semibold">Most recent first</h3>
            {issues.slice(0, limit).map((i, index) => (
              <details
                key={i.at + "-" + index + "-" + i.requestId}
                className="border-b"
              >
                <summary className="cursor-pointer break-words py-3">
                  <strong>{i.category}</strong> {i.operation} {i.page}
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {new Date(i.at)
                      .toISOString()
                      .slice(0, 19)
                      .replace("T", " ")}{" "}
                    UTC {i.width && " / " + widths[i.width]}
                  </span>
                </summary>
                {i.requestId && (
                  <p className="mb-2 break-all">
                    Request ID <code>{i.requestId}</code>
                  </p>
                )}
                {i.frames.length ? (
                  <pre className="mb-3 overflow-auto bg-muted p-2 text-xs">
                    {i.frames.join("\n")}
                  </pre>
                ) : (
                  <p className="mb-3 text-xs">No stack locations recorded.</p>
                )}
              </details>
            ))}
            {limit < issues.length && (
              <button
                className="h-10 underline"
                onClick={() => setLimit(limit + 10)}
              >
                Show more errors
              </button>
            )}
          </div>
        </>
      ) : (
        <p>
          {query
            ? "No errors match this filter."
            : "No browser errors reported in this period."}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        These come from browsers on the live site. Failed Convex functions are
        under Functions. Search Convex logs by request ID for server details.
      </p>
    </section>
  );
}

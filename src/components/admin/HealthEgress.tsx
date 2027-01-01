"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HealthDashboard, UsageMeasure } from "@gshl-types";
import {
  monthlyPace,
  usageChart,
  USAGE_GROUP_KEYS,
  USAGE_GROUPS,
  USAGE_RANGE_LABELS,
  usageReason,
} from "@gshl-utils/features/health-dashboard";
import {
  formatBytes,
  USAGE_SOURCE_LABELS,
} from "@gshl-utils/features/health-usage";
import { HealthTable } from "./HealthTable";
import { HealthToggle } from "./HealthToggle";

const measures = {
  ioBytes: "Database reads and writes",
  egressBytes: "Data sent out",
};
const billed: Record<string, string> = {
  functionCalls: "Function calls",
  databaseIoGb: "Database reads and writes",
  dataEgressGb: "Data sent out",
  queryMutationComputeGbHours: "Query and mutation compute",
  actionComputeConvexGbHours: "Action compute",
  actionComputeNodeJsGbHours: "Node action compute",
};
const amount = (value: number, unit: string) =>
  unit === "GB"
    ? formatBytes(value * 1e9)
    : value.toLocaleString("en-CA", {
        maximumFractionDigits: value < 100 ? 2 : 0,
      });
const day = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const hour = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  hour: "numeric",
});

export function HealthEgress({ data }: { data: HealthDashboard }) {
  const [measure, setMeasure] = useState<UsageMeasure>("ioBytes");
  const { collector } = data.overview;
  const { usage, site, now } = data;
  const time = (start: number) =>
    usage?.hourly ? hour.format(start) : day.format(start);
  const points = usage ? usageChart(usage, measure) : [];
  const missed = usage?.points.reduce((sum, row) => sum + row.missedMs, 0) ?? 0;
  const rows = [...(usage?.rows ?? [])].sort((a, b) => b[measure] - a[measure]);
  const transfers = site?.requests;
  return (
    <div className="space-y-8">
      {!collector?.configured ? (
        <p className="rounded-md border p-4 leading-relaxed">
          Convex usage needs a read-only metrics key. Create a deploy key
          limited to viewing logs and usage, then save it in Convex as
          GSHL_CONVEX_METRICS_KEY. The steps are in docs/OPERATIONS.md.
        </p>
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Convex data by source</h3>
            <HealthToggle
              label="Measure"
              value={measure}
              onChange={setMeasure}
              options={[
                ["ioBytes", measures.ioBytes],
                ["egressBytes", measures.egressBytes],
              ]}
            />
          </div>
          {usage && (
            <p className="max-w-3xl leading-relaxed">
              {usageReason(usage, measure) ??
                "Nothing has been recorded in this period."}
            </p>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {USAGE_GROUP_KEYS.map((key) => (
              <span key={key} className="flex items-center gap-1.5">
                <svg width="10" height="10" aria-hidden="true">
                  <rect
                    width="10"
                    height="10"
                    rx="2"
                    fill={USAGE_GROUPS[key].color}
                  />
                </svg>
                {USAGE_GROUPS[key].label}
              </span>
            ))}
          </div>
          <div className="h-56 min-w-0 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                accessibilityLayer
                data={points}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="start"
                  tickFormatter={time}
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                  minTickGap={24}
                />
                <YAxis
                  width={56}
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                  tickFormatter={formatBytes}
                />
                <Tooltip
                  isAnimationActive={false}
                  cursor={{ fill: "#f1f5f9" }}
                  labelFormatter={(value) => time(Number(value))}
                  formatter={(value) => formatBytes(Number(value))}
                  labelStyle={{ color: "#0f172a" }}
                  itemStyle={{ color: "#334155" }}
                />
                {USAGE_GROUP_KEYS.map((key) => (
                  <Bar
                    key={key}
                    dataKey={key}
                    name={USAGE_GROUPS[key].label}
                    stackId="source"
                    fill={USAGE_GROUPS[key].color}
                    stroke="#ffffff"
                    strokeWidth={1}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          {missed > 60_000 && (
            <p className="text-xs text-muted-foreground">
              About {Math.round(missed / 60_000)} minutes of calls are missing.
              Convex keeps its latest 1,000 executions, and busy periods can
              pass that between readings. The billed totals below are complete.
            </p>
          )}
          <details>
            <summary className="cursor-pointer py-1 text-xs font-medium">
              {usage?.hourly ? "Hourly" : "Daily"} amounts
            </summary>
            <HealthTable
              title={measures[measure]}
              head={[
                "Time",
                ...USAGE_GROUP_KEYS.map((key) => USAGE_GROUPS[key].label),
              ]}
              rows={[...points].reverse().map((point) => ({
                key: String(point.start),
                cells: [
                  time(point.start),
                  ...USAGE_GROUP_KEYS.map((key) => formatBytes(point[key])),
                ],
              }))}
              limit={31}
              empty="Nothing recorded."
            />
          </details>
        </section>
      )}
      {collector?.configured && (
        <HealthTable
          title="What is using it"
          note="Cached calls cost no database reads."
          head={["Function", "Total", "Calls", "Per call", "Cached"]}
          rows={rows.map((row) => ({
            key: row.source + row.fn,
            cells: [
              <span key="fn">
                {row.fn}
                <span className="block text-muted-foreground">
                  {USAGE_SOURCE_LABELS[row.source]}
                </span>
              </span>,
              formatBytes(row[measure]),
              row.calls.toLocaleString("en-CA"),
              formatBytes(row[measure] / row.calls),
              `${Math.round((row.cached / row.calls) * 100)}%`,
            ],
          }))}
          empty="Nothing has been recorded in this period."
        />
      )}
      <div className="grid gap-8 lg:grid-cols-2">
        {collector?.billed && (
          <HealthTable
            title="Convex bill this month"
            note={
              collector.billed.complete
                ? "Convex's own totals, in UTC days."
                : "Convex is still filling in these totals."
            }
            head={["Measure", "Today", "This month", "On pace for"]}
            rows={collector.billed.metrics
              .filter((metric) => billed[metric.key] && metric.month)
              .map((metric) => {
                const pace = monthlyPace(metric.month, now);
                return {
                  key: metric.key,
                  cells: [
                    billed[metric.key],
                    amount(metric.day, metric.unit),
                    amount(metric.month, metric.unit),
                    pace === null ? "-" : amount(pace, metric.unit),
                  ],
                };
              })}
            empty="No billed use yet this month."
          />
        )}
        <HealthTable
          title={`Website transfers, ${USAGE_RANGE_LABELS[data.range]}`}
          note={`Measured in visitors' browsers, so it leaves out blocked trackers and tabs that never closed. Images from other sites are not ours and are not counted.${transfers?.status === "ready" && transfers.limited ? " Only the latest 5,000 reports are included, so the real totals are higher." : ""}`}
          head={["Route", "Total", "Requests", "Per request"]}
          rows={(transfers?.status === "ready" ? transfers.rows : []).map(
            (row) => ({
              key: row.route,
              cells: [
                row.route,
                formatBytes(row.bytes),
                row.count.toLocaleString("en-CA"),
                formatBytes(row.bytes / row.count),
              ],
            }),
          )}
          empty={
            transfers?.status === "unconfigured"
              ? "PostHog is not set up here."
              : transfers?.status === "error"
                ? "PostHog could not be read. Check now to retry."
                : transfers
                  ? "No visits recorded yet."
                  : "Loading..."
          }
        />
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import type { HealthDashboard, UsageRow } from "@gshl-types";
import {
  formatMs,
  timeAgo,
  USAGE_RANGE_LABELS,
} from "@gshl-utils/features/health-dashboard";
import {
  latencyBound,
  USAGE_SOURCE_LABELS,
} from "@gshl-utils/features/health-usage";
import { HealthStateIcon } from "./HealthStateIcon";
import { HealthTable } from "./HealthTable";
import { HealthToggle } from "./HealthToggle";

const orders = {
  errors: (row: UsageRow) => row.errors,
  slow: (row: UsageRow) => row.ms / row.calls,
  calls: (row: UsageRow) => row.calls,
};
const cronStates = {
  ok: ["ok", "On time"],
  late: ["critical", "Late"],
  failing: ["critical", "Failed"],
  unknown: ["unknown", "Not seen yet"],
} as const;
const bound = (row: UsageRow) => {
  const value = latencyBound(row);
  return value === null
    ? "-"
    : value === Infinity
      ? "Over 5 s"
      : `Under ${formatMs(value)}`;
};

export function HealthFunctions({ data }: { data: HealthDashboard }) {
  const [order, setOrder] = useState<keyof typeof orders>("errors");
  const { worker, collector, jobs } = data.overview;
  const rows = [...(data.usage?.rows ?? [])]
    .filter((row) => order !== "errors" || row.errors)
    .sort((a, b) => orders[order](b) - orders[order](a));
  return (
    <div className="space-y-8">
      <section>
        <h3 className="border-b pb-2 font-semibold">Stat worker</h3>
        {worker ? (
          <dl className="grid grid-cols-2 gap-3 py-3 text-xs sm:grid-cols-4">
            {[
              ["Last report", timeAgo(worker.at, data.now)],
              [
                "Result",
                { running: "Running", success: "Succeeded", failed: "Failed" }[
                  worker.status
                ],
              ],
              ["Last success", timeAgo(worker.okAt, data.now)],
              ["NHL games live", worker.liveGames ? "Yes" : "No"],
            ].map(([name, value]) => (
              <div key={name}>
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="mt-0.5 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="py-3 text-xs leading-relaxed text-muted-foreground">
            The program on the operator PC that loads Yahoo rosters and NHL
            stats has not reported yet. It starts reporting once its copy is
            updated.
          </p>
        )}
        {worker?.error && (
          <p className="break-words border-l-2 border-red-600 pl-3 text-xs">
            {worker.error}
          </p>
        )}
      </section>
      <HealthTable
        title="Cron jobs, last 24 hours"
        head={["Job", "Runs", "Failed", "Average", "Last run", "Status"]}
        rows={data.crons.map((cron) => {
          const [state, label] = cronStates[cron.state];
          return {
            key: cron.fn,
            cells: [
              <span key="job">
                {cron.label}
                <span className="block text-muted-foreground">
                  {cron.error ?? cron.schedule}
                </span>
              </span>,
              cron.runs.toLocaleString("en-CA"),
              cron.errors,
              formatMs(cron.averageMs),
              cron.lastAt ? timeAgo(cron.lastAt, data.now) : "-",
              <HealthStateIcon key="state" state={state} label={label} />,
            ],
          };
        })}
        limit={20}
        empty="No cron jobs are registered."
      />
      {collector?.configured && (
        <section className="space-y-3">
          <HealthToggle
            label="Sort functions by"
            value={order}
            onChange={setOrder}
            options={[
              ["errors", "Failures"],
              ["slow", "Slowest"],
              ["calls", "Most called"],
            ]}
          />
          <HealthTable
            title={`Convex functions, ${USAGE_RANGE_LABELS[data.range]}`}
            head={["Function", "Calls", "Failed", "Average", "95% of calls"]}
            rows={rows.map((row) => ({
              key: row.source + row.fn,
              cells: [
                <span key="fn">
                  {row.fn}
                  <span className="block text-muted-foreground">
                    {order === "errors" && row.lastError
                      ? row.lastError
                      : USAGE_SOURCE_LABELS[row.source]}
                  </span>
                </span>,
                row.calls.toLocaleString("en-CA"),
                row.errors,
                formatMs(row.ms / row.calls),
                bound(row),
              ],
            }))}
            empty={
              order === "errors"
                ? "No function failures in this period."
                : "No calls recorded in this period."
            }
          />
        </section>
      )}
      {jobs.failed.length > 0 && (
        <HealthTable
          title="Admin jobs that failed"
          head={["Job", "When"]}
          rows={jobs.failed.map((job) => ({
            key: job.name + job.at,
            cells: [
              <span key="job">
                {job.name}
                <span className="block text-muted-foreground">{job.error}</span>
              </span>,
              timeAgo(job.at, data.now),
            ],
          }))}
          empty=""
        />
      )}
    </div>
  );
}

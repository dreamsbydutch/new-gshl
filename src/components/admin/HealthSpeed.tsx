import type { HealthDashboard, VitalName } from "@gshl-types";
import {
  formatMs,
  USAGE_RANGE_LABELS,
} from "@gshl-utils/features/health-dashboard";
import { latencyBound } from "@gshl-utils/features/health-usage";
import { isApiRoute } from "@gshl-utils/features/request-timings";
import { vitalRating } from "@gshl-utils/features/traffic-diagnostics";
import { HealthStateIcon } from "./HealthStateIcon";
import { HealthTable } from "./HealthTable";

const vitals: Record<VitalName, string> = {
  LCP: "Main content visible",
  INP: "Response to a tap or click",
  CLS: "Layout shift score",
  TTFB: "Server's first byte",
  FCP: "First content visible",
  Load: "Whole page loaded",
};
const order = Object.keys(vitals) as VitalName[];
const ratings = {
  Good: "ok",
  "Needs improvement": "warning",
  Poor: "critical",
} as const;
const vital = (name: VitalName, value: number) =>
  name === "CLS" ? value.toFixed(3) : formatMs(value);

export function HealthSpeed({ data }: { data: HealthDashboard }) {
  const { site, probes, usage } = data;
  const diagnostics = site?.diagnostics;
  const measured =
    diagnostics?.status === "ready"
      ? order.flatMap(
          (name) => diagnostics.vitals.find((row) => row.name === name) ?? [],
        )
      : [];
  const requests =
    site?.requests.status === "ready"
      ? site.requests.rows.filter((row) => isApiRoute(row.route))
      : [];
  const errors = diagnostics?.status === "ready" ? diagnostics.issues : [];
  const queries = (usage?.rows ?? [])
    .filter((row) => row.source === "browser")
    .sort((a, b) => b.ms / b.calls - a.ms / a.calls);
  const none =
    diagnostics?.status === "unconfigured"
      ? "PostHog is not set up here."
      : diagnostics?.status === "error"
        ? "PostHog could not be read. Check now to retry."
        : "No visits recorded in the last 24 hours.";
  return (
    <div className="space-y-8">
      <div className="grid gap-8 lg:grid-cols-2">
        <HealthTable
          title="Page speed, last 24 hours"
          note="P75 means three quarters of visits were at least this fast."
          head={["Measure", "Typical", "P75", "P95", "Rating"]}
          rows={measured.map((row) => {
            const rating = vitalRating(row.name, row.p75);
            return {
              key: row.name,
              cells: [
                vitals[row.name],
                vital(row.name, row.p50),
                vital(row.name, row.p75),
                vital(row.name, row.p95),
                rating ? (
                  <HealthStateIcon
                    key="rating"
                    state={ratings[rating]}
                    label={rating}
                  />
                ) : (
                  "-"
                ),
              ],
            };
          })}
          empty={none}
        />
        <HealthTable
          title="APIs right now"
          note="One request to each, sent from this browser when you opened the page or pressed Check now."
          head={["API", "Time", "Status"]}
          rows={(probes ?? []).map((probe) => ({
            key: probe.route,
            cells: [
              <span key="api">
                {probe.label}
                <span className="block text-muted-foreground">
                  {probe.route}
                </span>
              </span>,
              formatMs(probe.ms),
              <HealthStateIcon
                key="state"
                state={probe.ok ? "ok" : "critical"}
                label={
                  probe.ok
                    ? "Working"
                    : probe.status
                      ? `HTTP ${probe.status}`
                      : "No answer"
                }
              />,
            ],
          }))}
          empty="Checking..."
        />
      </div>
      <HealthTable
        title="Site API, last 24 hours"
        head={["Route", "Requests", "Failed", "Average", "Slowest"]}
        rows={[...requests]
          .sort((a, b) => b.ms / b.count - a.ms / a.count)
          .map((row) => ({
            key: row.route,
            cells: [
              row.route,
              row.count.toLocaleString("en-CA"),
              row.failed,
              formatMs(row.ms / row.count),
              formatMs(row.slowest),
            ],
          }))}
        empty={none}
      />
      {data.overview.collector?.configured && (
        <HealthTable
          title={`Slowest Convex calls from browsers, ${USAGE_RANGE_LABELS[data.range]}`}
          note="Time spent inside Convex. The network adds to what a visitor waits."
          head={["Function", "Calls", "Average", "95% of calls", "Slowest"]}
          rows={queries.map((row) => {
            const bound = latencyBound(row);
            return {
              key: row.fn,
              cells: [
                <span key="fn">{row.fn}</span>,
                row.calls.toLocaleString("en-CA"),
                formatMs(row.ms / row.calls),
                bound === Infinity ? "Over 5 s" : `Under ${formatMs(bound)}`,
                formatMs(row.maxMs),
              ],
            };
          })}
          empty="No calls recorded in this period."
        />
      )}
      <p className="text-xs text-muted-foreground">
        {diagnostics?.status === "ready"
          ? `${errors.length.toLocaleString("en-CA")} browser ${errors.length === 1 ? "error" : "errors"} in the last 24 hours. `
          : ""}
        Trends and error details are under Web traffic.
      </p>
    </div>
  );
}

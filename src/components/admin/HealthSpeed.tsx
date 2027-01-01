import {
  formatMs,
  USAGE_RANGE_LABELS,
} from "@gshl-utils/features/health-dashboard";
import { latencyBound } from "@gshl-utils/features/health-usage";
import { isApiRoute } from "@gshl-utils/features/request-timings";
import { HealthStateIcon } from "./HealthStateIcon";
import { HealthTable } from "./HealthTable";
import { TrafficPerformance } from "./TrafficDiagnostics";
import type { HealthSpeedProps } from "@gshl-lib/types/admin-props";

export function HealthSpeed({ data }: HealthSpeedProps) {
  const { site, probes, usage } = data;
  const diagnostics = site?.diagnostics;
  const requests =
    site?.requests.status === "ready"
      ? site.requests.rows.filter((row) => isApiRoute(row.route))
      : [];
  const queries = (usage?.rows ?? [])
    .filter((row) => row.source === "browser")
    .sort((a, b) => b.ms / b.calls - a.ms / a.calls);
  return (
    <div className="space-y-8">
      {diagnostics?.status === "ready" && (
        <TrafficPerformance key={data.range} data={diagnostics} />
      )}
      <div className="grid gap-8 lg:grid-cols-2">
        {site && (
          <HealthTable
            title={`Site API, ${USAGE_RANGE_LABELS[data.range]}`}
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
            empty={
              site.requests.status === "ready"
                ? "No visitor requests recorded in this period."
                : "No browser measurements."
            }
          />
        )}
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
    </div>
  );
}

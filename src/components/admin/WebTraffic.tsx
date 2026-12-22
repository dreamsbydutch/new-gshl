"use client";

import { useState } from "react";
import { RefreshCw, ArrowUpRight } from "lucide-react";
import { useWebTraffic } from "@gshl-hooks/main/useWebTraffic";
import { trafficHost, trafficTotals } from "@gshl-utils/features/web-traffic";
import { TrafficTrend } from "./TrafficTrend";
import { TrafficBreakdown } from "./TrafficBreakdown";
import { TrafficPerformance, TrafficErrors } from "./TrafficDiagnostics";

const tabs = [
  "Overview",
  "Audience",
  "Behavior",
  "Performance",
  "Errors",
] as const;
const updated = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
function duration(seconds: number) {
  return seconds >= 3600
    ? (seconds / 3600).toFixed(1) + " hr"
    : seconds >= 60
      ? Math.floor(seconds / 60) + "m " + (seconds % 60) + "s"
      : seconds + "s";
}
export function WebTraffic() {
  const { report, refresh, range, selectRange } = useWebTraffic();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Overview");
  const traffic = report?.traffic;
  const data = report?.diagnostics;
  const groups = traffic?.status === "ready" ? traffic.breakdowns : undefined;
  const showTraffic = tab === "Overview" || tab === "Audience";
  const totals =
    traffic?.status === "ready" ? trafficTotals(traffic.days) : null;
  const ready = data?.status === "ready" ? data : undefined;
  const lcp = ready?.vitals.find((v) => v.name === "LCP");
  const seconds = ready?.pages.reduce((n, p) => n + p.seconds, 0) ?? 0;
  return (
    <section
      className="mx-auto min-w-0 max-w-6xl space-y-5 text-sm tabular-nums"
      aria-labelledby="traffic-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="traffic-title"
            className="text-xl font-semibold tracking-tight"
          >
            Web traffic
          </h2>
          <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            <span>{trafficHost}</span>
            {report?.updatedAt && (
              <span>Updated {updated.format(report.updatedAt)} UTC</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div
            className="flex rounded-md border p-0.5"
            role="group"
            aria-label="Reporting period"
          >
            {(["24h", "7d", "30d"] as const).map((r) => (
              <button
                className="h-9 rounded px-3 font-medium aria-pressed:bg-slate-900 aria-pressed:text-white"
                key={r}
                aria-pressed={range === r}
                onClick={() => selectRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            className="flex h-10 items-center gap-2 rounded-md border px-3 hover:bg-muted disabled:opacity-50"
            disabled={!report}
            onClick={refresh}
          >
            <RefreshCw
              size={14}
              className={!report ? "motion-safe:animate-spin" : ""}
            />
            Refresh
          </button>
        </div>
      </header>
      <div
        className="flex flex-wrap gap-x-4 border-b sm:gap-x-7"
        aria-label="Report section"
        role="group"
      >
        {tabs.map((t) => (
          <button
            key={t}
            className="h-10 border-b-2 border-transparent text-xs text-muted-foreground aria-pressed:border-slate-900 aria-pressed:font-semibold aria-pressed:text-foreground sm:text-sm"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
          >
            {t}
          </button>
        ))}
      </div>
      <div
        role="status"
        className="space-y-2 text-xs text-muted-foreground empty:hidden"
      >
        {!report && (
          <div className="flex h-44 items-center justify-center bg-slate-50">
            Loading reports...
          </div>
        )}
        {showTraffic && traffic?.status === "error" && (
          <p>
            {traffic.reason === "access"
              ? "Cloudflare denied access. Check the production API token and account permissions."
              : traffic.reason === "rate"
                ? "Cloudflare rate limit reached. Try again in a few minutes."
                : traffic.reason === "query"
                  ? "Cloudflare did not return a valid report. Check the account and selected date range."
                  : traffic.reason === "network"
                    ? "Could not reach Cloudflare. Refresh to retry."
                    : "Could not load the dashboard. Check your sign-in and refresh."}
          </p>
        )}
        {showTraffic && traffic?.status === "unconfigured" && (
          <p>Cloudflare Web Analytics is not configured for GSHL.</p>
        )}
        {data?.status === "error" && (
          <p>
            Could not load PostHog diagnostics. Check the project and Query Read
            permission.
          </p>
        )}
        {data?.status === "unconfigured" && (
          <p>Set up PostHog to see browser diagnostics.</p>
        )}
        {data?.status === "ready" && data.limited && (
          <p>
            Showing up to the latest 2,000 measurement reports and 500 errors.
          </p>
        )}
      </div>
      {tab === "Overview" && (
        <>
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]">
            {traffic?.status === "ready" && (
              <TrafficTrend
                days={traffic.days}
                previous={report?.previous}
                hourly={range === "24h"}
              />
            )}
            <aside className="min-w-0 lg:border-l lg:pl-6">
              <h3 className="border-b pb-2 font-semibold">At a glance</h3>
              {(
                [
                  ["Audience", "Top device", groups?.deviceType?.[0]?.label],
                  ["Audience", "Top country", groups?.countryName?.[0]?.label],
                  [
                    "Behavior",
                    "Visible time",
                    seconds ? duration(seconds) : undefined,
                  ],
                  ["Performance", "Page loads", ready?.loads.toLocaleString()],
                  [
                    "Performance",
                    "Largest paint (P75)",
                    lcp ? (lcp.p75 / 1000).toFixed(2) + " s" : undefined,
                  ],
                  [
                    "Errors",
                    "Browser errors",
                    ready?.issues.length.toLocaleString(),
                  ],
                ] as const
              ).map(([target, title, value]) => (
                <button
                  key={title}
                  onClick={() => setTab(target)}
                  className="flex min-h-12 w-full items-center gap-2 border-b py-2 text-left hover:bg-muted"
                >
                  <span className="flex-1 text-xs text-muted-foreground">
                    {title}
                  </span>
                  <strong className="max-w-[55%] break-words text-right font-semibold">
                    {value ?? "-"}
                  </strong>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              ))}
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Cloudflare counts views and visits. PostHog measures document
                loads, page use and browser health. A single visit may include
                multiple views.
              </p>
            </aside>
          </div>
          {groups && (
            <div className="grid gap-6 md:grid-cols-2">
              <TrafficBreakdown
                title="Top pages"
                rows={groups.requestPath}
                total={totals?.views}
              />
              <TrafficBreakdown
                title="Referring sites"
                unit="Visits"
                rows={groups.refererHost}
                total={totals?.visits}
              />
            </div>
          )}
        </>
      )}
      {tab === "Audience" && report && (
        <>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {groups && (
              <>
                <TrafficBreakdown
                  title="Countries"
                  rows={groups.countryName}
                  total={totals?.views}
                />
                <TrafficBreakdown
                  title="Devices"
                  rows={groups.deviceType}
                  total={totals?.views}
                />
                <TrafficBreakdown
                  title="Browsers"
                  rows={groups.userAgentBrowser}
                  total={totals?.views}
                />
                <TrafficBreakdown
                  title="Operating systems"
                  rows={groups.userAgentOS}
                  total={totals?.views}
                />
              </>
            )}
            {ready && (
              <>
                <TrafficBreakdown
                  title="Screen resolution"
                  unit="Loads"
                  rows={ready.screens}
                />
                <TrafficBreakdown
                  title="Viewport"
                  unit="Loads"
                  rows={ready.viewports}
                />
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Screen and window sizes use CSS pixels at load. Cloudflare lists
            include up to 100 groups and may be sampled.
          </p>
        </>
      )}
      {tab === "Behavior" && ready && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              <h3 className="font-semibold">Visible time by page</h3>
              {ready.pages.length ? (
                <table className="mt-3 w-full text-right text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="pb-2 text-left">Page</th>
                      <th>Spans</th>
                      <th>Total</th>
                      <th>Average</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ready.pages.map((p) => (
                      <tr key={p.label} className="border-b">
                        <th
                          scope="row"
                          className="max-w-28 break-words py-3 text-left font-medium"
                        >
                          {p.label}
                        </th>
                        <td>{p.views}</td>
                        <td>{duration(p.seconds)}</td>
                        <td>{duration(Math.round(p.seconds / p.views))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-3 text-muted-foreground">
                  No completed viewing spans yet.
                </p>
              )}
            </section>
            <TrafficBreakdown
              title="Where visitors went next"
              unit="Moves"
              rows={ready.transitions}
            />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            A span ends when the page changes or the tab becomes hidden. Each
            span counts up to 30 minutes of visible time, including idle time.
            Transitions describe movement between sections within one document.
            Only completed batches received during the selected period are
            included.
          </p>
        </>
      )}
      {tab === "Performance" && ready && (
        <TrafficPerformance key={range} data={ready} />
      )}
      {tab === "Errors" && ready && <TrafficErrors key={range} data={ready} />}
    </section>
  );
}

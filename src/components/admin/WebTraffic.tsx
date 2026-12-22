"use client";

import { useState } from "react";
import { useWebTraffic } from "@gshl-hooks/main/useWebTraffic";
import { trafficHost } from "@gshl-utils/features/web-traffic";
import { rankedCounts } from "@gshl-utils/features/traffic-diagnostics";
import type { TrafficList, Diagnostics } from "@gshl-types";
import { TrafficTrend } from "./TrafficTrend";

const tabs = ["Overview", "Audience", "Performance", "Errors"] as const;
const labels = {
  Load: "Page load",
  TTFB: "First byte",
  FCP: "First contentful paint",
  LCP: "Largest contentful paint",
  CLS: "Cumulative layout shift",
  INP: "Interaction to next paint",
};
const format = new Intl.NumberFormat("en-CA");
function Breakdown({
  title,
  rows,
  unit = "Views",
}: {
  title: string;
  rows: TrafficList | undefined;
  unit?: string;
}) {
  const max = rows?.[0]?.count ?? 1;
  return (
    <section className="min-w-0">
      <h3 className="flex justify-between border-b py-2 font-semibold">
        {title}
        <span className="text-xs font-normal text-muted-foreground">
          {unit}
        </span>
      </h3>
      {!rows?.length ? (
        <p className="py-3 text-muted-foreground">
          {rows ? "No data in this period." : "Breakdown unavailable."}
        </p>
      ) : (
        <ol>
          {rows.map(({ label, count }) => (
            <li
              key={label}
              className="relative flex items-center justify-between gap-3 border-b py-2"
            >
              <progress
                aria-hidden="true"
                value={count}
                max={max}
                className="absolute inset-0 h-full w-full appearance-none opacity-10 [&::-moz-progress-bar]:bg-slate-500 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-slate-500"
              />
              <span className="break-all">{label}</span>
              <span>{format.format(count)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
function Errors({ data }: { data: Extract<Diagnostics, { status: "ready" }> }) {
  const rows = rankedCounts(
    data.issues.map((issue) => [
      issue.category + (issue.operation ? " / " + issue.operation : ""),
      1,
    ]),
  );
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Browser reports only. Search Convex logs by request ID for server
        details.
      </p>
      <Breakdown title="Errors by type" rows={rows} unit="Occurrences" />
      {data.issues.length > 0 && (
        <section>
          <h3 className="border-b pb-2 font-semibold">
            Recent errors ({data.issues.length})
          </h3>
          {data.issues.map((issue, index) => (
            <details key={issue.at + "-" + index} className="border-b py-2">
              <summary className="cursor-pointer break-words">
                {issue.category} {issue.operation}{" "}
                <span className="text-muted-foreground">{issue.page}</span>
                <time className="block text-xs text-muted-foreground">
                  {new Date(issue.at)
                    .toISOString()
                    .slice(0, 19)
                    .replace("T", " ")}{" "}
                  UTC
                </time>
              </summary>
              {issue.requestId && (
                <p className="mt-2 break-all">
                  Request ID <code>{issue.requestId}</code>
                </p>
              )}
              {issue.frames.length ? (
                <pre className="mt-2 overflow-auto bg-muted p-2 text-xs">
                  {issue.frames.join("\n")}
                </pre>
              ) : (
                <p className="mt-2 text-xs">No stack locations reported.</p>
              )}
            </details>
          ))}
        </section>
      )}
    </>
  );
}

export function WebTraffic() {
  const { report, refresh, range, selectRange } = useWebTraffic();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Overview");
  const traffic = report?.traffic;
  const data = report?.diagnostics;
  const groups = traffic?.status === "ready" ? traffic.breakdowns : undefined;
  const showTraffic = tab === "Overview" || tab === "Audience";
  return (
    <section
      aria-labelledby="traffic-title"
      className="mx-auto max-w-3xl space-y-4 text-sm tabular-nums"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="traffic-title" className="text-lg font-semibold">
            Web traffic
          </h2>
          <p className="text-xs text-muted-foreground">
            {trafficHost} &middot; UTC
          </p>
        </div>
        <div className="flex items-center gap-1">
          {(["24h", "7d", "30d"] as const).map((value) => (
            <button
              key={value}
              aria-pressed={range === value}
              onClick={() => selectRange(value)}
              className="h-9 rounded-md px-3 aria-pressed:bg-slate-800 aria-pressed:text-white"
            >
              {value}
            </button>
          ))}
          <button
            className="h-9 rounded-md border px-3 disabled:opacity-50"
            onClick={refresh}
            disabled={!report}
          >
            Refresh
          </button>
        </div>
      </div>
      <div
        className="flex gap-4 overflow-x-auto border-b"
        role="group"
        aria-label="Traffic reports"
      >
        {tabs.map((name) => (
          <button
            key={name}
            className="h-9 border-b-2 border-transparent text-muted-foreground aria-pressed:border-current aria-pressed:font-semibold aria-pressed:text-foreground"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="status" className="text-muted-foreground empty:hidden">
        {!report && "Loading traffic..."}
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
        {tab !== "Overview" && data?.status === "error" && (
          <p>
            Could not load PostHog diagnostics. Check the project and Query Read
            permission.
          </p>
        )}
        {tab !== "Overview" && data?.status === "unconfigured" && (
          <p>Set up PostHog to see browser diagnostics.</p>
        )}
        {tab !== "Overview" && data?.status === "ready" && data.limited && (
          <p>
            Showing up to the latest 2,000 measurement reports and 500 errors.
          </p>
        )}
      </div>
      {tab === "Overview" && traffic?.status === "ready" && (
        <>
          <TrafficTrend days={traffic.days} hourly={range === "24h"} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Breakdown
              title="Top pages"
              rows={traffic.breakdowns.requestPath}
            />
            <Breakdown
              title="Referring sites"
              rows={traffic.breakdowns.refererHost}
              unit="Visits"
            />
          </div>
        </>
      )}
      {tab === "Audience" && (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            {groups && (
              <>
                <Breakdown title="Countries" rows={groups.countryName} />
                <Breakdown title="Devices" rows={groups.deviceType} />
                <Breakdown title="Browsers" rows={groups.userAgentBrowser} />
                <Breakdown
                  title="Operating systems"
                  rows={groups.userAgentOS}
                />
              </>
            )}
            {data?.status === "ready" && (
              <>
                <Breakdown
                  title="Screen resolution"
                  unit="Loads"
                  rows={data.screens}
                />
                <Breakdown
                  title="Viewport"
                  rows={data.viewports}
                  unit="Loads"
                />
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Top ten per category. Sizes are measured in CSS pixels on document
            load. In-app navigation counts toward Cloudflare views.
          </p>
        </>
      )}
      {tab === "Performance" &&
        data?.status === "ready" &&
        (data.vitals.length ? (
          <>
            <table className="w-full text-right">
              <thead>
                <tr className="border-b">
                  <th className="py-2 text-left">Metric</th>
                  <th>75th percentile</th>
                  <th>Samples</th>
                </tr>
              </thead>
              <tbody>
                {data.vitals.map(({ name, p75, count }) => (
                  <tr key={name} className="border-b">
                    <th scope="row" className="py-3 text-left font-normal">
                      {labels[name]}{" "}
                      <span className="text-xs text-muted-foreground">
                        {name === "Load" ? "" : name}
                      </span>
                    </th>
                    <td>
                      {name === "CLS"
                        ? p75.toFixed(3)
                        : format.format(Math.round(p75)) + " ms"}
                    </td>
                    <td>{format.format(count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              75% of measurements were at or below each value. Lower is better.
              Browser support and interactions affect sample counts.
            </p>
          </>
        ) : (
          <p>No performance measurements in this period.</p>
        ))}
      {tab === "Errors" && data?.status === "ready" && <Errors data={data} />}
    </section>
  );
}

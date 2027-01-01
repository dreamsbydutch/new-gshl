"use client";

import { useState } from "react";
import type { TrafficDashboard } from "@gshl-types";
import { trafficNotice } from "@gshl-utils/features/health-dashboard";
import { trafficTotals } from "@gshl-utils/features/web-traffic";
import { HealthToggle } from "./HealthToggle";
import { TrafficActivity, TrafficPaths } from "./TrafficActivity";
import { TrafficAudience } from "./TrafficAudience";
import { TrafficBreakdown } from "./TrafficBreakdown";
import { TrafficTrend } from "./TrafficTrend";

const views = [
  ["visits", "Visits"],
  ["audience", "Audience"],
  ["behavior", "Behavior"],
] as const;

export function HealthVisitors({
  site,
  hourly,
}: {
  site: TrafficDashboard;
  hourly: boolean;
}) {
  const [view, setView] = useState<(typeof views)[number][0]>("visits");
  const traffic = site.traffic.status === "ready" ? site.traffic : null;
  const measured =
    site.diagnostics.status === "ready" ? site.diagnostics : null;
  const totals = traffic ? trafficTotals(traffic.days) : null;
  const notice = trafficNotice(site);
  return (
    <div className="space-y-5">
      <HealthToggle
        label="Visitor report"
        value={view}
        onChange={setView}
        options={views}
      />
      {notice && view !== "behavior" && (
        <p className="text-xs text-muted-foreground">{notice}</p>
      )}
      {view === "visits" && traffic && (
        <>
          <TrafficTrend
            days={traffic.days}
            previous={site.previous}
            hourly={hourly}
          />
          <div className="grid gap-6 md:grid-cols-2">
            <TrafficBreakdown
              title="Top pages"
              rows={traffic.breakdowns.requestPath}
              total={totals?.views}
            />
            <TrafficBreakdown
              title="Referring sites"
              unit="Visits"
              rows={traffic.breakdowns.refererHost}
              total={totals?.visits}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            One visit can include several page views. Visits are not unique
            people.
          </p>
        </>
      )}
      {view === "audience" && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {traffic && (
              <TrafficAudience
                groups={traffic.breakdowns}
                total={totals?.views ?? 0}
              />
            )}
            {measured && (
              <div className="grid gap-5 sm:grid-cols-2">
                <TrafficBreakdown
                  title="Screen resolution"
                  unit="Loads"
                  rows={measured.screens}
                />
                <TrafficBreakdown
                  title="Viewport"
                  unit="Loads"
                  rows={measured.viewports}
                />
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Screen and window sizes use CSS pixels at load. Cloudflare lists
            include up to 100 groups and may be sampled.
          </p>
        </>
      )}
      {view === "behavior" && measured && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <TrafficPaths data={measured} />
            <TrafficActivity data={measured} />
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
    </div>
  );
}

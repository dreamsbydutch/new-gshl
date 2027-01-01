"use client";

import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useHealthDashboard } from "@gshl-hooks/features/useHealthDashboard";
import { AdminPanelSkeleton } from "@gshl-skeletons";
import type { HealthTab } from "@gshl-types";
import {
  healthVerdict,
  measurementNotice,
  timeAgo,
} from "@gshl-utils/features/health-dashboard";
import { HealthData } from "./HealthData";
import { HealthEgress } from "./HealthEgress";
import { HealthFunctions } from "./HealthFunctions";
import { HealthRosters } from "./HealthRosters";
import { HealthSpeed } from "./HealthSpeed";
import { HealthStateIcon } from "./HealthStateIcon";
import { HealthProblems, HealthTiles } from "./HealthSummary";
import { HealthToggle } from "./HealthToggle";
import { HealthVisitors } from "./HealthVisitors";
import { TrafficErrors } from "./TrafficDiagnostics";

const tabs = [
  ["data", "Data"],
  ["rosters", "Rosters"],
  ["functions", "Functions"],
  ["egress", "Data use"],
  ["speed", "Speed"],
  ["errors", "Errors"],
  ["visitors", "Visitors"],
] as const satisfies readonly (readonly [HealthTab, string])[];
/** Reports that cover the selected period. The rest state their own. */
const ranged: HealthTab[] = [
  "functions",
  "egress",
  "speed",
  "errors",
  "visitors",
];
/** Reports measured in visitors' browsers. */
const measured: HealthTab[] = ["speed", "errors", "visitors"];

export function AppHealth() {
  const data = useHealthDashboard();
  const [tab, setTab] = useState<HealthTab>("data");
  const reports = useRef<HTMLDivElement>(null);
  if (!data) return <AdminPanelSkeleton />;
  const { check } = data.overview;
  const verdict = healthVerdict(data.issues, data.tiles);
  const { site } = data;
  const errors = site?.diagnostics.status === "ready" ? site.diagnostics : null;
  const notice = measured.includes(tab) && site && measurementNotice(site);
  const empty = data.tiles.filter((tile) => tile.state === "unknown").length;
  const open = (next: HealthTab) => {
    setTab(next);
    reports.current?.scrollIntoView({ block: "start" });
  };
  return (
    <section
      className="mx-auto min-w-0 max-w-6xl space-y-5 text-sm tabular-nums"
      aria-labelledby="health-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="health-title"
            className="flex items-center gap-2 text-xl font-semibold tracking-tight"
          >
            <HealthStateIcon state={verdict.state} size={22} />
            {verdict.title}
          </h2>
          <p role="status" className="mt-1 text-xs text-muted-foreground">
            {data.checking
              ? "Checking the data now..."
              : check.at
                ? `Data checked ${timeAgo(check.at, data.now).toLowerCase()}`
                : "Data not checked yet"}
            {empty > 0 &&
              site &&
              `. ${empty} of ${data.tiles.length} areas ${empty === 1 ? "has" : "have"} no data yet.`}
          </p>
        </div>
        <button
          className="flex h-10 items-center gap-2 rounded-md border px-3 hover:bg-muted disabled:opacity-50"
          disabled={data.checking}
          onClick={data.runCheck}
        >
          <RefreshCw
            size={14}
            className={data.checking ? "motion-safe:animate-spin" : ""}
          />
          Check now
        </button>
      </header>
      {data.checkError && (
        <p role="alert" className="text-xs text-red-700">
          {data.checkError}
        </p>
      )}
      {data.issues.length > 0 && (
        <HealthProblems issues={data.issues} now={data.now} onOpen={open} />
      )}
      <HealthTiles tiles={data.tiles} onOpen={open} />
      <div ref={reports} className="scroll-mt-24 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b">
          <div
            className="flex flex-wrap gap-x-4 sm:gap-x-7"
            aria-label="Report section"
            role="group"
          >
            {tabs.map(([key, name]) => (
              <button
                key={key}
                className="h-10 border-b-2 border-transparent text-xs text-muted-foreground aria-pressed:border-slate-900 aria-pressed:font-semibold aria-pressed:text-foreground sm:text-sm"
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
              >
                {name}
              </button>
            ))}
          </div>
          {ranged.includes(tab) && (
            <div className="pb-2">
              <HealthToggle
                label="Reporting period"
                value={data.range}
                onChange={data.setRange}
                options={[
                  ["24h", "24h"],
                  ["7d", "7d"],
                  ["30d", "30d"],
                ]}
              />
            </div>
          )}
        </div>
        {notice && <p className="text-xs text-muted-foreground">{notice}</p>}
        {measured.includes(tab) && !site && (
          <p
            role="status"
            className="flex h-44 items-center justify-center bg-slate-50 text-xs text-muted-foreground"
          >
            Loading visitor reports...
          </p>
        )}
        {tab === "data" && <HealthData data={data} />}
        {tab === "rosters" && <HealthRosters data={data} />}
        {tab === "functions" && <HealthFunctions data={data} />}
        {tab === "egress" && <HealthEgress data={data} />}
        {tab === "speed" && <HealthSpeed data={data} />}
        {tab === "errors" && errors && (
          <TrafficErrors key={data.range} data={errors} />
        )}
        {tab === "visitors" && site && (
          <HealthVisitors site={site} hourly={data.range === "24h"} />
        )}
      </div>
    </section>
  );
}

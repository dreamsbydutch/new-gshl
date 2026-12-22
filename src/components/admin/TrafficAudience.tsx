"use client";
import { useState } from "react";
import type { TrafficList, TrafficReport } from "@gshl-types";
import { TrafficBreakdown } from "./TrafficBreakdown";

const dimensions = {
  deviceType: "Devices",
  userAgentBrowser: "Browsers",
  userAgentOS: "Operating systems",
  countryName: "Countries",
};
const colors = [
  "stroke-slate-900",
  "stroke-sky-700",
  "stroke-teal-600",
  "stroke-slate-400",
  "stroke-sky-300",
  "stroke-slate-200",
];
function Distribution({
  rows,
  title,
  total,
}: {
  rows: TrafficList | undefined;
  title: string;
  total: number;
}) {
  const [index, setIndex] = useState(0);
  if (!rows?.length || !rows[0]?.count)
    return <TrafficBreakdown rows={rows} title={title} total={total} />;
  const sum = rows.reduce((n, row) => n + row.count, 0);
  const slices = rows.slice(0, 5);
  if (rows.length > 5)
    slices.push({
      label: "Remaining groups",
      count: rows.slice(5).reduce((n, row) => n + row.count, 0),
    });
  const current = slices[index]!;
  const share = (n: number) =>
    ((100 * n) / sum).toLocaleString("en-CA", { maximumFractionDigits: 1 }) +
    "%";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-center gap-5">
        <div className="relative size-36">
          <svg
            viewBox="0 0 100 100"
            className="size-full -rotate-90"
            aria-hidden="true"
          >
            {slices.map((s, i) => (
              <circle
                key={i}
                cx="50"
                cy="50"
                r="40"
                fill="none"
                pathLength={100}
                strokeWidth={i === index ? 15 : 10}
                strokeDasharray={(100 * s.count) / sum + " 100"}
                strokeDashoffset={
                  (-100 * slices.slice(0, i).reduce((n, r) => n + r.count, 0)) /
                  sum
                }
                className={colors[i] + " cursor-pointer"}
                onClick={() => setIndex(i)}
              />
            ))}
          </svg>
          <div
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-xs"
            aria-live="polite"
          >
            <strong className="text-xl">{share(current.count)}</strong>
            {current.count.toLocaleString("en-CA")} views
          </div>
        </div>
        <div className="min-w-0 flex-[1_1_12rem]">
          {slices.map((s, i) => (
            <button
              key={i}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className="flex min-h-11 w-full items-center gap-2 rounded px-2 text-left text-xs aria-pressed:bg-slate-100 aria-pressed:font-semibold"
            >
              <svg className="size-3 shrink-0" aria-hidden="true">
                <path d="M0 6h12" strokeWidth={12} className={colors[i]} />
              </svg>
              <span className="min-w-0 flex-1 break-words">{s.label}</span>
              {share(s.count)}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Share of {sum.toLocaleString("en-CA")} reported views in this breakdown.
      </p>
      <details>
        <summary className="cursor-pointer py-3 text-xs font-medium">
          View counts and share of all views
        </summary>
        <TrafficBreakdown title={title} rows={rows} total={total} />
      </details>
    </div>
  );
}
export function TrafficAudience({
  groups,
  total,
}: {
  groups: Extract<TrafficReport, { status: "ready" }>["breakdowns"];
  total: number;
}) {
  const [key, setKey] = useState<keyof typeof dimensions>("deviceType");
  return (
    <section className="min-w-0 space-y-4">
      <div
        className="flex flex-wrap gap-1"
        role="group"
        aria-label="Audience breakdown"
      >
        {(Object.keys(dimensions) as (keyof typeof dimensions)[]).map((k) => (
          <button
            key={k}
            aria-pressed={key === k}
            onClick={() => setKey(k)}
            className="min-h-10 rounded-md border px-3 text-xs aria-pressed:bg-slate-900 aria-pressed:text-white"
          >
            {dimensions[k]}
          </button>
        ))}
      </div>
      <Distribution
        key={key}
        rows={groups[key]}
        title={dimensions[key]}
        total={total}
      />
    </section>
  );
}

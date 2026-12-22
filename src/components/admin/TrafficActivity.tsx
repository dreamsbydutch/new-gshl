"use client";
import { useState } from "react";
import type { Diagnostics } from "@gshl-types";
import { TrafficBreakdown } from "./TrafficBreakdown";
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const tones = [
  "bg-slate-50",
  "bg-slate-200",
  "bg-slate-300",
  "bg-slate-600 text-white",
  "bg-slate-900 text-white",
];
function clock(hour: number) {
  return String(hour).padStart(2, "0") + ":00";
}
export function TrafficActivity({
  data,
}: {
  data: Extract<Diagnostics, { status: "ready" }>;
}) {
  const [width, setWidth] = useState("");
  const [pick, setPick] = useState<number>();
  if (!data.activity.length) return null;
  const cells = Array.from({ length: 42 }, () => [0, 0, 0, 0]);
  for (const row of data.activity) {
    if (width && row.width !== width) continue;
    const cell = cells[row.day * 6 + Math.floor(row.hour / 4)]!;
    cell[row.hour % 4] = cell[row.hour % 4]! + row.count;
  }
  const counts = cells.map((hours) => hours.reduce((a, b) => a + b, 0));
  const max = Math.max(...counts);
  const chosen = pick ?? counts.indexOf(max);
  const start = (chosen % 6) * 4;
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Document loads by hour</h3>
        <select
          className="h-10 rounded-md border px-2 text-xs"
          aria-label="Window width"
          value={width}
          onChange={(e) => {
            setWidth(e.target.value);
            setPick(undefined);
          }}
        >
          <option value="">All windows</option>
          <option value="Small">Under 640 px</option>
          <option value="Medium">640–1,023 px</option>
          <option value="Large">1,024 px and up</option>
        </select>
      </div>
      {max ? (
        <>
          <div className="grid grid-cols-7 items-center gap-1 text-center text-xs">
            <span>UTC</span>
            {[0, 4, 8, 12, 16, 20].map((h) => (
              <span key={h}>{clock(h).slice(0, 2)}</span>
            ))}
            {days.map((day, d) => (
              <div key={day} className="contents">
                <span>{day}</span>
                {counts.slice(d * 6, d * 6 + 6).map((count, h) => {
                  const index = d * 6 + h;
                  return (
                    <button
                      key={index}
                      aria-label={
                        day +
                        " " +
                        clock(h * 4) +
                        " to " +
                        clock(h * 4 + 4) +
                        " UTC, " +
                        count +
                        " loads"
                      }
                      aria-pressed={index === chosen}
                      onClick={() => setPick(index)}
                      className={
                        "h-10 rounded aria-pressed:ring-2 aria-pressed:ring-sky-600 aria-pressed:ring-offset-1 " +
                        tones[Math.ceil((count / max) * 4)]
                      }
                    >
                      {count || "–"}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div aria-live="polite" className="space-y-2 text-xs">
            <p className="font-medium">
              {chosen === counts.indexOf(max) ? "Peak · " : ""}
              {days[Math.floor(chosen / 6)]} {clock(start)}–{clock(start + 4)}{" "}
              UTC · {counts[chosen]} loads
            </p>
            <div className="grid grid-cols-4 gap-2">
              {cells[chosen]!.map((count, i) => (
                <div key={i}>
                  {clock(start + i)} <strong>{count}</strong>
                  <progress
                    className="mt-1 block h-1.5 w-full accent-slate-700"
                    aria-label={clock(start + i) + " loads"}
                    value={count}
                    max={Math.max(1, ...cells[chosen]!)}
                  />
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Select a four-hour block for hourly counts. Totals combine matching
            weekdays in this period.
          </p>
        </>
      ) : (
        <p>No loads for this width.</p>
      )}
    </section>
  );
}
export function TrafficPaths({
  data,
}: {
  data: Extract<Diagnostics, { status: "ready" }>;
}) {
  const [page, setPage] = useState("");
  const [sort, setSort] = useState("Total time");
  const routes = data.transitions.map(({ label, count }) => {
    const [from, to] = label.split(" to ");
    return { from: from!, to: to!, count };
  });
  const options = Array.from(
    new Set([...data.pages.map((p) => p.label), ...routes.map((r) => r.to)]),
  ).sort();
  const row = data.pages.find(
    (p) => p.label === (page || data.pages[0]?.label),
  );
  const active = page || row?.label;
  const score = (
    p: Extract<Diagnostics, { status: "ready" }>["pages"][number],
  ) =>
    sort === "Spans"
      ? p.views
      : sort === "Average time"
        ? p.seconds / p.views
        : p.seconds;
  const ranked = [...data.pages].sort((a, b) => score(b) - score(a));
  const [expanded, setExpanded] = useState(false);
  if (!active) return <p>No completed viewing spans yet.</p>;
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Page activity</h3>
        <select
          aria-label="Rank pages by"
          className="h-10 rounded-md border px-2 text-xs"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          {["Total time", "Average time", "Spans"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="max-h-64 overflow-y-auto">
        {ranked.slice(0, expanded ? undefined : 5).map((p) => (
          <button
            key={p.label}
            onClick={() => setPage(p.label)}
            aria-pressed={active === p.label}
            className="block w-full px-2 py-2 text-xs aria-pressed:bg-slate-100 aria-pressed:font-semibold"
          >
            <span className="flex justify-between gap-2">
              <span className="break-all">{p.label}</span>
              <span>
                {Math.round(score(p)).toLocaleString("en-CA")}
                {sort === "Spans" ? "" : "s"}
              </span>
            </span>
            <progress
              aria-hidden="true"
              className="mt-1 block h-1 w-full accent-slate-600"
              max={score(ranked[0]!) || 1}
              value={score(p)}
            />
          </button>
        ))}
      </div>
      {ranked.length > 5 && (
        <button
          className="min-h-10 text-xs underline"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show top five" : "Show all pages"}
        </button>
      )}
      <div className="border-t pt-3">
        <label className="flex items-center gap-3 font-medium">
          Explore
          <select
            className="h-10 min-w-0 flex-1 rounded-md border px-2"
            value={active}
            onChange={(e) => setPage(e.target.value)}
          >
            {options.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-xs" aria-live="polite">
          {row
            ? row.views +
              " spans · " +
              row.seconds +
              "s visible · " +
              Math.round(row.seconds / row.views) +
              "s average"
            : "No completed spans here."}
        </p>
      </div>
      <div
        key={active}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"
      >
        <TrafficBreakdown
          title="Arrived from"
          unit="Moves"
          rows={routes
            .filter((r) => r.to === active)
            .map((r) => ({ label: r.from, count: r.count }))}
        />
        <TrafficBreakdown
          title="Continued to"
          unit="Moves"
          rows={routes
            .filter((r) => r.from === active)
            .map((r) => ({ label: r.to, count: r.count }))}
        />
      </div>
    </section>
  );
}

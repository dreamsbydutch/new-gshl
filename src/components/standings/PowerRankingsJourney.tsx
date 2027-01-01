"use client";

import { useEffect, useRef, useState } from "react";
import { TableViewport } from "@gshl-ui";
import Image from "next/image";
import { POWER_RANK_CUTOFF } from "./powerRankCutoff";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { usePowerRankingJourney } from "@gshl-hooks/features/usePowerRankingJourney";
import type { PowerRankingsJourneyProps } from "@gshl-lib/types/standings-props";

export function PowerRankingsJourney({ rankings }: PowerRankingsJourneyProps) {
  const { focused, chartData, lastWeek, orderedEntries, selectTeam } =
    usePowerRankingJourney(rankings);
  const chartRef = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const dismissOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !chartRef.current?.contains(event.target)
      )
        setDismissed(true);
    };
    document.addEventListener("pointerdown", dismissOutside, true);
    return () =>
      document.removeEventListener("pointerdown", dismissOutside, true);
  }, []);
  return (
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:p-5">
      <h2 className="font-oswald text-xl text-slate-900">The season journey</h2>
      <p className="mt-1 text-sm text-slate-500">
        {focused?.team.name ?? focused?.team.abbr ?? "Team"} highlighted. Select
        a logo to follow a team.
      </p>
      <TableViewport
        className="mt-5 w-full"
        ariaLabel="Power ranking history by week"
        scrollHint="Scroll to see the chart and team controls"
        viewportClassName="rounded-none border-0"
      >
        <div className="flex min-w-[20rem] gap-2 sm:gap-4">
          <div
            ref={chartRef}
            onPointerMove={() => setDismissed(false)}
            onPointerDown={() => setDismissed(false)}
            onKeyDown={() => setDismissed(false)}
            className="min-w-0 flex-1"
            style={{ height: Math.max(480, rankings.entries.length * 36) }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                margin={{ top: 12, right: 10, bottom: 24, left: -25 }}
                accessibilityLayer
              >
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="weekNum"
                  type="number"
                  domain={[1, Math.max(2, lastWeek)]}
                  ticks={Array.from({ length: lastWeek }, (_, i) => i + 1)}
                  label={{
                    value: "Regular-season week",
                    position: "insideBottom",
                    offset: -15,
                  }}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  reversed
                  domain={[1, Math.max(2, rankings.entries.length)]}
                  ticks={rankings.entries.map((entry) => entry.rank)}
                  allowDecimals={false}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  active={dismissed ? false : undefined}
                  content={({ active, label, payload }) => {
                    if (!active || !focused) return null;
                    const rank = payload?.find(
                      (item) => item.dataKey === focused.team.id,
                    )?.value;
                    if (typeof rank !== "number") return null;
                    return (
                      <div className="whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 shadow-sm">
                        Week {label} · <strong>#{rank}</strong>
                      </div>
                    );
                  }}
                />
                {orderedEntries.length > POWER_RANK_CUTOFF.y && (
                  <ReferenceLine {...POWER_RANK_CUTOFF} />
                )}
                {orderedEntries.map((entry) => (
                  <Line
                    key={entry.team.id}
                    dataKey={entry.team.id}
                    name={entry.team.name ?? entry.team.abbr ?? "Team"}
                    stroke={entry.color}
                    strokeOpacity={
                      entry.team.id === focused?.team.id ? 1 : 0.15
                    }
                    strokeWidth={entry.team.id === focused?.team.id ? 3 : 1.5}
                    dot={{ r: entry.team.id === focused?.team.id ? 3 : 1 }}
                    activeDot={entry.team.id === focused?.team.id && { r: 4 }}
                    type="linear"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div
            className="flex shrink-0 flex-col gap-1"
            role="group"
            aria-label="Focus team in current ranking order"
          >
            {rankings.entries.map((entry) => (
              <button
                key={entry.team.id}
                type="button"
                aria-pressed={entry.team.id === focused?.team.id}
                aria-label={`Follow ${entry.team.name ?? entry.team.abbr ?? "Team"}, currently rank ${entry.rank}`}
                title={`${entry.rank}. ${entry.team.name ?? entry.team.abbr ?? "Team"}`}
                onClick={() => selectTeam(entry.team.id)}
                className={`flex h-8 items-center gap-1 rounded px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${entry.team.id === focused?.team.id ? "bg-slate-100 ring-1 ring-slate-400" : "opacity-50 hover:opacity-100"}`}
              >
                <span className="w-4 text-right text-xs tabular-nums">
                  {entry.rank}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded border border-slate-100 bg-slate-50">
                  {entry.team.logoUrl ? (
                    <Image
                      src={entry.team.logoUrl}
                      alt=""
                      width={24}
                      height={24}
                      className="h-6 w-6 object-contain"
                    />
                  ) : (
                    <span className="text-[9px] font-semibold">
                      {entry.team.abbr ?? "TM"}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      </TableViewport>
      {!chartData.some((point) => "weekId" in point) && (
        <p className="mt-2 text-sm text-slate-500">
          Weekly journeys appear once regular-season snapshots are available.
        </p>
      )}
    </section>
  );
}

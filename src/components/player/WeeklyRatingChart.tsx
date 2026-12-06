"use client";

import { useWeeklyRatingTrend } from "@gshl-hooks/features/useWeeklyRatingTrend";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
export function WeeklyRatingChart(
  props: Parameters<typeof useWeeklyRatingTrend>[0],
) {
  const {
    data,
    hasPoints,
    loading,
    error,
    canGoEarlier,
    canGoLater,
    earlier,
    later,
  } = useWeeklyRatingTrend(props);
  return (
    <figure className="mt-3 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-2">
        <figcaption className="text-sm font-semibold">
          Weekly NHL rating
        </figcaption>
        <div className="flex gap-2 text-xs">
          <button
            type="button"
            className="rounded border px-2 py-1 disabled:opacity-40"
            disabled={!canGoEarlier}
            onClick={earlier}
          >
            Earlier
          </button>
          <button
            type="button"
            className="rounded border px-2 py-1 disabled:opacity-40"
            disabled={!canGoLater}
            onClick={later}
          >
            Later
          </button>
        </div>
      </div>
      {hasPoints && (
        <div className="mt-2 h-32">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="end"
                tickFormatter={(date: string) => date.slice(5)}
                tick={{ fontSize: 10 }}
                tickLine={false}
              />
              <YAxis
                width={28}
                domain={[0, 100]}
                ticks={[0, 50, 100]}
                tick={{ fontSize: 10 }}
                tickLine={false}
              />
              <Tooltip
                labelFormatter={(date) => "Week ending " + String(date)}
              />
              <Line
                dataKey="rating"
                name="Rating"
                type="linear"
                stroke="#047857"
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
          <p className="sr-only">
            {data
              .map(
                (point) =>
                  "Week ending " +
                  point.end +
                  ": " +
                  (point.rating ?? "unavailable"),
              )
              .join(". ")}
          </p>
        </div>
      )}
      {loading ? (
        <p role="status" className="text-xs text-slate-500">
          Loading weekly ratings…
        </p>
      ) : error ? (
        <p role="status" className="text-xs text-slate-500">
          Some weekly ratings are unavailable.
        </p>
      ) : (
        !hasPoints && (
          <p className="text-xs text-slate-500">
            No rated appearances in these weeks.
          </p>
        )
      )}
    </figure>
  );
}

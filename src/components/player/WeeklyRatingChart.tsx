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
  const { data, hasPoints, loading, error } = useWeeklyRatingTrend(props);
  const start = Date.parse(props.trendStartDate);
  const end = Date.parse(props.trendEndDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return null;
  return (
    <figure className="mt-3 rounded-xl border p-3">
      <figcaption className="text-sm font-semibold">
        Weekly NHL rating
      </figcaption>
      <div className="mt-2 h-32">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="timestamp"
              type="number"
              scale="time"
              domain={[start, end]}
              ticks={[
                start,
                start + (end - start) / 3,
                start + (2 * (end - start)) / 3,
                end,
              ]}
              interval="preserveStartEnd"
              tickFormatter={(date: number) =>
                new Date(date).toISOString().slice(5, 10)
              }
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
              labelFormatter={(date) =>
                "Week ending " +
                new Date(Number(date)).toISOString().slice(0, 10)
              }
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
            No rated appearances this season.
          </p>
        )
      )}
    </figure>
  );
}

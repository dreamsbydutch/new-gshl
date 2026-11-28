import {
  CartesianGrid,
  LineChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import type { buildPowerRankingJourney } from "@gshl-utils/features/power-rankings";

export function StandingsPowerMiniChart({
  journey,
  teamId,
}: {
  journey: ReturnType<typeof buildPowerRankingJourney>;
  teamId: string;
}) {
  const { chartData, orderedEntries, focused } = journey;
  const lastWeek = chartData.reduce(
    (latest, point) => ("weekId" in point ? point.weekNum : latest),
    1,
  );
  const lastRank = Math.max(2, orderedEntries.length);
  return (
    <figure
      aria-label={`Weekly power rankings, ${focused?.team.name ?? "selected team"} highlighted`}
      className="h-36"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={chartData.filter((p) => p.weekNum <= lastWeek)}
          margin={{ top: 8, right: 18, bottom: 0, left: 0 }}
        >
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <YAxis
            reversed
            type="number"
            width={24}
            domain={[1, lastRank]}
            ticks={[1, Math.ceil(lastRank / 2), lastRank]}
            tick={{ fontSize: 9 }}
            axisLine={false}
            tickLine={false}
          />
          <XAxis
            type="number"
            dataKey="weekNum"
            domain={[1, Math.max(2, lastWeek)]}
            ticks={lastWeek === 1 ? [1] : [1, lastWeek]}
            tickFormatter={(w) => "W" + String(w)}
            height={20}
            tick={{ fontSize: 9 }}
            tickLine={false}
          />
          {lastRank > 8 && (
            <ReferenceLine
              y={8.5}
              stroke="#64748b"
              strokeDasharray="4 3"
              label={{
                value: "Top 8",
                position: "insideTopRight",
                fontSize: 9,
                fill: "#475569",
              }}
            />
          )}
          {orderedEntries.map((entry) => {
            const active = entry.team.id === teamId;
            return (
              <Line
                key={entry.team.id}
                dataKey={entry.team.id}
                stroke={active ? "#0369a1" : "#94a3b8"}
                strokeOpacity={active ? 1 : 0.24}
                strokeWidth={active ? 2.5 : 1}
                dot={active ? { r: 2, fill: "#0369a1" } : false}
                isAnimationActive={false}
                connectNulls={false}
              />
            );
          })}
        </LineChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {lastRank > 8 &&
          "The dashed line separates the top eight from unranked teams. "}
        {chartData
          .flatMap((point) =>
            "weekId" in point && typeof point[teamId] === "number"
              ? [`Week ${point.weekNum}, rank ${point[teamId]}`]
              : [],
          )
          .join(". ")}
      </figcaption>
    </figure>
  );
}

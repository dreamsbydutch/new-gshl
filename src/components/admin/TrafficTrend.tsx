"use client";

import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { TrafficBucket } from "@gshl-types";
const number = new Intl.NumberFormat("en-CA");
const label = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function TrafficTrend({
  days,
  hourly,
}: {
  days: TrafficBucket[];
  hourly: boolean;
}) {
  const views = days.reduce((sum, d) => sum + d.views, 0);
  const visits = days.reduce((sum, d) => sum + d.visits, 0);
  return (
    <>
      {!views && !visits && (
        <p className="mb-3 text-muted-foreground">
          No traffic recorded in this period.
        </p>
      )}
      <div className="flex gap-8">
        <div>
          <span className="mr-2 inline-block size-2 bg-slate-800" />
          Page views
          <strong className="block text-2xl">{number.format(views)}</strong>
        </div>
        <div>
          <span className="mr-2 inline-block size-2 bg-slate-400" />
          Visits
          <strong className="block text-2xl">{number.format(visits)}</strong>
        </div>
      </div>
      {!!(views || visits) && (
        <div aria-hidden="true" className="my-4 h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={days}>
              <XAxis
                dataKey="date"
                tickFormatter={(date: string) =>
                  hourly ? date.slice(11, 16) : date.slice(5).replace("-", "/")
                }
                fontSize={11}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                allowDecimals={false}
                width={40}
                fontSize={11}
                axisLine={false}
                tickLine={false}
              />
              <Bar dataKey="views" fill="#1e293b" isAnimationActive={false} />
              <Bar dataKey="visits" fill="#94a3b8" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <table className="mt-3 w-full text-right">
        <caption className="sr-only">Traffic in UTC</caption>
        <thead>
          <tr className="border-y text-xs text-muted-foreground">
            <th className="py-2 text-left">
              {hourly ? "Hour (UTC)" : "Date (UTC)"}
            </th>
            <th>Page views</th>
            <th>Visits</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date} className="border-b">
              <th scope="row" className="py-2 text-left font-normal">
                <time dateTime={day.date}>
                  {label.format(new Date(day.date))}
                  {hourly ? " " + day.date.slice(11, 16) : ""}
                </time>
              </th>
              <td>{number.format(day.views)}</td>
              <td>{number.format(day.visits)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        {hourly ? "The first and last hours are partial." : "Today is partial."}{" "}
        Cloudflare may delay or sample counts.
      </p>
    </>
  );
}

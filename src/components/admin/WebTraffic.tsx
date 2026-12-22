"use client";

import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { useWebTraffic } from "@gshl-hooks/main/useWebTraffic";
import { trafficHost } from "@gshl-utils/features/web-traffic";

const number = new Intl.NumberFormat("en-CA");
const label = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function WebTraffic() {
  const { report, refresh } = useWebTraffic();
  const days = report?.status === "ready" ? report.days : [];
  const views = days.reduce((sum, day) => sum + day.views, 0);
  const visits = days.reduce((sum, day) => sum + day.visits, 0);
  return (
    <section
      className="mx-auto max-w-3xl text-sm tabular-nums"
      aria-labelledby="traffic-title"
      aria-busy={!report}
    >
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <div>
          <h2 id="traffic-title" className="text-lg font-semibold">
            Web traffic
          </h2>
          <p className="text-xs text-muted-foreground">
            {trafficHost} &middot; Last 7 days, including today (UTC)
          </p>
        </div>
        <button
          className="h-9 rounded-md border px-3 hover:bg-muted disabled:opacity-50"
          disabled={!report}
          onClick={refresh}
        >
          Refresh
        </button>
      </div>
      <div role="status" className="mt-3">
        {!report && "Loading traffic..."}
        {report?.status === "unconfigured" &&
          "Cloudflare Web Analytics is not configured for GSHL."}
        {report?.status === "error" &&
          "Could not load traffic. Refresh to try again."}
        {days.length > 0 &&
          !views &&
          !visits &&
          "No traffic recorded in the last seven days."}
      </div>
      {days.length > 0 && (
        <>
          <div className="flex gap-8">
            <div>
              <span className="mr-2 inline-block size-2 bg-slate-800" />
              Page views
              <strong className="block text-2xl">{number.format(views)}</strong>
            </div>
            <div>
              <span className="mr-2 inline-block size-2 bg-slate-400" />
              Visits
              <strong className="block text-2xl">
                {number.format(visits)}
              </strong>
            </div>
          </div>
          {!!(views || visits) && (
            <div aria-hidden="true" className="my-4 h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={days}>
                  <XAxis
                    dataKey="date"
                    tickFormatter={(date: string) =>
                      date.slice(5).replace("-", "/")
                    }
                    fontSize={11}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={40}
                    fontSize={11}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Bar
                    dataKey="views"
                    fill="#1e293b"
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="visits"
                    fill="#94a3b8"
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <table className="mt-3 w-full text-right">
            <caption className="sr-only">Daily traffic in UTC</caption>
            <thead>
              <tr className="border-y text-xs text-muted-foreground">
                <th className="py-2 text-left">Date (UTC)</th>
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
                    </time>
                  </th>
                  <td>{number.format(day.views)}</td>
                  <td>{number.format(day.visits)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted-foreground">
            Today is partial. Cloudflare may delay or sample counts.
          </p>
        </>
      )}
    </section>
  );
}

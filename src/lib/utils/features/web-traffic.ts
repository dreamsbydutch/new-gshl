import { z } from "zod";

export const trafficHost = "gshlapp.vercel.app";

export function canReadTraffic(
  user: { status: string; role: string } | undefined,
) {
  return user?.status === "active" && user.role === "commissioner";
}

export function canTrack(host: string, token: string) {
  return host === trafficHost && /^[a-f0-9]{32}$/i.test(token);
}

export function trafficDates(now: Date) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - 6 + i);
    return date.toISOString().slice(0, 10);
  });
}

const count = z.number().int().safe().nonnegative();
const daily = z.object({
  dimensions: z.object({ date: z.string() }),
  count,
  sum: z.object({ visits: count }),
});
const responseSchema = z.object({
  errors: z.array(z.unknown()).max(0).nullish(),
  data: z.object({
    viewer: z.object({
      accounts: z.tuple([z.object({ daily: z.array(daily).max(7) })]),
    }),
  }),
});

export function parseTraffic(payload: unknown, dates: string[]) {
  const result = responseSchema.safeParse(payload);
  if (!result.success) return null;
  const rows = result.data.data.viewer.accounts[0].daily;
  const byDate = new Map(rows.map((row) => [row.dimensions.date, row]));
  if (
    byDate.size !== rows.length ||
    rows.some((row) => !dates.includes(row.dimensions.date))
  )
    return null;
  return dates.map((date) => {
    const row = byDate.get(date);
    return { date, views: row?.count ?? 0, visits: row?.sum.visits ?? 0 };
  });
}

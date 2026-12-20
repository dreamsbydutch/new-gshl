import { NextResponse } from "next/server";
import { z } from "zod";
import { loadPeriodRanks } from "@gshl-server/nhl-period-ranks";

const params = z.object({
  player: z.string().regex(/^\d{7}$/),
  season: z
    .string()
    .regex(/^\d{8}$/)
    .transform(Number)
    .refine((s) => Math.floor(s / 10000) + 1 === s % 10000),
  end: z.string().date(),
  days: z.enum([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "14",
    "28",
    "season",
    "rolling",
  ]),
  group: z.enum(["F", "D", "G"]),
});
export async function GET(request: Request) {
  const result = params.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!result.success)
    return NextResponse.json({ error: "Invalid NHL period" }, { status: 400 });
  const { player, season, end, days, group } = result.data;
  if (days === "rolling") {
    const load = (length: number) =>
      loadPeriodRanks(Number(player), season, end, length, group).catch(
        () => null,
      );
    // Stop on an unsupported date filter. Never fan out a failed report.
    const week = await load(7);
    const [fortnight, month] = week
      ? await Promise.all([load(14), load(28)])
      : [null, null];
    return NextResponse.json(
      { week, fortnight, month },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=900" } },
    );
  }
  try {
    return NextResponse.json(
      await loadPeriodRanks(
        Number(player),
        season,
        end,
        days === "season" ? "season" : Number(days),
        group,
      ),
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
    );
  } catch {
    return NextResponse.json(
      { error: "NHL period rankings are unavailable" },
      { status: 502 },
    );
  }
}

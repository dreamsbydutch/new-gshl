import { NextResponse } from "next/server";
import { z } from "zod";
import { loadRosterCategories } from "@gshl-server/roster-categories";
import { categoryPeriods } from "@gshl-utils/features/roster-categories";
import { getTorontoDate } from "@gshl-utils/domain/contracts";
import { toNHLSeasonId } from "@gshl-utils/features/nhl";

export async function GET(request: Request) {
  const period = z
    .custom<
      keyof typeof categoryPeriods
    >((value) => typeof value === "string" && Object.hasOwn(categoryPeriods, value))
    .safeParse(new URL(request.url).searchParams.get("period"));
  if (!period.success)
    return NextResponse.json({ error: "Invalid period" }, { status: 400 });
  const end = getTorontoDate(new Date());
  const now = new Date(end);
  const season = toNHLSeasonId(
    now.getUTCFullYear() + (now.getUTCMonth() >= 6 ? 1 : 0),
  );
  try {
    return NextResponse.json(
      await loadRosterCategories(season!, end, period.data),
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
    );
  } catch {
    return NextResponse.json(
      { error: "NHL stats unavailable" },
      { status: 502 },
    );
  }
}

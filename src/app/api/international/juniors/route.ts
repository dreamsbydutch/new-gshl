import { unstable_cache } from "next/cache";
import {
  juniorsFeed,
  juniorFinals,
} from "../../../../../convex/lib/worldJuniors";
import {
  nextJuniorCheck,
  intervalMs,
} from "@gshl-utils/features/world-junior-schedule";
import { juniorUpdates } from "@gshl-utils/features/junior-tournament";

// Only public score data. Never cache a user's session or archive on this route.
const scoreboard = unstable_cache(
  async (bucket: number) => {
    const response = await fetch(juniorsFeed, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error("Scoreboard unavailable");
    const text = await response.text();
    if (text.length > 600000) throw Error("Oversize scoreboard");
    const events: unknown = JSON.parse(text);
    const finals = juniorFinals(events).map(
      ({ sourceRow, year, phase, teamA, teamB, ot }) => ({
        id: "wj-" + sourceRow,
        sourceRow,
        year,
        phase,
        teamA,
        teamB,
        ot,
        note: null,
      }),
    );
    return { at: bucket * intervalMs, updates: juniorUpdates(events), finals };
  },
  ["wj-2027-scoreboard"],
  { revalidate: 300 },
);

export async function GET() {
  const now = Date.now();
  if (nextJuniorCheck(now, []) !== now)
    return new Response(null, { status: 204 });
  try {
    return Response.json(await scoreboard(Math.floor(now / intervalMs)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

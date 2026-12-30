import { auth } from "@gshl-auth";
import { callConvex } from "@gshl-lib/data/convex-store";
import type { InternationalGame } from "@gshl-lib/types/international";
import { parseCompetition } from "@gshl-utils/features/international";

type Edition = {
  id: string;
  year: number;
  podium: string[];
  games: Pick<InternationalGame, "phase" | "teamA" | "teamB" | "ot">[];
};
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id || session.user.status !== "active") {
    return new Response(null, { status: 401, headers });
  }
  const competition = parseCompetition(
    new URL(request.url).searchParams.get("competition"),
  );
  if (!competition) return new Response(null, { status: 400, headers });
  if (competition === "best-on-best" || competition === "world-juniors") {
    const games = await callConvex<InternationalGame[]>("query", "data:list", {
      table: "intlGames",
      where: { competition },
      fields: ["year", "sourceRow", "phase", "teamA", "teamB", "ot", "note"],
      take: 2501,
    });
    if (games.length > 2500)
      return new Response(null, { status: 503, headers });
    return Response.json(
      games.map((g) => ({ ...g, note: g.note ?? null })),
      { headers },
    );
  }
  if (!["u18", "world-championship"].includes(competition))
    return new Response(null, { status: 400, headers });
  const editions = await callConvex<Edition[]>("query", "data:list", {
    table: "intlEditions",
    where: { competition },
    fields: ["year", "games", "podium"],
    take: 151,
  });
  if (editions.length > 150)
    return new Response(null, { status: 503, headers });
  return Response.json(
    editions.flatMap(({ id, year, podium, games }) =>
      games.map((game, i) => ({
        ...game,
        id: id + "-" + i,
        year,
        sourceRow: i + 1,
        note: null,
        ...(i === 0 ? { podium } : {}),
      })),
    ),
    { headers },
  );
}

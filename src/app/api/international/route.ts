import { auth } from "@gshl-auth";
import { callConvex } from "@gshl-lib/data/convex-store";
import type {
  Competition,
  InternationalGame,
} from "@gshl-lib/types/international";

type ArchiveRow = InternationalGame & {
  competition: Competition;
  sourceRow: number;
};
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await auth();
  if (!session?.user?.id || session.user.status !== "active") {
    return new Response(null, { status: 401, headers });
  }
  const games = await callConvex<ArchiveRow[]>("query", "data:list", {
    table: "intlGames",
    fields: [
      "competition",
      "year",
      "sourceRow",
      "phase",
      "teamA",
      "teamB",
      "ot",
      "note",
    ],
    take: 2501,
  });
  if (games.length > 2500) return new Response(null, { status: 503, headers });
  const archive: Record<Competition, InternationalGame[]> = {
    "best-on-best": [],
    "world-juniors": [],
  };
  for (const {
    competition,
    id,
    sourceRow,
    year,
    phase,
    teamA,
    teamB,
    ot,
    note,
  } of [...games].sort(
    (a, b) => b.year - a.year || b.sourceRow - a.sourceRow,
  )) {
    archive[competition].push({
      id,
      ...(competition === "world-juniors" && year === 2027
        ? { sourceRow }
        : {}),
      year,
      phase,
      teamA,
      teamB,
      ot,
      note: note ?? null,
    });
  }
  return Response.json(archive, { headers });
}

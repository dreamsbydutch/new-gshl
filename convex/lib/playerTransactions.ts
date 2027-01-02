import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export const BUCKETS = 16;

export function bucketFor(id: string) {
  let bucket = 0;
  for (const ch of id) bucket = (bucket * 31 + ch.charCodeAt(0)) % BUCKETS;
  return bucket;
}

export async function projectMoves(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  playerId: Id<"players">,
  matches: Doc<"yahooTransactions">[],
) {
  // A trade can include several players and picks for the same team.
  const moves = matches.map(
    ({ transactionId, kind, date, timeShown, description, assets }) => ({
      transactionId,
      kind,
      date,
      timeShown,
      description,
      teams: new Map(
        assets
          .filter((asset) => kind === "trade" || asset.playerId === playerId)
          .map((asset) => [asset.teamId, asset.teamName]),
      ),
    }),
  );
  const teamIds = new Set(moves.flatMap((move) => [...move.teams.keys()]));
  const logos = new Map(
    await Promise.all(
      [...teamIds].map(async (id) => {
        const team = await ctx.db.get(id);
        const franchise =
          team?.seasonId === seasonId
            ? await ctx.db.get(team.franchiseId)
            : null;
        return [id, franchise?.logoUrl ?? null] as const;
      }),
    ),
  );
  return moves.map(({ teams, ...move }) => ({
    ...move,
    teams: [...teams].map(([id, name]) => ({
      id,
      name,
      logoUrl: logos.get(id) ?? null,
    })),
  }));
}

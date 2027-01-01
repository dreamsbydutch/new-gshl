import type { Doc } from "../_generated/dataModel";
import { toNullableNumber } from "../../src/lib/utils/core/data";

export function projectMarketPlayer(player: Doc<"players">) {
  return {
    playerId: String(player._id),
    nhlApiId: player.nhlApiId ?? null,
    fullName: player.fullName,
    posGroup: player.posGroup,
    nhlPos: player.nhlPos ?? [],
    ...(player.defenseSides?.length
      ? { defenseSides: player.defenseSides }
      : {}),
    nhlTeam: player.nhlTeam ?? [],
    currentRating: toNullableNumber(player.currentRating),
    currentRank: toNullableNumber(player.currentRk),
    // Web versions before Overall had its own rating still read this pair.
    overallRating: toNullableNumber(player.overallRating),
    overallRank: toNullableNumber(player.overallRk),
    seasonRating: toNullableNumber(player.seasonRating),
    seasonRank: toNullableNumber(player.seasonRk),
  };
}

// Never publish partial market results or calculate odds from a truncated pool.
export async function readMarketRows<T>(
  query: { take: (limit: number) => Promise<T[]> },
  label: string,
  limit = 5000,
) {
  const rows = await query.take(limit + 1);
  if (rows.length > limit)
    throw new Error(label + " exceeds the supported market size.");
  return rows;
}

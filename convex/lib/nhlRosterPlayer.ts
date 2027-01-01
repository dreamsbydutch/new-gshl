import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { nhlContractPlayerId, nhlProfileContract } from "./nhlProfileContract";

export async function rosterPlayer(
  ctx: QueryCtx,
  player: Doc<"players">,
  seasonStartYear: number,
  nhlTeam: string[],
  useProfile: boolean,
  position = player.posGroup,
) {
  const profile = useProfile
    ? nhlProfileContract(player, seasonStartYear)
    : null;
  const history = await ctx.db
    .query("nhlContracts")
    .withIndex("by_playerId_startSeasonStartYear_signingDate", (q) =>
      q.eq("playerId", player._id).lte("startSeasonStartYear", seasonStartYear),
    )
    .order("desc")
    .take(31);
  const contracts = await Promise.all(
    history
      .filter((contract) => contract.expirySeasonStartYear >= seasonStartYear)
      .map(async (contract) => {
        const seasons = await ctx.db
          .query("nhlContractSeasons")
          .withIndex("by_contractId_seasonStartYear", (q) =>
            q.eq("contractId", contract._id),
          )
          .take(31);
        return {
          id: contract._id,
          playerName: player.fullName,
          position,
          signingDate: contract.signingDate,
          startSeasonStartYear: contract.startSeasonStartYear,
          expirySeasonStartYear: contract.expirySeasonStartYear,
          length: contract.length,
          seasons: seasons.map((row) => ({
            seasonStartYear: row.seasonStartYear,
            capHit: row.capHit,
          })),
        };
      }),
  );
  return {
    id: player._id,
    nhlPlayerId: nhlContractPlayerId(player.nhlApiId),
    playerName: player.fullName,
    position,
    nhlTeam,
    contracts,
    currentProfileContract: profile
      ? {
          id: `profile:${player._id}`,
          playerName: player.fullName,
          position,
          signingDate: profile.signingDate,
          startSeasonStartYear: profile.startSeasonStartYear,
          expirySeasonStartYear: profile.expirySeasonStartYear,
          length: profile.length,
          seasons: [
            {
              seasonStartYear: profile.seasonStartYear,
              capHit: profile.capHit,
            },
          ],
        }
      : null,
    historyTruncated: history.length === 31,
  };
}

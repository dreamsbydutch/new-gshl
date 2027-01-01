import type { HockeyRatings } from "../../types/hockey-ratings";
import type { PlayerTalent } from "../../types/hockey-value";

/** Every rated player's Hockey Talent by NHL player ID. */
export function talentRatings(
  data: HockeyRatings | undefined,
): ReadonlyMap<number, PlayerTalent> {
  return new Map(
    (data?.rows ?? []).flatMap(({ nhlPlayerId, position, talent }) =>
      talent ? [[nhlPlayerId, { position, rating: talent.rating }]] : [],
    ),
  );
}

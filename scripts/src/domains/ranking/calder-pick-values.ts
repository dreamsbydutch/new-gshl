import { isDraftSigning } from "../../../../src/lib/utils/domain/draft-merit";
import type { DatabaseRecord } from "../../integrations/data/records";
import { buildPickValues } from "../../runtime/draft-pick-values";

/** Replay draft eligibility from that season's signing slots and prior NHL ratings. */
export function calderPickPoints(
  seasonId: string,
  seasons: DatabaseRecord[],
  draft: DatabaseRecord[],
  nhl: DatabaseRecord[],
) {
  const season = seasons.find((row) => String(row.id) === seasonId);
  const year = Number(season?.year);
  // Season.year is the ending year. Contracts began with the 2021-22 draft.
  if (!Number.isInteger(year) || year < 2022) return new Map<number, number>();
  const previous = seasons.find((row) => Number(row.year) === year - 1);
  const players = new Map<string, { id: string; overallRating: number }>();
  for (const row of nhl) {
    if (
      !previous ||
      row.seasonId !== previous.id ||
      !row.playerId ||
      row.overallRating == null ||
      String(row.overallRating).trim() === ""
    )
      continue;
    const rating = Number(row.overallRating);
    const id = String(row.playerId);
    if (Number.isFinite(rating)) players.set(id, { id, overallRating: rating });
  }
  const picks = draft
    .filter((row) => String(row.seasonId) === seasonId)
    .map((row) => ({
      pick: String(row.pick ?? ""),
      round: String(row.round ?? ""),
      isSigning: isDraftSigning(row.isSigning),
      playerId: row.playerId ? String(row.playerId) : null,
    }));
  const pool = [...players.values()];
  return new Map(
    buildPickValues(picks, pool, pool).map((row) => [
      Number(row.pick),
      row.points,
    ]),
  );
}

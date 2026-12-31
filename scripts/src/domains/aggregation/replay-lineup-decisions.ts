import {
  lineupPosition,
  isBenchPosition,
  matchLineup,
  validateAppearance,
} from "../../../../src/lib/utils/domain/lineup";
import type { DatabaseRecord } from "../../integrations/data/records";

type Slot = { position: string; eligiblePositions: readonly string[] };
type Eligible = (player: DatabaseRecord, positions: string[]) => boolean;

/** Reconstruct one historical team day. A recorded start proves eligibility
 * for that slot even when the archived position list is incomplete. */
export function replayLineupDecisions(
  rows: readonly DatabaseRecord[],
  slots: readonly Slot[],
  eligible: Eligible,
) {
  rows.forEach(validateAppearance);
  const played = rows.filter((r) => Number(r.GP) === 1);
  const starters = played.filter((r) => Number(r.GS) === 1);
  const bench = played.filter((r) => Number(r.GS) !== 1);
  const position = (r: DatabaseRecord) => lineupPosition(r.dailyPos);
  if (
    new Set(played.map((r) => r.playerId)).size !== played.length ||
    played.some(
      (r) =>
        !r.playerId ||
        !r.seasonId ||
        !r.date ||
        !r.gshlTeamId ||
        r.lineupAccountingFinalized === false ||
        r.Rating == null ||
        String(r.Rating).trim() === "" ||
        !Number.isFinite(Number(r.Rating)) ||
        r.date !== played[0]!.date ||
        r.gshlTeamId !== played[0]!.gshlTeamId ||
        r.seasonId !== played[0]!.seasonId ||
        (Number(r.GS) === 1) === isBenchPosition(position(r)),
    )
  )
    throw Error("Incomplete or inconsistent lineup evidence");

  const candidates = played.map((r) => ({
    id: String(r.playerId),
    rating: Number(r.Rating),
    positions: [...new Set(slots.flatMap((s) => s.eligiblePositions))].filter(
      (pos) => eligible(r, [pos]),
    ),
    starter: Number(r.GS) === 1 ? lineupPosition(r.dailyPos) : undefined,
  }));
  if (
    bench.some((r) => !slots.some((s) => eligible(r, [...s.eligiblePositions])))
  )
    throw Error("Missing bench eligibility");
  const full = matchLineup(candidates, slots, "pin-slots");
  const best = matchLineup(candidates, slots);
  const missed = bench
    .filter(
      (r) => full.has(String(r.playerId)) && lineupPosition(r.posGroup) !== "G",
    )
    .sort((a, b) => String(a.playerId).localeCompare(String(b.playerId)));
  const bad = starters.filter((r) => !best.has(String(r.playerId)));
  const alternatives = bench.filter(
    (r) => !full.has(String(r.playerId)),
  ).length;
  if (bad.length > alternatives) throw Error("Bad starts exceed alternatives");
  return { missed, bad, alternatives, starts: starters.length };
}

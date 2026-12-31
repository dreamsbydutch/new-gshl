import { matchLineup } from "../../../../src/lib/utils/domain/lineup-optimizer";
import {
  lineupPosition,
  missingPlayedRating,
} from "../../../../src/lib/utils/domain/lineup-accounting";
import type { LineupSlot as Slot } from "../../../../src/lib/types/lineup";
import type { DatabaseRecord } from "../../integrations/data/records";

type Eligible = (player: DatabaseRecord, positions: string[]) => boolean;

/** Reconstruct one historical team day. A recorded start proves eligibility
 * for that slot even when the archived position list is incomplete. */
export function replayLineupDecisions(
  rows: readonly DatabaseRecord[],
  slots: readonly Slot[],
  eligible: Eligible,
) {
  if (
    rows.some(
      (r) =>
        ![0, 1].includes(Number(r.GP ?? 0)) ||
        ![0, 1].includes(Number(r.GS ?? 0)) ||
        Number(r.GS) > Number(r.GP),
    )
  )
    throw Error("Invalid appearance flags");
  const played = rows.filter((r) => Number(r.GP) === 1);
  const starters = played.filter((r) => Number(r.GS) === 1);
  const bench = played.filter((r) => Number(r.GS) !== 1);
  const position = (r: DatabaseRecord) =>
    lineupPosition(r.dailyPos).toUpperCase();
  if (
    new Set(played.map((r) => r.playerId)).size !== played.length ||
    played.some(
      (r) =>
        !r.playerId ||
        !r.seasonId ||
        !r.date ||
        !r.gshlTeamId ||
        r.lineupAccountingFinalized === false ||
        missingPlayedRating(r) ||
        r.date !== played[0]!.date ||
        r.gshlTeamId !== played[0]!.gshlTeamId ||
        r.seasonId !== played[0]!.seasonId ||
        (Number(r.GS) === 1) === ["BN", "IR", "IR+"].includes(position(r)),
    )
  )
    throw Error("Incomplete or inconsistent lineup evidence");

  const open = [...slots];
  for (const starter of starters) {
    const i = open.findIndex(
      (s) => s.position.toUpperCase() === position(starter),
    );
    if (i < 0) throw Error("Recorded starts exceed available slots");
    open.splice(i, 1);
  }

  function select(players: DatabaseRecord[], pool: readonly Slot[]) {
    const picked = matchLineup(
      players,
      pool,
      (r, s) =>
        (Number(r.GS) === 1 && position(r) === s.position.toUpperCase()) ||
        eligible(r, [...s.eligiblePositions]),
    );
    return players.filter((p) => picked.has(p));
  }
  if (
    bench.some((r) => !slots.some((s) => eligible(r, [...s.eligiblePositions])))
  )
    throw Error("Missing bench eligibility");
  const placed = select(
    [...bench].sort((a, b) => Number(b.Rating) - Number(a.Rating)),
    open,
  );
  const missed = placed.filter((r) => r.posGroup !== "G");
  const best = new Set(
    select(
      [...starters, ...bench].sort(
        (a, b) => Number(b.Rating) - Number(a.Rating),
      ),
      slots,
    ),
  );
  const bad = starters.filter((r) => !best.has(r));
  // An open goalie slot is not a bench swap, even though it is not a miss.
  const alternatives = bench.length - placed.length;
  if (bad.length > alternatives) throw Error("Bad starts exceed alternatives");
  return { missed, bad, alternatives, starts: starters.length };
}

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
  const position = (r: DatabaseRecord) => String(r.dailyPos).toUpperCase();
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

  // A successful augmenting path keeps every previously accepted player.
  // Taking players in rating order therefore maximizes total value among
  // fullest feasible lineups. Stable ties favor actual starters.
  function select(players: DatabaseRecord[], pool: readonly Slot[]) {
    const edges = players.map((r) =>
      pool.map(
        (s) =>
          (Number(r.GS) === 1 && position(r) === s.position.toUpperCase()) ||
          eligible(r, [...s.eligiblePositions]),
      ),
    );
    const assigned = new Map<number, number>();
    function place(i: number, seen: Set<number>): boolean {
      for (let j = 0; j < pool.length; j++) {
        if (!edges[i]![j] || seen.has(j)) continue;
        seen.add(j);
        const current = assigned.get(j);
        if (current === undefined || place(current, seen)) {
          assigned.set(j, i);
          return true;
        }
      }
      return false;
    }
    return players.filter((_, i) => place(i, new Set()));
  }
  if (
    bench.some((r) => !slots.some((s) => eligible(r, [...s.eligiblePositions])))
  )
    throw Error("Missing bench eligibility");
  const missed = select(bench, open).filter((r) => r.posGroup !== "G");
  const best = new Set(
    select(
      [...starters, ...bench].sort(
        (a, b) => Number(b.Rating) - Number(a.Rating),
      ),
      slots,
    ),
  );
  const bad = starters.filter((r) => !best.has(r));
  const alternatives = bench.length - missed.length;
  if (bad.length > alternatives) throw Error("Bad starts exceed alternatives");
  return { missed, bad, alternatives, starts: starters.length };
}

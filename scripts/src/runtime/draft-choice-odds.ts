/** Plackett-Luce selection by published keeper grade. The five-grade, tenfold
 * pairwise odds are an explicit league-model assumption. Gumbel ordering
 * samples the same successive choices without replacement in one sort.
 */
export function draftChoiceCounts(
  candidates: readonly { id: string; grade: number; weight: number }[],
  slots: readonly { playerId?: string | null }[],
) {
  const draws = 512;
  const counts = slots.map(() => new Uint16Array(candidates.length));
  let seed = 295701;
  function uniform() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  }
  const takenAt = new Map<string, number>();
  slots.forEach((slot, i) => {
    if (slot.playerId) takenAt.set(slot.playerId, i);
  });
  // Sort by ID before drawing so a query refresh cannot change the projection.
  const stable = candidates
    .map((p, i) => ({ ...p, i, logWeight: p.grade * (Math.log(10) / 5) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const priorities = new Float64Array(candidates.length);
  const actual = candidates.map((p) => takenAt.get(p.id) ?? -1);
  for (let draw = 0; draw < draws; draw++) {
    const order: number[] = [];
    for (const p of stable) {
      const enters = uniform() < p.weight;
      priorities[p.i] = p.logWeight - Math.log(-Math.log(uniform()));
      if (enters) order.push(p.i);
    }
    order.sort((a, b) => priorities[b]! - priorities[a]!);
    let cursor = 0;
    for (const [i, slot] of slots.entries()) {
      while (
        cursor < order.length &&
        actual[order[cursor]!]! >= 0 &&
        actual[order[cursor]!]! < i
      )
        cursor++;
      // On a completed slot price the pre-selection opportunity; the recorded
      // player then leaves the pool. Open slots cannot consume a recorded pick.
      let next = cursor;
      if (!slot.playerId)
        while (next < order.length && actual[order[next]!]! >= 0) next++;
      const choice = order[next];
      if (choice === undefined) continue;
      counts[i]![choice] = counts[i]![choice]! + 1;
      if (!slot.playerId) {
        if (next === cursor) cursor++;
        else order.splice(next, 1);
      }
    }
  }
  return { counts, draws };
}

import fit from "./contract-era-choice-fit.json";

/** Simulate without replacement. Each round group uses a grade sensitivity
 * fitted to the actual choice among the players left on the league's board.
 */
export function draftChoiceCounts(
  candidates: readonly {
    id: string;
    grade: number;
    weight: number;
    eliteReturn?: boolean;
  }[],
  slots: readonly { pick: string; round: string; playerId?: string | null }[],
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
  const actual = candidates.map((p) => takenAt.get(p.id) ?? -1);
  const indexById = new Map(candidates.map((p, i) => [p.id, i]));
  const stable = candidates
    .map((_, i) => i)
    .sort((a, b) => candidates[a]!.id.localeCompare(candidates[b]!.id));
  const bestOther = Math.max(
    -Infinity,
    ...candidates
      .filter((p) => !p.eliteReturn && p.weight > 0)
      .map((p) => p.grade),
  );
  const extraSensitivity = Math.max(
    0,
    fit.openingComparison.topThree.logOddsPerGrade -
      fit.openingComparison.topFive.logOddsPerGrade,
  );
  const openingBonus = candidates.map((p) =>
    p.eliteReturn && Number.isFinite(bestOther)
      ? extraSensitivity * Math.max(0, p.grade - bestOther)
      : 0,
  );
  const priorities = new Float64Array(candidates.length);
  for (let draw = 0; draw < draws; draw++) {
    const remaining = new Set(
      stable.filter((j) => uniform() < candidates[j]!.weight),
    );
    let order: number[] = [];
    let previousRate: number | undefined;
    let previousOpening: boolean | undefined;
    let cursor = 0;
    for (const [i, slot] of slots.entries()) {
      const opening = Number(slot.round) === 1 && Number(slot.pick) <= 3;
      const rate =
        Number(slot.round) === 1
          ? opening
            ? fit.openingComparison.topFive.logOddsPerGrade
            : fit.firstRound.logOddsPerGrade
          : fit.laterRounds.logOddsPerGrade;
      if (rate !== previousRate || opening !== previousOpening) {
        order = [...remaining];
        for (const j of order)
          priorities[j] =
            rate * candidates[j]!.grade +
            (opening ? openingBonus[j]! : 0) -
            Math.log(-Math.log(uniform()));
        order.sort((a, b) => priorities[b]! - priorities[a]!);
        cursor = 0;
        previousRate = rate;
        previousOpening = opening;
      }
      while (cursor < order.length && !remaining.has(order[cursor]!)) cursor++;
      let next = cursor;
      // Preserve observed selections across gaps in the published order.
      if (!slot.playerId)
        while (
          next < order.length &&
          (actual[order[next]!]! >= 0 || !remaining.has(order[next]!))
        )
          next++;
      const choice = order[next];
      if (choice !== undefined) counts[i]![choice] = counts[i]![choice]! + 1;
      const remove = slot.playerId ? indexById.get(slot.playerId) : choice;
      if (remove !== undefined) remaining.delete(remove);
    }
  }
  return { counts, draws };
}

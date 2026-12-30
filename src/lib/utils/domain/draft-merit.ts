export function rankBalance(values: readonly number[], value: number) {
  if (
    !values.length ||
    !Number.isFinite(value) ||
    values.some((v) => !Number.isFinite(v))
  )
    throw Error("Expected finite observations");
  return values.reduce((s, v) => s + Math.sign(value - v), 0);
}

export function percentile(values: readonly number[], value: number) {
  return 50 + (50 * rankBalance(values, value)) / values.length;
}

/** Use a round on each side of the selection, including the selected player.
 * Pool adjacent windows that rise with draft depth (isotonic regression).
 * Every pick in a pooled block faces the same benchmark. */
export function slotExpectations(total: readonly number[], teamCount: number) {
  const blocks: { sum: number; size: number }[] = [];
  for (let i = 0; i < total.length; i++) {
    const window = total.slice(Math.max(0, i - teamCount), i + teamCount + 1);
    const block = {
      sum: window.reduce((s, x) => s + x, 0) / window.length,
      size: 1,
    };
    while (blocks.length) {
      const prev = blocks[blocks.length - 1]!;
      if (prev.sum / prev.size >= block.sum / block.size) break;
      blocks.pop();
      block.sum += prev.sum;
      block.size += prev.size;
    }
    blocks.push(block);
  }
  return blocks.flatMap(({ sum, size }) =>
    Array<number>(size).fill(sum / size),
  );
}

export type DraftContribution = {
  pick: number;
  total: number;
  retained: number;
};

/** Compare a selection with other nearby non-keeper picks in its own draft.
 * Include known unused picks at zero. Missing or disputed identities should
 * be resolved or excluded explicitly before calling this function. */
export function draftMerit(
  picks: readonly DraftContribution[],
  teamCount: number,
) {
  if (
    !Number.isInteger(teamCount) ||
    teamCount < 2 ||
    picks.some(
      (p) =>
        !Number.isInteger(p.pick) ||
        p.pick < 1 ||
        !Number.isFinite(p.total) ||
        !Number.isFinite(p.retained),
    ) ||
    new Set(picks.map((t) => t.pick)).size !== picks.length
  )
    throw Error("Invalid draft pool");
  const sorted = [...picks].sort((a, b) => a.pick - b.pick);
  const retained = sorted.map((p) => p.retained),
    total = sorted.map((p) => p.total);
  const expected = slotExpectations(total, teamCount);
  // Keep decimal ties across window sizes, well below stored impact precision.
  const surplus = sorted.map((p, i) =>
    Number((p.total - expected[i]!).toFixed(10)),
  );
  return new Map(
    sorted.map((p, i) => [
      p.pick,
      0.5 * percentile(surplus, surplus[i]!) +
        0.3 * percentile(retained, p.retained) +
        0.2 * percentile(total, p.total),
    ]),
  );
}

type Row = Record<string, unknown>;
const team = (r: Row) => String(r.gshlTeamId);
const teamPlayer = (r: Row) => team(r) + "|" + String(r.playerId);
export function scoreDraftPicks(
  picks: readonly Row[],
  totals: readonly Row[],
  splits: readonly Row[],
  opening: Map<string, Set<string>>,
  count: number,
) {
  const slots = new Map<number, Row[]>();
  for (const p of picks) {
    if (
      [true, "true", 1, "1"].includes(p.isSigning as string) ||
      !p.playerId ||
      !p.gshlTeamId ||
      !(Number(p.pick) > 0)
    )
      continue;
    const n = Number(p.pick);
    slots.set(n, [...(slots.get(n) ?? []), p]);
  }
  const players = new Map(
    totals
      .filter((t) => t.seasonType === "RS")
      .map((t) => [t.playerId, Number(t.Rating ?? 0)]),
  );
  const retained = new Map(
    splits
      .filter((t) => t.seasonType === "RS")
      .map((t) => [teamPlayer(t), Number(t.Rating ?? 0)]),
  );
  const valid = [...slots]
    .sort(([a], [b]) => a - b)
    .flatMap(([pick, rows]) => {
      const resolved =
        rows.length === 1
          ? rows
          : rows.filter((r) => opening.get(team(r))?.has(String(r.playerId)));
      if (resolved.length !== 1) return [];
      const r = resolved[0]!;
      return [
        {
          pickId: String(r._id ?? r.id),
          teamId: team(r),
          playerId: String(r.playerId),
          pick,
          total: players.get(r.playerId) ?? 0,
          retained: retained.get(teamPlayer(r)) ?? 0,
        },
      ];
    });
  const merit = draftMerit(valid, count);
  return valid.map((p) => ({ ...p, merit: merit.get(p.pick)! }));
}

/** Only expose selections that reconcile with the published season snapshot. */
export function publishedPickRatings(
  scores: readonly { pickId: string; teamId: string; merit: number }[],
  teamIds: readonly string[],
  published: number | null | undefined,
) {
  const owned = scores.filter((p) => teamIds.includes(p.teamId));
  if (!owned.length || published == null) return undefined;
  const mean = owned.reduce((sum, p) => sum + p.merit, 0) / owned.length;
  if (!(Math.abs(mean - published) < 1e-8)) return undefined;
  return new Map(owned.map((p) => [p.pickId, p.merit]));
}

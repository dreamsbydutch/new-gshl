/** Fit from chronological contract-era public frontend snapshots. Each sample
 * contains its season (s), draft picks and NHL stat lines. prior contains the
 * NHL lines preceding the first draft. Example: node this-file snapshot.json.
 * Only aggregate coefficients are emitted. Missing future seasons are censored;
 * a player absent from a completed outcome season produced zero surplus.
 */
import { readFileSync } from "node:fs";
const { samples, contracts, prior } = JSON.parse(
  readFileSync(process.argv[2], "utf8"),
);
const rows = samples
  .filter((x) => Number(x.s.year) >= 2022)
  .sort((a, b) => a.s.year - b.s.year);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const band = (grade) => Math.min(5, Math.max(0, Math.floor((grade - 45) / 8)));
// Exact ages, clamped to the observed range. Unknown ages use 28.
const MIN_AGE = 18,
  MAX_AGE = 40,
  AGES = MAX_AGE - MIN_AGE + 1;
const ageIndex = (age) =>
  Math.min(MAX_AGE, Math.max(MIN_AGE, age > 0 ? age : 28)) - MIN_AGE;
// Neighbouring ages share evidence with triangular weights (1/3, 2/3, 1).
const AGE_WINDOW = 2;
const PRIOR = 20;
const grades = Array.from({ length: 3 }, () => []);
const selections = Array.from({ length: 10 }, () => []);
const terms = Array.from({ length: AGES }, () =>
  Array.from({ length: 6 }, () => [0, 0, 0, 0]),
);
const opening = [],
  closing = [],
  keeperGroups = [],
  picksForOptions = [];
for (const [i, { s, picks, stats }] of rows.entries()) {
  const previous = i ? rows[i - 1].stats : prior;
  const prev = new Map(previous.map((x) => [x.playerId, x]));
  const rights = new Set(
    picks.filter((x) => x.isSigning).map((x) => x.playerId),
  );
  const slots = picks
    .filter((x) => !x.isSigning)
    .sort((a, b) => Number(a.pick) - Number(b.pick));
  const outcomes = new Map(stats.map((x) => [x.playerId, x.seasonRating]));
  const replacement = stats
    .map((x) => x.seasonRating)
    .filter(Number.isFinite)
    .sort((a, b) => b - a)[picks.length];
  const points = (id) =>
    25 * Math.max(0, (outcomes.get(id) ?? 0) - replacement);
  const pool = previous
    .filter((x) => !rights.has(x.playerId) && Number.isFinite(x.overallRating))
    .sort((a, b) => b.overallRating - a.overallRating);
  const size = Math.ceil(slots.length / 10);
  opening.push(mean(pool.slice(0, size).map((x) => x.overallRating)));
  closing.push(
    mean(
      pool.slice(slots.length - size, slots.length).map((x) => x.overallRating),
    ),
  );
  for (let h = 0; h < 3 && i - h >= 0; h++) {
    const base = i - h ? rows[i - h - 1].stats : prior;
    for (const x of base)
      if (Number.isFinite(x.overallRating))
        grades[h].push({
          age: x.age > 0 ? ageIndex(x.age) : null,
          grade: band(x.overallRating),
          y: points(x.playerId),
        });
  }
  const groups = new Map();
  for (const p of picks.filter((p) => p.isSigning && p.playerId)) {
    const history = prev.get(p.playerId);
    const deal = contracts.find(
      (c) =>
        c.playerId === p.playerId &&
        c.startDate <= s.startDate &&
        c.expiryDate >= s.startDate &&
        c.contractSalary > 0,
    );
    if (!deal || !Number.isFinite(history?.overallRating)) continue;
    const group = groups.get(p.gshlTeamId) ?? [];
    group.push({
      age: ageIndex(history.age),
      grade: band(history.overallRating),
      salary: deal.contractSalary,
    });
    groups.set(p.gshlTeamId, group);
  }
  keeperGroups.push(...groups.values());
  for (const [j, p] of slots.entries()) {
    selections[Math.min(9, Math.floor((10 * j) / slots.length))].push(
      points(p.playerId),
    );
    const x = prev.get(p.playerId);
    if (!x || !Number.isFinite(x.overallRating)) continue;
    const deal = contracts.find(
      (c) =>
        c.playerId === p.playerId &&
        c.seasonId === s.id &&
        c.signingStatus === "Drafted" &&
        c.signingDate >= s.startDate,
    );
    terms[ageIndex(x.age)][band(x.overallRating)][deal?.contractLength ?? 0]++;
    picksForOptions.push({
      depth: Math.min(9, Math.floor((10 * j) / slots.length)),
      age: ageIndex(x.age),
      grade: band(x.overallRating),
      deal,
    });
  }
}
// Count each matured first contract once, including when its rights were traded.
const rfaTerms = [0, 0, 0, 0],
  seen = new Set();
for (const deal of contracts) {
  if (
    deal.expiryStatus !== "RFA" ||
    !rows.some(({ s }) => s.endDate.slice(0, 4) === deal.expiryDate.slice(0, 4))
  )
    continue;
  const key = deal.playerId + deal.expiryDate;
  if (seen.has(key)) continue;
  seen.add(key);
  const extension = contracts.find(
    (c) =>
      c.playerId === deal.playerId &&
      c.signingStatus === "RFA" &&
      c.expiryDate > deal.expiryDate &&
      Math.abs(Date.parse(c.startDate) - Date.parse(deal.expiryDate)) <
        183 * 86400000,
  );
  rfaTerms[extension?.contractLength ?? 0]++;
}
const rounded = (x) => Math.round(x * 100) / 100;
// Weighted pool-adjacent-violators for a non-increasing sequence.
function nonincreasing(values, weights) {
  const blocks = [];
  values.forEach((v, i) => {
    blocks.push({ v, w: weights[i], n: 1 });
    while (blocks.length > 1 && blocks.at(-2).v < blocks.at(-1).v) {
      const b = blocks.pop(),
        a = blocks.pop(),
        w = a.w + b.w;
      blocks.push({ v: (a.v * a.w + b.v * b.w) / (w || 1), w, n: a.n + b.n });
    }
  });
  return blocks.flatMap((b) => Array(b.n).fill(b.v));
}
const smooth = (row) =>
  row.map((_, a) => {
    let s = 0;
    for (let d = -AGE_WINDOW; d <= AGE_WINDOW; d++)
      if (row[a + d] !== undefined)
        s += ((AGE_WINDOW + 1 - Math.abs(d)) / (AGE_WINDOW + 1)) * row[a + d];
    return s;
  });
// For each forecast horizon: smooth each grade band across neighbouring ages,
// shrink sparse cells toward the band's all-age mean scaled by the pooled
// value-weighted age factor, then require value to fall (never rise) with age.
const value = grades.map((obs) => {
  const sums = Array.from({ length: 6 }, () => Array(AGES).fill(0));
  const counts = Array.from({ length: 6 }, () => Array(AGES).fill(0));
  const bandMean = [0, 1, 2, 3, 4, 5].map((b) =>
    mean(obs.filter((x) => x.grade === b).map((x) => x.y)),
  );
  for (const { age, grade, y } of obs) {
    if (age === null) continue;
    sums[grade][age] += y;
    counts[grade][age]++;
  }
  const s = sums.map(smooth),
    n = counts.map(smooth);
  const expected = Array.from({ length: AGES }, (_, a) =>
    n.reduce((total, row, b) => total + row[a] * bandMean[b], 0),
  );
  const factor = nonincreasing(
    expected.map((e, a) =>
      e ? s.reduce((total, row) => total + row[a], 0) / e : 1,
    ),
    expected,
  );
  const curves = s.map((row, b) =>
    nonincreasing(
      row.map(
        (sum, a) =>
          (sum + PRIOR * bandMean[b] * factor[a]) / (n[b][a] + PRIOR),
      ),
      n[b].map((count) => count + PRIOR),
    ),
  );
  return Array.from({ length: AGES }, (_, a) =>
    curves.map((curve) => rounded(curve[a])),
  );
});
const keeperCost = mean(selections.at(-1));
// The cap buys the marginal keeper at a franchise. Value that alternative
// at entry using the prior keeper grade, net of its forfeited draft slot.
const marginalRates = keeperGroups
  .map((group) =>
    Math.max(
      0,
      Math.min(
        ...group.map(
          (k) => (value[0][k.age][k.grade] - keeperCost) / (k.salary / 1e6),
        ),
      ),
    ),
  )
  .sort((a, b) => a - b);
const capPointsPerMillion = rounded(
  marginalRates[Math.floor(marginalRates.length / 2)],
);
const optionTotals = selections.map(() => 0);
for (const { depth, age, grade, deal } of picksForOptions) {
  if (!deal) continue;
  let net = 0;
  for (let y = 1; y <= deal.contractLength; y++)
    net +=
      0.8 ** y *
      (value[Math.min(y, 2)][age][grade] -
        (capPointsPerMillion * deal.contractSalary) / 1e6 -
        keeperCost);
  optionTotals[depth] += Math.max(0, net);
}
console.log(
  JSON.stringify(
    {
      ages: [MIN_AGE, MAX_AGE],
      selections: selections.map((x) => rounded(mean(x))),
      options: optionTotals.map((x, i) => rounded(x / selections[i].length)),
      opening: rounded(mean(opening)),
      closing: rounded(mean(closing)),
      value,
      terms,
      rfaTerms,
      capPointsPerMillion,
    },
    null,
    2,
  ),
);

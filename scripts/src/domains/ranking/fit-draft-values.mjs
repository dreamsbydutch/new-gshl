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
const ageGroup = (age) => (age > 0 && age <= 26 ? 0 : age >= 32 ? 2 : 1);
const grades = Array.from({ length: 3 }, () =>
  Array.from({ length: 3 }, () => Array.from({ length: 6 }, () => [])),
);
const selections = Array.from({ length: 10 }, () => []);
const terms = Array.from({ length: 3 }, () =>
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
        grades[h][ageGroup(x.age)][band(x.overallRating)].push(
          points(x.playerId),
        );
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
      age: ageGroup(history.age),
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
    terms[ageGroup(x.age)][band(x.overallRating)][deal?.contractLength ?? 0]++;
    picksForOptions.push({
      depth: Math.min(9, Math.floor((10 * j) / slots.length)),
      age: ageGroup(x.age),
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
const value = grades.map((h) =>
  h.map((a) =>
    a.map((xs, b) => {
      const all = h.flatMap((cohort) => cohort[b]);
      return rounded(
        (xs.reduce((s, x) => s + x, 0) + 20 * mean(all)) / (xs.length + 20),
      );
    }),
  ),
);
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

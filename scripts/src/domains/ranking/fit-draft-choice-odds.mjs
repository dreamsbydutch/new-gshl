/** Fit conditional draft-choice probabilities from a local snapshot. Inputs match
 * fit-draft-values.mjs; the final completed draft need not have outcome stats.
 * Write stdout to scripts/src/runtime/contract-era-choice-fit.json.
 */
import { readFileSync } from "node:fs";

const { samples, prior } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const drafts = samples
  .filter(({ s }) => Number(s.year) >= 2022)
  .sort((a, b) => a.s.year - b.s.year);
if (drafts[0]?.s.year != 2022 || drafts.length < 2)
  throw Error("Supply contiguous contract-era drafts starting in 2021-22");
const seasons = drafts.map(({ s, picks }, i) => {
  if (Number(s.year) !== 2022 + i) throw Error("Missing draft season");
  const previous = i ? drafts[i - 1].stats : prior;
  const pool = new Map(
    previous
      .filter((p) => p.playerId && Number.isFinite(p.overallRating))
      .map((p) => [p.playerId, p.overallRating]),
  );
  for (const pick of picks) if (pick.isSigning) pool.delete(pick.playerId);
  const slots = picks
    .filter((p) => !p.isSigning)
    .sort((a, b) => Number(a.pick) - Number(b.pick));
  if (!slots.length || slots.some((p) => !p.playerId || !(Number(p.pick) > 0)))
    throw Error("Incomplete draft order for " + s.year);
  const numbers = new Map();
  for (const p of slots)
    numbers.set(Number(p.pick), (numbers.get(Number(p.pick)) ?? 0) + 1);
  const events = [];
  let ambiguous = 0;
  for (const pick of slots) {
    if (numbers.get(Number(pick.pick)) > 1) {
      pool.delete(pick.playerId);
      ambiguous++;
      continue;
    }
    const selected = pool.get(pick.playerId);
    if (selected === undefined) continue;
    const grades = [...pool.values()];
    const best = Math.max(...grades);
    events.push({
      overall: Number(pick.pick),
      firstRound: Number(pick.round) === 1,
      gaps: grades.map((x) => x - best),
      chosenGap: selected - best,
    });
    pool.delete(pick.playerId);
  }
  return {
    startYear: Number(s.year) - 1,
    total: slots.length,
    ambiguous,
    events,
  };
});

// Conditional log likelihood for the observed player versus every rated player
// remaining. Subtracting the best grade keeps exponentials bounded.
function evaluate(events, beta) {
  let loss = 0,
    gradient = 0;
  for (const { gaps, chosenGap } of events) {
    let mass = 0,
      weighted = 0;
    for (const gap of gaps) {
      const weight = Math.exp(beta * gap);
      mass += weight;
      weighted += weight * gap;
    }
    loss += Math.log(mass) - beta * chosenGap;
    gradient += weighted / mass - chosenGap;
  }
  return { loss: loss / events.length, gradient: gradient / events.length };
}
function fit(events) {
  if (!events.length || events.every((e) => e.chosenGap === 0))
    throw Error("Insufficient draft-choice variation");
  let low = 0,
    high = 1;
  while (evaluate(events, high).gradient < 0) high *= 2;
  for (let i = 0; i < 36; i++) {
    const mid = (low + high) / 2;
    if (evaluate(events, mid).gradient < 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}
const train = seasons.slice(0, -1).flatMap((s) => s.events);
const test = seasons.at(-1).events;
const all = seasons.flatMap((s) => s.events);
const rounded = (x) => Number(x.toFixed(8));
function summary(subset) {
  const training = train.filter(subset),
    validation = test.filter(subset),
    full = all.filter(subset);
  const beta = fit(full),
    trainBeta = fit(training);
  return {
    logOddsPerGrade: rounded(beta),
    picks: full.length,
    validationPicks: validation.length,
    trainingLogOddsPerGrade: rounded(trainBeta),
    validationLogLoss: rounded(evaluate(validation, trainBeta).loss),
    oldValidationLogLoss: rounded(evaluate(validation, Math.log(10) / 5).loss),
  };
}
// Score all candidate training windows on identical held-out opening choices.
// Hold out an entire draft at a time so later picks from that draft cannot train the fit.
function openingFit(lastTrainingPick) {
  const subset = (e) => e.firstRound && e.overall <= lastTrainingPick;
  const full = all.filter(subset);
  const scores = [1, 3, 5].map((lastPick) => ({
    lastPick,
    picks: 0,
    totalLoss: 0,
  }));
  for (const season of seasons) {
    const beta = fit(
      seasons
        .filter((s) => s !== season)
        .flatMap((s) => s.events)
        .filter(subset),
    );
    for (const score of scores) {
      const events = season.events.filter(
        (e) => e.firstRound && e.overall <= score.lastPick,
      );
      if (!events.length) continue;
      score.totalLoss += evaluate(events, beta).loss * events.length;
      score.picks += events.length;
    }
  }
  return {
    picks: full.length,
    logOddsPerGrade: rounded(fit(full)),
    leaveOneDraftOut: scores.map(({ lastPick, picks, totalLoss }) => ({
      lastPick,
      picks,
      logLoss: rounded(totalLoss / picks),
    })),
  };
}
console.log(
  JSON.stringify(
    {
      byDraft: seasons.map((s) => ({
        startYear: s.startYear,
        open: s.total,
        rated: s.events.length,
        ambiguous: s.ambiguous,
      })),
      openingComparison: {
        topThree: openingFit(3),
        topFive: openingFit(5),
        wholeRound: openingFit(Infinity),
      },
      pooled: summary(() => true),
      firstRound: summary((e) => e.firstRound),
      laterRounds: summary((e) => !e.firstRound),
    },
    null,
    2,
  ),
);

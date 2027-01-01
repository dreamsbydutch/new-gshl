---
name: gshl-ranking
description: >-
  Change, tune, audit or explain a GSHL number: player and team grades, NHL
  value, keeper overall and salary, draft and trade points, weekly power, the
  owner ladder, or a rating that looks wrong.
metadata:
  short-description: Maintain ranking and power behavior
---

# GSHL ranking and power

## 1. Trace the number to its model

Several models publish similar-looking 0-100 numbers. Find the code that writes
the exact field in question before reading theory or changing a weight.

| Number | Code | `docs/RANKING.md` section | Nearest test |
| --- | --- | --- | --- |
| Player day | `scripts/src/runtime/player-day-grade.ts` | Current fantasy performance scale | `scripts/src/domains/ranking/player-day-grade.test.ts` |
| Player week, split, total, career | `scripts/src/domains/ranking/period-grades.ts` | Current fantasy performance scale | `scripts/src/domains/ranking/period-grades.test.ts` |
| Signed contribution | `scripts/src/integrations/ranking/uniform-impact.ts` | Uniform GSHL category contribution | `scripts/src/domains/ranking/uniform-impact.test.ts` |
| Team day, week, season | `scripts/src/domains/ranking/team-period-grades.ts` | Published team ratings | `scripts/src/domains/ranking/team-period-grades.test.ts` |
| Weekly and preseason power | `scripts/src/domains/power/team-power.ts` | Entering-week power | `scripts/src/domains/power/team-power.test.ts` |
| Player Overall (`currentRating`) | `scripts/src/runtime/player-overall.ts` | Player Overall | `scripts/src/runtime/player-overall.test.ts` |
| Contract Value (`overallRating`) and salary | `scripts/src/runtime/keeper-talent.ts` | Keeper overall and annual base salary | `scripts/src/runtime/keeper-talent.test.ts` |
| Draft and trade points | `scripts/src/runtime/draft-pick-values.ts` | Contract-era draft and trade points | `src/lib/utils/features/draft-pick-values.test.ts` |
| NHL season, scored in GSHL categories (`seasonRating`) | `positionalNhlRating` in `scripts/src/domains/ranking/period-grades.ts` | Current fantasy performance scale | `scripts/src/domains/ranking/nhl-fantasy-impact.test.ts` |
| Stored NHL season value, no longer shown (`hockeyRating`) | `scripts/src/commands/ratings/rebuild-nhl-hockey-overall.ts`; policy in `docs/product/nhl-hockey-overall-production-policy.md` | Independent NHL Season Value | `scripts/src/domains/ranking/nhl-overall-rating.test.ts` |
| Owner ladder | `src/lib/utils/features/owner-rankings.ts` | Published team ratings | `src/lib/utils/features/owner-rankings.test.ts` |

`scripts/src/runtime/RankingEngine/` (`config.js` and the `*-pure.js` files) is
the legacy profile. It still feeds some operator adapters, including the nightly
NHL refresh, and `PowerRankingsAlgo.js` still runs under the power publisher.
Tune it only when the trace ends there.

## 2. Read only the matching section

`docs/RANKING.md` is about 40k tokens and mixes shipped behavior with research
that never shipped. List headings with `grep -n '^##' docs/RANKING.md`, then
read the one section by line range. For fantasy stat lines, keeper overall or
base salary, read [the ratings handoff](../../../docs/RATINGS-HANDOFF.md) first.

## 3. Change it

1. Name the affected positions, season types, comparison pools and small-sample
   cases.
2. Register a new or changed scale in
   `src/lib/utils/domain/rating-versions.ts` first. Readers leave an
   unregistered version ungraded, and Convex writes reject it.
3. Add or update the smallest representative numerical fixture, then run the
   nearest test with `npx tsx --test <file>`.
4. After a change under `scripts/src/runtime/` or `scripts/src/domains/`, run
   `npm run ranking-engine:check`. It already contains every `test:power` test,
   but few of the grade, keeper and draft tests above, so run those directly.
5. Update the section you read when shipped behavior changed.

Week N results may affect Week N+1 power and never rewrite Week N's entering
snapshot. Keep a recalibration inside the model responsible for the behavior.

## 4. Report

Give expected score and rank movement by affected cohort, and say whether stored
rows now need regrading. Recomputing or publishing production ratings is a
separate authorized operation: use `gshl-data-operations`.

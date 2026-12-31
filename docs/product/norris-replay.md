# Norris · Phase 5

Keep equal weights on the defense corps' season totals across active
skater categories. The current score tracks weekly category performance
closely (mean full-season rank correlation .944). A weekly component adds
little and would require maintaining weekly defense splits. The current
scorer already has the necessary season splits.

## Historical replay

Use regular-season player days from the local effective archive, filtering
to defensemen with GP = 1 and the shared counted-lineup predicate. Group by
team and week. Recompute points from goals and assists. Apply the shared
tie-aware percentile within each category and average across categories.
For the weekly variant, average those weekly scores. For the rate variant,
divide each team's category totals by its defense starts before ranking.

At each cutoff, use completed weeks through the indicated fraction of the
schedule. Compare ranks with average weekly category performance over the
remaining weeks using Spearman correlations, weighting each season equally.
The last column counts first-half top-four teams that also placed in the
top four for second-half weekly performance. Break score ties for those
counts by standings then team ID. These are model comparisons, not votes.

| Scoring | Quarter | Half | Three quarters | Halfway top-four overlap |
| --- | ---: | ---: | ---: | ---: |
| Season totals | .482 | .497 | .499 | 25/48 |
| 75% totals, 25% weekly | .471 | .499 | .510 | 26/48 |
| 50% totals, 50% weekly | .481 | .492 | .511 | 25/48 |
| Weekly only | .450 | .471 | .499 | 24/48 |
| Exclude points where active | .482 | .480 | .486 | 25/48 |
| 75% totals, 25% per start | .459 | .465 | .518 | 23/48 |
| Per start only | .255 | .264 | .356 | 21/48 |

The 25% weekly blend improved halfway correlation in five of 12 seasons.
Using remaining season totals as the target instead, both it and the
current score averaged .497 at halfway. Adding 25% per start reduced
correlation with start volume from .685 to .574 but changed five finalist
places. It would shift the award toward efficiency. The weekly benchmark
itself favors weekly scoring, and predictive accuracy is only a diagnostic
for an award based on completed production.

## Reconciliation

Across 2014–15 through 2025–26, 3,842 team-weeks yielded 184 team-seasons.
Five team totals differed from saved inputs across seasons ending in 2017,
2022 and 2024. The differences involved goals, assists, derived points and
shots. Seven scores differed by more than .00001 because category ranks
depend on peers. All 12 leaders and 48 top-four places matched.

Excluding those three seasons reproduced all 136 remaining scores.
Halfway correlations were .443 for totals, .449 with 25% weekly credit
and .408 with 25% per-start credit.

Comparing the archive's original and effective player days identified
correction deltas matching every discrepancy. Changes below go from
the saved totals to effective totals. Points follow goals plus assists.

| Team | Correction date | Change |
| --- | --- | --- |
| Sauce Puck | 2016-11-08 and 2016-11-12 | −1 goal, −1 shot, +1 assist |
| Oxford Dandellions | 2016-12-01 | −1 assist |
| Dirty F & Gs | 2017-03-06 | −1 assist |
| Robert Thomas | 2021-12-12 | +1 assist |
| Dirty F & Gs | 2023-11-30 | +1 assist |

These matches explain the numeric differences. They do not establish
exactly when a correction reached each published split. Do not reverse
other corrections or manually patch team totals to force a match.

# Calder · Phase 5

Keep the current weights. The historical mix had the smallest absolute
association with draft capital among the variants tested. That matters if
the award should reward a strong draft regardless of starting picks.
It does not establish which mix best predicts award votes.

## Published results

The shared calderScore function reproduced all 172 published scores from
2015–16 through 2025–26 using saved draft components covering 2,367 open
selections. The first season (2014–15) used mean pick merit and is excluded.
An older research export disagreed with 84 of 184 saved scores across all
12 seasons, so this comparison uses published snapshots throughout.

Weights below are percentages for efficiency, production and depth.
Correlations are within-season Spearman coefficients averaged equally
across seasons. Capital is the sum of expected production at the team's
slots. Production is itself a scoring input, so its correlation measures
emphasis, not independent validation.

| Mix | Capital | Production | Seasons with different leaders |
| --- | ---: | ---: | --- |
| Current 50 / 37.5 / 12.5 | +.044 | .867 | — |
| 62.5 / 25 / 12.5 | −.062 | .786 | 2022, 2025 |
| 37.5 / 50 / 12.5 | +.132 | .925 | 2022, 2025 |
| No depth (4 to 3) | +.060 | .880 | 2020, 2022 |

Years indicate season ends. Resolving the 2022 tie counts as a change.
Depth tracks efficiency closely (.810), but removing it also changes
the 2020 lead. These small differences give little reason to recalibrate.

## Reconciliation with the older export

All 2,643 open picks matched by pick ID, slot, player and team. For the
2,367 picks with detailed insights, summing saved slot expectation and
surplus gives the implied impact. On 1,144 picks it differed from the
December 29 research totals by more than .001, the combined rounding
tolerance. The earlier totals cannot reproduce the later published inputs.

Replaying the shared grading functions with those implied totals and
the first season's saved pick merits reproduced all 184 team scores within
.000001. This verifies the saved grading arithmetic. It does not validate
the underlying player feed independently. Eight equal-score cases had
sequential saved ranks where the shared ranking function now assigns ties.
Review 2018–19's third place and 2023–24's fourth place before rewriting
historical results. No first-place team changes under the shared tiebreak.

## Draft-day decisions

No eligible frozen board exists for these seasons. The usual 40 / 30 / 10
weights are divided by .8 when the 20% decision grade is missing. Using
a board trained on later outcomes would leak information into the replay.

With a board, a trailing team needs a decision advantage greater than
four times its historical score deficit to pass the leader. That threshold
was only 5.36 points for the 2025 runner-up. At the first eligible draft,
check board coverage and compare rankings with and without decisions from
the same saved components before changing that weight.

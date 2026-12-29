# Goalie replacement calibration

## Decision

The [depth replay](depth/README.md) supported adopting the three-year
reference for projected ability while modeling opportunity separately.
Among 84 projected returners for 2026–27, 83 would have positive rates,
compared with 65 under the hybrid #55 policy. Forecasting the recorded
scale accurately does not establish the market value of an available goalie.

## Method

The [hybrid](../README.md) already adjusts saving and shot quality. Keep
that adjustment and all skater rates fixed. For each season the #55
forecast takes projected goalie ability above average, subtracts the
55th-highest projected ability in the prior-appearance pool, then adds
the shot-quality correction. The tested ranks are 48, 55, 60, 64, 70, 75
and 80. Historical organization lists are unavailable. The same 335 rated
returner seasons are scored in every arm. The 2026–27 organization snapshot
had only 79 supported goalies, making #80 unsuitable as a live rule.

Recorded contributions use a season-specific reference based on depth
by played minutes. This can move sharply. The observed all-rated goalie
mean ranged from 0.060 to 0.533 goals above replacement per 60 across
the five scored seasons. The mean3 rule adds the mean of the previous
three completed annual rates to projected ability above average, keeping
the same quality correction. Each annual rate is total recorded goalie
GAR times 60 divided by total rated minutes. Give each year equal weight.
No target-year observations enter this estimate. Divide by 6.08 for wins.

Mean5 and mean10 extend that history. Blend5 splits the difference between
rank55 and mean5. Taper arms multiply the mean3 adjustment from #55 by
the smaller of one and prior minutes divided by the stated cap. Those
arms were introduced after viewing the depth results. Untapered offsets
preserve goalie rate order. Changes to total WAR order reflect workload
and relative value against other positions.

## Findings

- [Pooled](pooled.csv) goalie RMSE fell 18.78%, from 2.772 to 2.251 WAR.
  Mean error moved from −1.307 to −0.095. MAE fell from 2.094 to 1.753.
  This compares to the hybrid with #55, not to unmodified production.
- [Season results](seasons.csv) favored mean3 in four of five seasons.
  The exception was 2022–23, when mean3 overpredicted by 1.46 WAR on
  average. Removing any one season left a 12.4% to 25.5% gain in pooled
  RMSE. [These checks](robustness.csv) omit scores, not training years.
- The [first three years](early.csv) favored mean5. The [last two](recent.csv)
  favored mean10. Treat mean3 as the pooled winner, not a validated optimal
  window. All models were compared retrospectively.
- At ranks 1–32 in actual rated minutes (157 observations), RMSE fell
  from 3.64 to 2.82. For ranks 33–64 (143), it fell from 1.75 to 1.65.
  For rank 65 and below (35), it rose from 1.18 to 1.26. The latter group
  averaged −0.01 recorded WAR against +0.48 projected. These are outcome
  groups, not preseason role labels. The prior_low group instead had under
  600 prior minutes. Its RMSE improved from 2.10 to 1.83. Boundary is
  preseason ability ranks 51–59. None of these groups identifies waiver
  availability directly.
- [Overall](overall.csv) across 3,465 player-seasons, RMSE fell from 1.237
  to 1.130 WAR. The [top 50](rankings.csv) included 102 projected goalies
  versus 97 recorded across five seasons, up from 23. The overlap across
  all positions rose from 116 to 129 of 250. Actual minutes are used for
  these player comparisons. [Team](teams.csv) prior-roster wins correlation
  only moved from .599 to .600. A near-common team-level offset is expected
  because teams play similar total goalie minutes.
- [Partial season](partial.csv) through December 28, 2026 showed 1.487 to
  1.220 WAR RMSE for 58 goalies. Mean10 had the lowest error at 1.191.
  [All-position results](partial_rankings.csv) use 644 matches. These
  are reconstructed preseason forecasts applied to observed minutes.

[Forecasts](forecast.csv) are preseason WAR/60, with prior minutes in work
and preseason ability rank in pre_rank. [Shifts](shifts.csv) gives untapered
changes in WAR/60 and WAR over 3,000 minutes relative to #55. The mean3
adjustment for 2026–27 is about +1.54 wins over 3,000 minutes. No live
ratings, underlying shot values or signed contracts were modified.

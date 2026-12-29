# Recorded WAR adjustment strengths

## Recommendation

The historical release uses 80% of the reserve plus positional conversion adjustment and 20% of original recorded WAR. Independent validation on new seasons remains open. The 75% to 85% region offers similar team
results. The 80% choice minimizes the average absolute annual reserve
WAR/60 on the grid. It is close to the 90% peak for team correlation,
without moving the highest cumulative goalie below tenth. Top-place counts
are diagnostic. There is no target quota.

The score gain over production is 0.00502 (paired 95% interval 0.00102
to 0.01129). The gain over half strength is 0.00095 (-0.00026 to 0.00273).
The data do not resolve an exact optimum. The 80% rate yields 216 of 900
annual top-50 places for goalies, including six in 2016-17 compared with
38 recorded and 18 at half strength. The highest goalie total in that
season falls from 13.32 to 7.75 WAR. The 80% adjustment also changes forward
and defenseman values through positional conversion.

## Method

The [parent replay](../README.md) defines the eligible population, data
limitations and component formulas. Interpolate recorded and reserve_conversion
WAR at each five-point step from 0% to 100% before ranking. All 18 seasons
and the three original checkpoints reconcile with the prior results.
The reserve method and positional multipliers fall back to production for
the first three seasons. The earliest seasons have reduced data coverage.

- [Summary](summary.csv) covers 13,325 rated player-seasons and 554 club
  seasons. Score is the equal-weight mean of annual team correlations
  with wins, points and goal differential. These outcomes overlap and
  are not independent. Win RMSE is the mean annual error in centered
  team wins per 82 games using centered team WAR directly. Depth rate
  is pooled WAR per 60 for rated third-or-lower goalies. Depth absolute
  rate averages absolute seasonal group rates with equal year weights.
- [Annual results](annual.csv) and [cumulative counts](career.csv) show
  goalie representation. Cumulative rankings cover the archive window.
  Repeat RMSE compares goalie rates to the next recorded season, which
  retains the old scale. It is lowest at 65% and does not measure the
  correctness of historical attribution.
- [Team correlations](teams.csv) report current and next season results.
  [Rolling selection](rolling.csv) starts with the three target years
  ending 2012-14 and picks a strength using earlier scores only. For
  2015-26 it averaged 0.94276 versus 0.93778 for recorded, 0.94234 at
  50%, 0.94331 at 80% and 0.94335 at 90%. Earlier research used these
  data, so this remains a retrospective exercise.
- [Omission checks](sensitivity.csv) drop one scored year without refitting.
  90% leads in 12 of 18 checks. [Paired score differences](comparison.csv)
  and [individual correlations](intervals.csv) use 10,000 paired season
  resamples. Intervals omit selection, refitting, dependence between
  seasons and multiple comparisons. The strongest score is at 100% for
  2008-09 through 2013-14, 90% for 2014-15 through 2019-20 and 70% for
  2020-21 through 2025-26.

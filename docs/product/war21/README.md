# WAR 2.1 research replay

## Decision

The 2026-27 release uses forward_split_blend. Only forward estimates change.
References to production in this replay refer to the WAR 2.0 baseline.
The v21 column is the full experimental split. The full split improved defenseman defensive
process RMSE from 3.186 to 3.084 goals but raised their overall WAR RMSE
by 2.76%. Across all positions, the full split raised error by 0.36%.
It projected just three defenseman places in five annual league-wide
top 50s, compared with 11 for production and 18 recorded.

The exploratory forward_split_blend lowered all-player RMSE from 1.1303
to 1.1151 and raised rank correlation from 0.535 to 0.555. It improved
four seasons and reduced pooled error by 0.42% to 1.98% in the five
omission checks. The prior-roster points correlation moved from 0.588
to 0.591. Forward_reference alone had slightly lower RMSE (1.1142), but
only 126 top-50 hits compared with 132 for forward_split_blend and 129
for production. The forward blend still needs independent validation on fresh observations.

## Method

Rebuild production WAR 2.0 at each annual origin. Match all 893 bundled
2026-27 forecasts before applying current-season observations. The sample
uses prior NHL appearances with recorded outcomes. It excludes unobserved
prospects and players using the missed-season fallback.

The initial training seasons end in 2020 and 2021. Fit each position and
target independently, expanding through the prior season only. For each
skater, reconcile the outcome with the sum of offensive process plus
finishing, defensive process and penalties. Fit standardized ridge models
for those three rates with an intercept, weights proportional to minutes
and penalty equal to sample size. Goals per 60 remain unrounded until export.

- Attack uses aging, shooting, assists, power play, context and recent
  offensive process plus finishing. The discipline model uses aging,
  workload and penalties. The extra rate histories use up to three prior
  years weighted 1, 0.65 and 0.4 with 300 minutes of shrinkage.
- Defense uses the prior WAR inputs plus [lineup-adjusted shot prevention
  and stabilized process, shot volume, quality and lineup effects](../war2/defense/metrics/README.md).
  These estimate defensive associations, not assignment-level responsibility.
- Add the three predicted rates. Center within position using prior minutes
  of the preseason candidates, then add the last three seasons' average
  annual positional GAR/60. Each annual rate is minute-weighted. This
  calibrates to recorded contribution and does not establish the value of
  an available free agent. Preserve the production goalie calculation.
- Use actual minutes and 6.08 goals per win for player scoring. These
  comparisons isolate ability given exposure. They do not test forecasting
  injuries, minutes or the in-season blend. Season labels are ending years.

## Comparisons

The primary model is v21. Hybrid is production WAR 2.0. Depth21 substitutes
the historical depth reference. Plain_split omits the new defensive signals.
Defense_update adds just the centered defensive forecast difference to
production. Blend averages production and v21 for both skater positions.

Exploratory follow-ups after the initial scores include forward_blend
(average for forwards only), recenter (reset production position means
without changing relative rates), forward_reference (reset forwards only)
and forward_split_blend (average recentered production and v21 for forwards
only). Forward-only variants retain production defensemen and goalies.

## Files

- [Results](results.csv) give pooled WAR errors, forecast minus actual bias,
  mean annual Spearman correlations and top-50 overlap. Wins count seasons
  with lower RMSE than production. Full includes 2021-22 through 2025-26,
  recent the last two completed seasons. The date identifies partial data.
- [Components](components.csv) give errors in goals before positional
  calibration. [Offsets](offsets.csv) are goals per 60.
- [Team correlations](teams.csv) use previous roster minutes or observed
  roster minutes over 82 games and the matched subset. Coverage measures
  the share of minutes included. Neither uses the live lineup allocator.
- [Top 50](top50.csv) counts positions in league-wide rankings.
- [Intervals](intervals.csv) resample player histories in pairs 5,000
  times. Values are 95% percentile limits on percentage change in RMSE.
  Negative means lower error. [Sensitivity](robustness.csv) excludes one
  scored season at a time without changing the training history.
- [Forecasts](forecast.csv) are WAR per 60 by public NHL ID. The app consumes full-precision goals per 60.

These seasons have supported earlier research. Model choice, common season
shocks and refitting uncertainty are outside the bootstrap intervals.

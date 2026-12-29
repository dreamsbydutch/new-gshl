# Defenseman feature replay

Keep production WAR 2.0. The five additions together increased WAR RMSE in
every completed season. The model found 131 of 250 top-50 places versus
128 for production, while average rank correlation fell from 0.4372 to
0.4353. Signed forecast minus actual bias increased from +0.0332 to +0.0436
WAR. The comparison through December 28 also showed no improvement in bias
or RMSE. None of the five individual or five leave-one-group-out variants
beat production on pooled RMSE.

## Method

Use the [defense calibration population](../README.md) and prior-season
event, pair and native component archives. Refit the existing standardized,
minutes-weighted residual ridge with each additional feature set. Keep its
penalty, replacement policy and all existing features fixed. The first
forecast (season ending 2022) trains on 2020 and 2021. Each later forecast
adds only completed outcomes. Reproduce the unextended hybrid at every
origin and verify all 283 current defense rates against the production file.
Actual minutes convert both rates to WAR using 6.08 goals per win. This
isolates rate prediction from availability and lineup selection.

- Pairing adds the top defense partner's quality weighted by shared time,
  partner concentration, reliance and its interaction with the existing
  away-from-teammate result. That existing measure can include a forward.
- Matchups adds time-weighted opposing forward offense, exposure to the
  highest fifth of prior offensive process rates, and interactions with
  workload and penalty killing. These are deployment proxies. They do not
  measure zone starts or a coach's matchup intent.
- Style uses positive offensive process, positive defensive process with
  penalty killing, two-way production and offense by workload.
- PP interacts power-play usage with unit expected goals, individual offense
  and assists, and adds usage change when consecutive observations exist.
  Missing changes default to zero. Assists include all strengths.
- Decline uses years past 30 and interactions with defensive process,
  workload and workload trend. The existing age and age-squared terms stay.

Partner and matchup time shares use 7200 and 21600 seconds of shrinkage
respectively. Partner and opponent quality and special-team usage use 400
and 300 minutes of shrinkage respectively. These are predictive associations.

## Outputs

[Results](results.csv) give pooled errors, season-average Spearman correlation,
top-50 overlap counts and seasons beating production on RMSE. Positive percent
changes mean higher error. Early covers 2021-22 through 2023-24 and recent
covers 2024-25 and 2025-26. The partial comparison covers 209 rated returners.
The seasons informed prior development, so this is retrospective.

[Intervals](intervals.csv) give exploratory 95% percentile intervals for
percent RMSE changes from 5,000 paired resamples of entire player histories.
They do not account for shared season shocks, model refitting or multiple tests.

[Subgroups](subgroups.csv) use the prior age of at least 30 or top quartile
of each exposure among preseason candidates before observing return status.
Role features cut error by 0.035% in heavy penalty killers but raised it
by 0.034% in heavy power-play users. The dedicated PP model raised error by
0.35% for heavy users. Decline raised error by 0.34% among older defenders.

# NHL wins above replacement

> Retired January 1, 2027. The app now uses [hockey talent](hockey-v35.md) and the [hockey season rating](hockey-season.md). This page is kept as a research record; the code and data files it names were removed from the repository.

The [release screen](nhl-war-release-screen.md) compares finishing, goalie
reliability, replacement depth and defensive penalties on recent seasons.

## Unit conversion

Recorded skater WAR for 2008-09 through 2026-27 uses the [80% WAR 2.2 blend](war22/blends/README.md).
Recorded goalies use the [quality score](#recorded-goalie-quality) below. The
WAR 2.2 goalie formula described here still drives goalie projections.
Each annual entry in nhl-war22.json is keyed by season start. For goalies
add the reserve minus original gap times hours played to raw GAR. For all
positions multiply that adjusted value by the position coefficient. Blend
80% of this result with 20% of raw GAR. The first three seasons are unchanged
during model warmup. Seasons outside the calibration keep raw GAR.

For 2026-27 the position coefficients and reserve reference are frozen
from completed seasons. The nightly export divides the ranked goalies'
total saving component by their total official hours at the same cutoff.
This rate replaces the original gap in the formula above. The player
leaderboard and contract views use that snapshot together. The partial
season has no final team game count, so WAR/82 remains blank.

The app applies this calculation to recorded player, team, contract and
last-season comparisons before ranking or aggregation. Source ratings in
Convex stay intact. The display divides resulting goal equivalents by 6.08.
Projected WAR and nightly ability use the calibration below. Add and sort before
rounding. Unrated players remain blank. Fantasy
keeper grades, salaries and goals above average retain their original units.

I estimated the conversion using all 160 completed NHL team-seasons from
2021-22 through 2025-26. For each team let d be final goal differential and
w be regular-season wins including overtime and shootouts. The slope of wins
on differential is sum(d * (w - 41)) / sum(d * d). Each 32-team season has
82 games per club and a zero-sum differential. The inverse slope is 6.08122
goals per win, with single-season values from 5.77 to 6.54. This is an
empirical scale for contributions, not a prediction of a team's record.
Hold the factor fixed across seasons and positions for comparability.

Official NHL standings snapshots used for the fit are
[2022](https://api-web.nhle.com/v1/standings/2022-05-01),
[2023](https://api-web.nhle.com/v1/standings/2023-04-14),
[2024](https://api-web.nhle.com/v1/standings/2024-04-18),
[2025](https://api-web.nhle.com/v1/standings/2025-04-17) and
[2026](https://api-web.nhle.com/v1/standings/2026-04-16).

## Recorded goalie quality

Skater process values are shrunk toward average when ice time is thin, but
goalie saving was an unshrunk result, so goalies crowded the leaderboard. For
each goalie season, `recordedSeasonWarGoals` computes:

```text
above average = GAR - season saving rate * hours
reliability   = minutes / (minutes + 3857)
WAR goals     = G win multiplier * (above average * reliability + reserve rate * hours)
```

- **Quality.** The 3,857 minutes come from splitting 1,233 rated goalie seasons
  into goalie differences and shot-outcome chance. A 3,600-minute season keeps
  48% of its gap from average and a 900-minute season keeps 19%.
- **Roster role.** Minutes earn the gap between an average goalie and the
  previous three seasons' third-or-lower goalies.
- **Importance.** The multiplier is the existing WAR 2.2 regression of prior
  seasons' team wins on forward, defense and goalie value.

No leaderboard quota or matched spread was imposed. For 2011-12 through 2025-26,
comparing the top 12 forwards, 6 defensemen and 1 goalie per team by ice time:

| Score | F SD | D SD | G SD | Goalies in annual top 20 / 50 / 100 |
|---|---:|---:|---:|---:|
| WAR 2.2 | 1.19 | 1.15 | 2.20 | 6.7 / 12.0 / 17.5 |
| Goalie quality | 1.19 | 1.15 | 1.12 | 1.1 / 3.1 / 7.9 |

Recorded goalie WAR is defined as how well the goalie played, not what the
results were worth that year. It therefore credits less than the results
produced. From 2012-13, mean correlation of team value with same-season points falls from 0.930 to 0.889.
With next-season points it rises from 0.509 to 0.528. The constant uses all 18
seasons and these checks reuse them, so this is not an independent validation.
Binomial chance slightly overstates noise, and team defense can still leak into
measured saving. Skater finishing remains unshrunk.

Regenerate `nhl-goalie-quality.json` with
`scripts/python/nhl_rating/goalie_quality.py` whenever `nhl-war22.json` changes.

## Projected replacement policy

The 2026-27 player and team projections apply 80% of the WAR 2.2 adjustment
for skaters and 50% for all goalies, regardless of workload, to the
[WAR 2.1](war21/README.md) rates before allocating minutes. For goalie
forecasts, subtract the mean of the last three completed seasons' saving
rates (0.301198 goals per hour) and add the reserve rate (0.120722) inside
the adjusted portion only. This matches the three-season window of the
original goalie reference without changing non-saving components.
In the five-season replay, the flat 50% setting reduced goalie RMSE from
1.954 to 1.926 WAR versus 80% across 335 paired goalie-seasons. The
season-level uncertainty interval included zero. Recorded skater WAR stays
at 80%.

Forward rates average the recentered WAR 2.0 rate and the sum of independently
projected offense, defense and penalties. Both estimates use the prior three
seasons' average annual forward GAR/60 as their reference. Defensemen retain
the [WAR 2.0](war2/README.md) combined model with dynamic positional depth.
Goalies use the quality model with the [three-season reference](war2/goalies/README.md)
and no [depth penalty](war2/goalies/depth/README.md). Lineup minutes and
goalie usage remain separate from ability. Players absent last season retain
their conditional career estimate. Unmeasured prospects have no preseason rate.

The same preseason rate initializes current WAR/60. The nightly update
applies the blend once to each verified observation before combining it
with the adjusted prior. Goalies require the matching nightly saving rate.
The conditional model's uncertainty and minute weights are unchanged. The WAR 2.1 replay evaluates the underlying preseason rates.
Participation-adjusted forecasts and keeper grades are unchanged.
Earlier audits below describe the retired fixed-rank projections.

## Midseason projection update (WAR 2.3)

WAR 2.3 changes current-season projected rates only. Recorded WAR keeps
the skater blend and goalie quality score described here. The [nightly update](../../src/lib/utils/domain/nhl-current-talent.ts)
adds 90% of a fitted correction to the updated rate of forwards and goalies.
Defensemen keep the WAR 2.2 rate.

- **When it applies.** The nightly job attaches the signals once the league
  has completed 672 of 1,344 games. The 50% fit is used through 1,007 games
  and the 75% fit from 1,008. Before 672 games nothing changes.
- **Correction.** Sum the fitted bias, the player's event signal, and the
  weighted observed-minus-prior rate, log minutes and current-season weight.
  Goalies also add their frozen prior shift times one minus that weight.
  Goalies without a frozen shift receive no correction.
- **Matching evidence.** The signal must share the snapshot's date, source
  hash, fetch time, minutes and GAR. The player also needs a preseason rate.
  Otherwise the WAR 2.2 projection stands. Only 2026-27 is supported.
- **Source.** [export_war23.py](../../scripts/python/nhl_rating/export_war23.py)
  writes the coefficients in nhl-war23.json from completed seasons.
  [war23-events.ts](../../scripts/src/domains/nhl/war23-events.ts) derives the
  nightly signals with a frozen shot model verified by digest.

No reviewed replay report for the 90% strength is checked in. Rerun
war23_hybrid.py before changing it.

## Position audit on December 29, 2026

Historical rows are rated observations from the conditional talent artifact
for season ending years 2022 through 2026. Current results are the 707
reviewed players through December 28. Projections use the 32 organizations
returned by the app on December 29, the positional replacement calibration,
and the same healthy lineup allocator as the app. 718 of 768 lineup slots
have numeric projections. Missing slots are excluded throughout.

Positive share sums max(WAR, 0) across players and divides by the league
total of those positive values. Negative contributions still count in team
totals. Ice time provides a comparison, not a target distribution.

| Measure | F | D | G |
| --- | ---: | ---: | ---: |
| Historical player-seasons | 2,343 | 1,267 | 395 |
| Historical minutes | 50.5% | 32.7% | 16.9% |
| Historical positive WAR | 59.9% | 18.0% | 22.1% |
| Historical top 50 places across five seasons | 134 | 19 | 97 |
| Current minutes | 50.1% | 32.9% | 17.0% |
| Current positive WAR | 61.0% | 15.6% | 23.4% |
| Current top 50 places | 22 | 5 | 23 |
| Projected positive WAR | 64.4% | 24.7% | 10.9% |
| Projected top 50 places | 35 | 9 | 6 |
| Standard workload positive WAR | 65.0% | 24.3% | 10.7% |

Changing deployment to standard workloads moves each share by less than
one percentage point. The projected replacement thresholds sit 0.186,
0.092 and 0.112 goals per 60 below the respective positional averages.
Defensemen therefore get about half the forward replacement margin per
minute at average ability. The historical model uses its own references.

Holding lineup selection, ability and allocated minutes fixed, moving only
the defense threshold from rank 175 to 192 (six per club) increases the
defense share from 24.7% to 27.6%. Rank 200 gives 28.5%. The number of
defensemen in the projected top 50 moves from nine to nine and ten
respectively. This sensitivity test cannot establish which threshold is
accurate. Test readily available call-ups against each baseline in held-out
seasons before changing production weights.

Within-position Pearson correlations of recorded WAR/60 in consecutive
seasons were 0.39, 0.36 and -0.08 for F, D and G (1,580, 856 and 262
pairs). Requiring 800 skater minutes or 1,200 goalie minutes in both
seasons produced 0.42, 0.41 and -0.07. These comparisons include returning
rated players only. Goalie season results have little persistence here.
Keep recorded saves separate from forecasts of sustainable ability.
Do not infer a goalie multiplier from the current leaderboard.

## Historical replay of positional changes

The adjacent nhl-war-backtest.csv contains the December 29 offline results.
The backtest-nhl-position-war command refits on completed seasons from 2009
through each forecast origin and scores the following season, ending years
2022 through 2026. Years are ending years throughout. The source matches the
production artifact digest. The two splits are diagnostic since the candidate
choices were informed by an earlier look at the same five seasons.

Historical organization snapshots were unavailable. Each test name ends
with a pool window (1 or 2 prior seasons with an NHL appearance and a rated
history) and the candidate rank or fraction pulled toward average. Forecast
errors use rated returners and actual minutes to isolate rate error. They
do not evaluate projected availability or team standings. Bias is forecast
minus recorded WAR. Only depth rows use goals per 60.

- D changes the defense replacement rank. In 1,097 player-seasons rank
  200 reduced RMSE from 0.869 to 0.861 and bias from -0.080 to +0.004 WAR.
  Rank 192 reached 0.862. The two-year pool also favored 200.
- depth compares the preseason threshold against the next season's
  minutes-weighted rate relative to average for defensemen ranked 193-224
  by actual minutes. These five observations are a proxy for seventh
  defensemen. The rank 200 RMSE was 0.055 versus 0.073 at rank 175.
- G moves both goalie ability and the #55 baseline toward average. All
  tested nonzero adjustments increased pooled error. At 50 percent, RMSE
  rose from 2.826 to 2.980 WAR in 335 player-seasons.
- fixed holds #55 constant while shrinking individuals. The best pooled
  result removed all player differentiation and still had -1.20 WAR bias.
  This points to a reference mismatch with recorded WAR.
- centered evaluates goalie skill against the realized position mean.
  prior instead tests the separate conditional preseason rate moving toward
  its training prior. The latter gained 0.44 percent at 50 percent shrinkage
  overall but worsened in both final seasons. No nightly updates were tested.

Rank 200 merits a prospective test. The small margin over 192 and the proxy
pool do not establish an optimal threshold. Keep goalie settings unchanged.

# WAR replay, December 31, 2026

> Retired January 1, 2027. The app now uses [hockey talent](hockey-v35.md) and the [hockey season rating](hockey-season.md). This page is kept as a research record; the code and data files it names were removed from the repository.

## Local replay, December 31, 2026

The [offline replay](../../scripts/python/nhl_rating/player_ratings_replay.py) reads the local native component and goalie-workload archives, the verified game summaries from [war22_games.py](../../scripts/python/nhl_rating/war22_games.py) in `player-ratings-game-inputs`, and the boosted-shot checkpoint archive in `current-talent-replay-20261229-gb`. Years are season ends except checkpoint filenames, which use season starts. The optional new CSV contains the baseline, competition ranks, raw goal components and alternative season scores. It never replaces a file.

### Recorded contribution

The replay covers 13,325 player-seasons from 2008–09 through 2025–26. Skater shares use team appearances and goalie shares use minutes. The table gives mean annual correlations for the latest 160 team-seasons. Goal differential, wins and points are scaled to 82 games.

| Season policy | Goal differential | Wins | Points |
| --- | ---: | ---: | ---: |
| Current | .9600 | .9013 | .9153 |
| Half goalie prior | .9715 | .9135 | .9281 |
| Full goalie results | .9851 | .9296 | .9460 |
| Regress finishing over 1,200 minutes | .9587 | .9075 | .9183 |
| Reduce defensive differences by 25% | .9590 | .8996 | .9123 |

Full results move Logan Thompson from 3.93 to 6.73 wins in 2025–26. Goalies occupy 55 of 250 top-50 places across five seasons versus 21 under the baseline. This is a sensitivity check. Team outcomes share goals with the model, so improved agreement alone cannot separate goalie skill, team defense and chance. Retain the reviewed season policy pending independent attribution evidence. Reducing defensive differences after fitting is distinct from changing the stint regression penalty. See the [release study](nhl-war-release-screen.md) for stint and specialist tests.

### Ability

Across 6,980 paired forecasts at 25%, 50% and 75% of five seasons starting in 2018–22, later games were excluded from each update. The rows are repeated checkpoints, not independent players. Minute-weighted root mean squared error in raw goals per 60 follows.

| Position | Preseason | Existing conditional gain | 1.5 times gain | Twice gain |
| --- | ---: | ---: | ---: | ---: |
| F | .39567 | .39145 | .39185 | .39393 |
| D | .24811 | .24610 | .24588 | .24619 |
| G | .55634 | .53579 | .52791 | .52173 |

The archive tests the conditional update before subsequent WAR calibrations. The stronger goalie update merits a direct replay against the selective midseason correction. Do not stack it onto that correction without testing them together.

A second replay uses trailing three-year observations weighted by 0.60 per year. It compares pooled rates with separate shrinkage toward position component means for offense, defense, finishing, penalties and saves. The 2,165 returning player pairs each played at least 800 minutes in both seasons. The five targets end in 2022–26. Movers share no team between consecutive seasons.

| Group | Pairs | Pooled rate error | Component error |
| --- | ---: | ---: | ---: |
| F, retained club | 989 | .3377 | .3151 |
| F, changed clubs | 175 | .3141 | .2826 |
| D, retained club | 599 | .2509 | .2363 |
| D, changed clubs | 123 | .2637 | .2488 |
| G, retained club | 213 | .4470 | .3929 |
| G, changed clubs | 66 | .4609 | .4016 |

These are simple comparison models. The deployed preseason model already uses some component forecasts. The replay does not establish superiority over WAR 2.1. The same study compared repeated, standard and blended workloads against actual future totals. Standard workloads produced higher error for defensemen and goalies than repeating last season's minutes. Use them to compare ability at equal positional opportunity. Keep deployment and participation forecasts for actual totals.

### Breakouts and linemates

For three consecutive seasons with at least 800 minutes each, group the first change by position and season. In the largest fifth of increases, forwards retained 0.301 of 0.548 goals per 60 the next season relative to their original level. Defensemen retained 0.205 of 0.374 and goalies 0.354 of 0.680. In the largest fifth of declines, the remaining deficits were 0.317 of 0.545, 0.220 of 0.404 and 0.268 of 0.595. These are descriptive averages conditional on continued play. They support partial regression without determining the correct weight for any player.

The [pair extractor](../../scripts/python/nhl_rating/war2_pairs.py) creates the 2021–26 inputs in `player-ratings-pairs` from verified game stints. The change in five-on-five expected goals against away from the most frequent teammate had year-to-year correlation .066 for forwards (881 comparisons) and .078 for defensemen (589). This comparison alone cannot isolate partner skill or team tactics.

Controlled entries, puck retrieval opportunities and leadership have insufficient direct evidence for separate credits. Historical seasons have been used in previous research. A fresh season remains the independent test.

## Direct forecast comparison

Keep the existing preseason forecast for every position. The most promising change is to give returning defensemen 1.5 times the usual weight on verified current play. Keep this as a parallel estimate pending fresh outcomes. For example, a 10% update becomes 15%. It moves the estimate toward the observed rate in either direction. Season WAR and lineup minutes stay fixed.

The [paired replay](../../scripts/python/nhl_rating/war_direct.py) compares forecasts with realized replacement-adjusted goal rates per 60. The annual target is the following season and the checkpoint target is the remaining games after each date. Both use the historical WAR 2.2 outcome convention, including the original goalie conversion. The test measures ability conditional on playing. It does not evaluate the subsequent goalie quality display policy, injuries, availability or total wins.

### Preseason

The existing forecast uses WAR 2.1 rates with 80% of the WAR 2.2 adjustment for skaters and 50% for goalies. The component candidate uses the previous three seasons with the same position and replacement conversion. When no recent components exist, retain the incumbent. This affected 13 of 3,465 annual comparisons and two of 4,869 checkpoint comparisons.

| Position | Annual pairs | Existing RMSE | Component RMSE | Seasons won by component |
| --- | ---: | ---: | ---: | ---: |
| F | 2,033 | .33753 | .34709 | 0 of 5 |
| D | 1,097 | .28757 | .29962 | 1 of 5 |
| G | 335 | .34308 | .36562 | 0 of 5 |

The earlier pooled baseline was weaker. Giving the component estimate 25% weight reduced forward error by only 0.025% with an interval spanning zero. It increased error for defensemen and goalies. A 50% blend increased error for every position.

### Midseason

The replay uses the 25%, 50% and 75% snapshots in the seasons ending 2024–26. Each residual fit uses earlier seasons only, beginning with 2022. The baseline adds 90% of the selective WAR 2.3 correction for forwards and goalies at the last two checkpoints when the signals are present. The trial keeps the correction fixed and changes only the base update. We also tested double weight, a faster first quarter alone and a partial substitution of the component prior.

| Position | Checkpoints | Existing RMSE | 1.5× RMSE | Error reduction | 95% player interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| F | 2,800 | .38684 | .38855 | −0.442% | −0.800% to −0.098% |
| D | 1,572 | .30977 | .30861 | +0.375% | +0.035% to +0.703% |
| G | 497 | .39456 | .39411 | +0.114% | −0.240% to +0.442% |

Defense improved in all three seasons. The 1.5× update improved mean within-position rank correlation from .357 to .366 and recovered 99 of 270 later top-30 places versus 97. Across positions at standard minutes it recovered 157 of 450 top-50 places versus 155. Doubling the defense weight improved error by 0.520%, but its interval included zero. Under 400 early minutes the 1.5× gain was 0.291% with an interval crossing zero. At 400 or more it was 0.403%. These comparisons include only players with prior estimates and measured later play.

The [current preview](../../scripts/src/commands/ratings/preview-defense-war.ts) uses the bundled December 28 cohort. Of 707 players, 209 defensemen had a preseason estimate and a prior-season appearance. Their median absolute rank change was 13. The largest score movement was Cole Hutson from 1.79 to 2.29 WAR. Unchanged players can move in rank as others pass them. These are snapshot ranks, independent of the active-team filter.

### Reproduction and limitations

Use the existing WAR research directory containing `war23-daily` and `hybrid-fits`. The latter contains `prior-2022.json` through `prior-2027.json` and the 15 dated split files from [the isolated replay](../../scripts/src/commands/ratings/war23-replay.cjs). Rebuilding the priors with [the hybrid procedure](../../scripts/python/nhl_rating/war23_hybrid.py) matched all six archived files byte for byte. The direct comparison checks the current WAR 2.1 rates and refits the WAR 2.3 export against the checked-in coefficients. The dated splits use archived early and late shot fits. The replay assumes complete signals at the applicable historical checkpoints.

Each rate error is weighted by observed target minutes capped at 1,500. The reported intervals resample whole players 2,000 times, keeping their overlapping checkpoints together. They do not cover common season shocks or adjust for trying multiple candidates. Before promotion, freeze the 1.5× trial and compare the next unseen outcomes on the same eligible defensemen. Retain the existing policy for players without prior evidence.

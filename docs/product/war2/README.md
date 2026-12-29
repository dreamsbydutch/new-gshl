# WAR 2.0 research replay

## Production selection

For 2026-27 use the hybrid skater rates below and the [calibrated goalie
rates](goalies/forecast.csv) in the mean3 column. The [production notes](../nhl-war.md)
describe usage and current-season updates. Production comparisons in these
research reports refer to the previous fixed-rank model.

## Hybrid replay

The hybrid uses combined_dynamic for forwards and defensemen and goalie_quality
with rank #55 for goalies. The only change from position_specific is the defense
model. The only change from combined_dynamic is the goalie model.
[Preseason projections](forecast.csv) include hybrid_war60 for 893 players.

| Metric | Production replay | Full | Position-specific | Hybrid |
| --- | ---: | ---: | ---: | ---: |
| Five-season RMSE | 1.2756 | 1.2462 | 1.2383 | 1.2371 |
| Last two seasons RMSE | 1.2341 | 1.1695 | 1.1916 | 1.1876 |
| Mean WAR rank correlation | .480 | .493 | .499 | .499 |
| Top 50 hits out of 250 | 114 | 111 | 115 | 116 |
| Prior-roster win correlation | .581 | .597 | .595 | .599 |
| Prior-roster xG differential correlation | .590 | .648 | .650 | .653 |

Across 3,465 player-seasons the hybrid reduced error by 3.02% versus the
production replay. Reductions by position were 5.21% for forwards, 1.02% for
defensemen and 1.89% for goalies. Goaltender forecasts still averaged 1.31 WAR
below recorded contributions. The nominal 80% bands covered 80.3% of forward,
77.9% of defense and 86.3% of goalie observations.

All five years informed the choice of components. This is a retrospective
comparison. The hybrid edged the position-specific model by less than 0.1%
in pooled RMSE. Excluding 2025–26 from the pooled scores reverses the order
(1.28010 hybrid versus 1.27997 position-specific). Full WAR 2.0 had the
lowest error in three individual seasons, including the two most recent.
Keep all three candidates in research.

### Partial-season check

[December 28 results](partial.csv) match 644 of the 707 ranked players in
the bundled 2026–27 snapshot to preseason forecasts by NHL ID and position.
The target is recorded contribution through that date, using actual minutes
without annualization. The snapshot enters only after fitting. The forecasts
are reconstructed and the snapshot was already available during research.

| Group | Matches | Production replay RMSE | Hybrid RMSE |
| --- | ---: | ---: | ---: |
| F | 377 | .6089 | .5568 |
| D | 209 | .5234 | .5296 |
| G | 58 | 1.5644 | 1.4874 |
| All | 644 | .7255 | .6869 |

The 5.32% reduction in pooled error coexists with a small deterioration for
defense. Position-specific scored .6854 overall. Do not combine partial and
full-season errors or treat the top-50 counts as rankings of all NHL players.

## Position-specific replay

The fixed position_specific model applies the joint model with dynamic
replacement to forwards, the defense correction at #200 to defensemen, and
the goalie quality correction at #55 to goalies. Each annual fit uses
only earlier seasons. This policy was chosen using the first three test
years, so its five-year comparison includes development observations.
It matches the earlier selected model on the last two seasons and all
893 preseason forecasts in [forecast.csv](forecast.csv).

| Cohort | Player-seasons | Base RMSE | Full WAR 2.0 | Position-specific | Change from base |
| --- | ---: | ---: | ---: | ---: | ---: |
| F | 2,033 | 1.0284 | 0.9748 | 0.9748 | −5.21% |
| D | 1,097 | 0.8610 | 0.8523 | 0.8575 | −0.40% |
| G | 335 | 2.8256 | 2.8138 | 2.7721 | −1.89% |
| All | 3,465 | 1.2756 | 1.2462 | 1.2383 | −2.93% |
| Final two seasons | 1,386 | 1.2341 | 1.1695 | 1.1916 | −3.44% |

The position-specific policy improved overall RMSE against base every year.
Full WAR 2.0 beat it in three seasons including both later years. The
goalie policy still underestimated recorded contribution by 1.31 WAR on
average. The nominal 80% bands covered 80.3% F, 78.3% D and 86.3% G.

[Rankings](rankings.csv) contains season-by-season Spearman rank correlations
for rates and WAR totals using actual minutes, plus top-50 overlap within
the same returner pool. Average overall rank correlation rose from .422
to .442 for rates and .480 to .499 for totals. Top-50 hits rose from 114
to 115 out of 250. This is weak evidence of better elite identification.
Prior-roster win correlation increased from .581 to .595, but improved in
only two of five years. The team test covers 159 returning team-seasons.
Use a fresh season to compare the two candidates before promotion.

## Full model replay

The full candidate (combined_dynamic) reduced next-season WAR RMSE from
1.2756 to 1.2462, a 2.31% reduction. Mean absolute error fell from 0.8561
to 0.8352. The candidate lost in 2021–22 by 2.34%, then improved by 2.39%,
3.67%, 5.15% and 5.36%. These are retrospective comparisons. Production
remains unchanged.

| Position | Rated returner seasons | Baseline RMSE | Full RMSE | Change | Seasons improved |
| --- | ---: | ---: | ---: | ---: | ---: |
| Forward | 2,033 | 1.0284 | 0.9748 | −5.21% | 5/5 |
| Defense | 1,097 | 0.8610 | 0.8523 | −1.02% | 4/5 |
| Goalie | 335 | 2.8256 | 2.8138 | −0.42% | 3/5 |

The full candidate still underestimates goalie WAR by 1.35 wins per rated
season on average. The goalie quality arm alone cut error by 1.89% in aggregate
and improved all five years. Rebounds in isolation increased error 1.63%.
Keep a separate goalie model in prospective testing. Do not infer that the
remaining goalie bias is a reason to add a constant to every goalie.

## Forecast design

The input spans seasons ending 2009–2026. Years in files are ending years.
The production above-average model is refitted through the preceding season.
Eligible players had an appearance in that season and a supported forecast.
Prior appearances proxy for unavailable historical opening rosters. Use
#350 F, #200 D and #55 G to define the base. These are current policy
replays, not archived forecasts from the original dates. The 6.08 scale
factor is fixed across every arm. It was estimated using these same five
seasons and cancels from percentage changes. The #200 policy also used this
history. The replay cannot establish prospective significance.

Each position gets a separate ridge regression of next-season recorded
goal rate minus the base forecast. Standardization and fitting use prior
target seasons only, starting with 2019–20. Training weights are proportional
to minutes. Ridge strength equals the number of training examples. No free
intercept. The earliest scored season has two previous feature/target pairs
of seasons. Player scoring uses actual minutes × rate error / 60 / 6.08,
conditional on a rated return. This isolates ability from lineup decisions,
injury and missing ratings. Results are for forecasts of existing recorded
WAR. They cannot independently establish causality for individual plays.

The annual components are the archived native offensive and defensive
process, finishing, saving and penalty values. Event context uses 9,109
eligible games from 9,781 archived regular-season games ending 2019–2026.
The common event xG model is frozen at the 2018 training anchor. The first
years have more excluded games than recent seasons. These context features
supplement production rates. They do not replace the official shot model.

## Reading the result files

- [players.csv](players.csv) contains every arm and applicable position.
  Negative pct and year columns indicate lower error. ALL pools only eligible
  positions for that arm. Bias is predicted minus recorded. recent_pct
  pools 2024–25 and 2025–26. Do not add individual gains.
- [forecast.csv](forecast.csv) contains 893 preseason 2026–27 projections
  indexed by NHL player ID. Rates are WAR per 60 minutes, not season totals
  or updated in-season ratings. To compare season totals, apply the desired
  ice allocation once. All candidate rates are research outputs.
- [intervals.csv](intervals.csv) evaluates symmetric 80% rate prediction bands.
  Use the forecast plus or minus margin80_war60. Margins use the historical
  80th percentile of absolute baseline errors for the position and prior
  workload half, refit each year. These are group-based prediction bands,
  not individual parameter confidence intervals. Full-model coverage was
  80.3% F, 77.9% D and 86.0% G. Goalie bands are conservative.
- [teams.csv](teams.csv) gives mean within-season Pearson correlations and
  yearly values for 159 returning team-seasons, excluding Seattle's expansion
  season and treating Arizona and Utah as a continuing roster. Prior uses
  previous club minutes with no future information. Actual assigns frozen
  preseason rates to realized team minutes, including trades. Uncovered
  minutes contribute zero. Coverage is 98.6% and 91.0% respectively.
  High and low split clubs at the season median share of minutes played
  by newcomers. That split is a retrospective diagnostic.
- [recorded.csv](recorded.csv) compares recorded WAR to the same season
  (lag 0) and following season (lag 1) for the full eight-year game archive.
  Traded WAR is divided by minutes. Same-year wins correlate 0.929 with WAR,
  partly because the measures share goals. The next-year correlation is
  0.554. Wins, standings points and goal differential use final scores,
  including overtime and shootouts. xG differential uses eligible games.
  All totals are scaled to 82 games.

| Prior roster forecast | Base r | Full r |
| --- | ---: | ---: |
| Wins | .581 | .597 |
| Standings points | .573 | .586 |
| Goal differential | .598 | .618 |
| Expected goal differential | .590 | .648 |
| Wins, higher turnover | .540 | .560 |
| Wins, lower turnover | .556 | .572 |

The win correlation improved in only two of five seasons. Dynamic
replacement mostly changes positional levels rather than team ordering.
Repeating the win comparison with actual deployment gives .681 versus .690.
These correlations assess ordering by strength, not calibrated win totals.

## Individual arms

The defense arm uses on-ice attempts, chances with at least 0.15 xG and
net expected goals plus native defense. Away_partner measures 5-on-5
xG against away from the most frequent teammate and relative to the bench.
Context uses shared seconds weighted by teammate and opponent performance,
plus partner concentration. Penalty kill and power play use time and xG under
a manpower imbalance. Transition_proxy uses defensive-zone turnovers and
opposing attempts within ten seconds of a shot in the other direction.
The data do not identify controlled exits or entries. Shooting uses individual
attempts, xG and finishing alongside native offense. Assists separates first
and second credited assists. There is no complete passing or chance-creation
tracking. Penalties uses drawn and committed minutes plus the native penalty
component. It does not identify counterfactual goals for each penalty.

Goalie_quality uses native saving, opponent shot volume, average quality
and dangerous attempts. Rebounds uses repeat attempts on the same goalie
within three seconds of a saved shot. Workload uses games, minutes and
back-to-back minutes. Aging tests age, age squared, career appearances by
season and changing usage above existing aging. Dynamic uses a three-season
average of the minutes-weighted performance of the next one player per club
after 12 F, 6 D and 1 G per club in league-wide minutes order. This proxies
for depth, not verified waiver availability or actual call-up status.

Combined fits the feature groups jointly. Combined_dynamic also replaces
the reference. Selected chooses the lowest development RMSE by position
during 2021–22 to 2023–24 and uses it only for the final two seasons
(F combined_dynamic, D defense, G goalie_quality). Earlier selected rows
equal the baseline by design. Its two-season gain was 3.44%. This split
is a sensitivity check because the model ideas already used this history.
Reserve a fresh season for validation before changing production.

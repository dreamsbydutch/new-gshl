# Depth goalie replay

Keep the three-season calibration for the research ability estimate. Use a
separate opportunity estimate for expected season contribution. No tested
preseason depth penalty improved pooled RMSE for prior third options. This
does not establish that an available minor-league goalie is above replacement.

## Design

For seasons ending 2022–2026, start with the [hybrid goalie model](../README.md)
and prior-year NHL appearances. All 18 archived seasons of positive-game
goalie IDs reconciled to the dressed roster data. Rank goalies within each
club by games dressed, breaking ties by starts, minutes, then NHL ID. Use
the club with most dressed games for traded players. A third option means
rank 3 or lower, including fourth and later options. These are observed
roles, not contractual depth charts. Prior_third uses only the previous
year. Prior_persistent requires two consecutive years in that group.

Actual_third uses the outcome season. Actual_depth reproduces the earlier
league-wide definition of rated minutes rank 65 or lower. Actual_late_third
requires a third option who first dressed after game 20 at every club.
Promoted means a prior third option who played and reached the top two
on the primary club. Use these groups only to diagnose outcomes. No verified
historical NHL recall, waiver or injury status was available. A late appearance
could reflect a trade, injury or roster decision. The sample excludes
first-time NHL goalies from the forecast comparison.

## What was predictable?

[Coverage](coverage.csv) shows 444 forecast seasons, including 126 prior
third options. Of those 126, 41 played no NHL games, 27 played without
qualified WAR and 58 had rated outcomes. Of those 58, 47 became top-two
options. Only 13 of the 35 rated goalies below the league-wide minutes
cutoff had previously been third options. This explains why filtering by
the outcome season gives a different answer.

[Conditional results](conditional.csv) use actual ice time so that the
forecast comparison isolates contribution rate. Errors are in WAR. Bias
is forecast minus recorded. Mean3 is the three-year adjustment above the
hybrid #55 reference. Club_half keeps half the adjustment for prior third
options. Club_reset removes it. Persistent_half and late_half limit the
halving rule to persistent or late prior depth options. Dressed_taper and
starts_taper scale the adjustment linearly up to 30 games dressed or 15
starts. Club_zero sets the whole rate to zero for prior third options.

| Rule | RMSE for 58 prior third options | Mean bias | RMSE for all 335 |
| --- | ---: | ---: | ---: |
| Three-year baseline | 2.044 | −0.067 | 2.251 |
| Half for late depth | 2.048 | −0.249 | 2.252 |
| Half for persistent depth | 2.081 | −0.351 | 2.257 |
| Dressed taper | 2.095 | −0.320 | 2.261 |
| Starts taper | 2.101 | −0.391 | 2.261 |
| Half for all prior third options | 2.197 | −0.532 | 2.276 |
| Reset prior third options to #55 | 2.452 | −0.996 | 2.321 |
| Zero prior third options | 2.552 | −1.177 | 2.340 |

For the 35 actual_depth outcomes, halving reduced RMSE from 1.264 to
1.251. For the 47 promoted goalies it increased RMSE from 2.207 to 2.376.
The 34 rated actual_third seasons averaged 0.344 WAR versus 0.612 forecast.
The earlier 0.486 overprediction applies to the different actual_depth group.
See [annual scores](yearly.csv). The [December 28 snapshot](partial.csv)
contains only seven matched prior third options. Treat that result as
descriptive.

## Participation and selection

[Opportunity](opportunity.csv) tests three approaches to 82-game equivalent
minutes. Repeat carries forward the previous workload. Usage fits ridge
regression to lagged minutes, starts, dressed games, age, career seasons
and a second lag of minutes. Usage_role adds prior reserve status,
persistence, late entry and games dressed without playing. Models use
only completed earlier seasons. Missing NHL appearances count as zero
season contribution, never as zero ability. Positive-game players without
a WAR outcome are excluded from WAR scoring but included in minutes scoring.

Among 99 prior third options with known totals, using mean3, repeat scored
1.728 RMSE, usage 1.724 and usage_role 1.725. The role model forecast
0.558 WAR versus 0.689 recorded. Halving the calibration lowered mean
absolute error from 1.103 to 1.067 but increased RMSE to 1.792 and
underestimated average contribution by 0.382. The [2026–27 scenarios](forecast.csv)
show mean3 WAR per 60, usage_role minutes and expected WAR for 84 returners.
These individual scenarios do not enforce a shared team minutes budget.

## Independent shot check

[Population](population.csv) includes all 205 third-or-lower goalie seasons
with NHL minutes. Only 34 had both a preseason forecast and rated WAR.
[Shot results](shots.csv) cover 199 of 205 and 51,368 goalie-linked attempts
from eligible games. Relative equals expected goals minus goals allowed,
centered on each year's league residual per attempt. Use 100 times summed
relative divided by summed attempts. This is an outcome diagnostic, not WAR.
Role 3 includes all ranks below the top two. The third group was below
league average in every season, by 0.496 goals per 100 attempts pooled.
The 34 matched rated seasons were only 0.261 below average. The 41 forecast
seasons without rated WAR were 1.734 below average. These small, selected
samples suggest the rated replay misses some poor outcomes. Do not assign
them fabricated WAR or apply their shortfalls to every prior reserve.
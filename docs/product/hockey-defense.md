# Defensive assignments, penalty killing and possession

This offline extension of [defensive attribution](hockey-attribution.md) tests new evidence against future NHL results. No previous WAR rating, salary, manually collected scouting grade or award vote enters a fit. The analysis uses official NHL play-by-play, shifts, the frozen expected-goal model and the independent replay. It does not update live ratings.

## Findings

None of the four groups should be added to the talent rating as individual skill. Penalty-kill results mostly follow the club. Zone starts mostly describe a player's job. Recovery counts changed too much between seasons, and counterattack results were inconsistent. Chance suppression at five-on-five remains the best defensive evidence tested.

| Evidence | Predicts later team results? | Survives a club change? | Use |
| --- | --- | --- | --- |
| Penalty killing | Short-handed chances only | No for the simple rate, weak for the adjusted rate | Season credit, not talent |
| Assignments | No | Partly, as a role | Context, not credit |
| Recovery | No at 5v5 | Takeaway counts yes, outcomes no | Leave out |
| Counterattacks | No clear gain | Weakly | Leave out |

### Later team games

The archive covers 9,109 eligible games ending in 2019–26, including 356,613 four-on-five stints and 32,005 quick counterattack shots. The game tests use 6,371 later games. Positive numbers mean smaller errors than the control.

| Added evidence | Situation | Future goals gain | Future xG gain |
| --- | --- | ---: | ---: |
| Simple chance suppression | 4v5 | +0.008% | +0.282% |
| Lineup-adjusted suppression | 4v5 | +0.017% | +0.262% |
| Takeaways and giveaways | 4v5 | +0.007% | +0.131% |
| Assignments | 5v5 | −0.084% | −0.175% |
| Recovery | 5v5 | −0.038% | −0.233% |
| Counterattacks | 5v5 | −0.106% | +0.054% |
| Four-on-five suppression | 5v5 | −0.023% | −0.030% |
| All four groups | 5v5 | −0.452% | −0.507% |

The 95% intervals exclude zero for the short-handed xG gains. No short-handed goals gain is distinguishable from zero. Adjusting the penalty-kill rate for lineups changed xG error by −0.019% relative to the simple rate (95% interval −0.135 to +0.092). Adding takeaways and giveaways to either penalty-kill rate gave no reliable further gain.

### Does it follow the player?

Correlations compare a player's percentile within season and position with the following season. The clubs of a mover do not overlap across the two seasons.

| Signal | Forwards who stayed | Forwards who moved | Defensemen who stayed | Defensemen who moved |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five chance suppression | .25 | .21 | .28 | .28 |
| Simple penalty-kill rate | .30 | .01 | .34 | .09 |
| Adjusted penalty-kill rate | .09 | .08 | .13 | .12 |
| Share of ice time spent killing penalties | .85 | .77 | .76 | .61 |
| Defensive zone starts | .71 | .47 | .58 | .27 |
| Strength of opponents | .55 | .28 | .57 | .30 |
| Takeaways | .34 | .28 | .48 | .37 |
| Progress after a takeaway | .10 | .06 | .17 | .05 |
| Counterattack xG allowed | .35 | .19 | .26 | .10 |

The drop in the simple penalty-kill rate is .29 for forwards (95% interval .09 to .52) and .26 for defensemen (.07 to .44). Its short-handed forecasting gain therefore should not be read as individual skill. Only 102 forward and 127 defenseman pairs moved with an hour of penalty killing each year. Whether a coach uses a player to kill penalties is far more stable than the result, and the existing five-on-five control already includes that role.

### Zone starts

In the player-level test, assignments reduced forward errors in all five years, by 0.82% for xG (95% interval 0.42 to 1.21) and 0.56% for goals (0.17 to 0.90). The gain was not established for the 324 forwards who moved, or for defensemen. Zone starts provided most of the goals gain.

That outcome is not adjusted for zone starts. Forwards with more defensive starts allowed less than their bench the next year, but the coefficient fell by 52% for xG and 64% for goals once next season's zone starts were known. The remainder is not distinguishable from zero. Much of the signal forecasts who will be given the same job again.

### Recording changes

Of 39,731 recorded skater defensive-zone takeaways, 5,206 were followed by observable progress and 1,756 by an immediate opposing shot. The rest are unresolved under this definition. With 1,303 games in each season, takeaways dropped from 6,228 to 3,720 and giveaways rose from 8,542 to 15,827 between 2023–24 and 2024–25. The archive cannot identify the cause. Within-position season percentiles also failed to improve five-on-five team forecasts.

### Season ranks and ballots

Changing only the penalty-kill attribution moved Hart overlap from 23 to 24 of 50 and Selke from 10 to 9 of 50. Norris stayed at 36 of 50 and Vezina at 29 of 44. In 2025–26, Anton Lundell received 0.61 additional goals of defensive credit and moved from 110th to 69th among forwards on season defense. Brandon Hagel fell from 85th to 113th among forwards and Jordan Spence from 18th to 26th among defensemen. Spence had only 12 minutes at four against five. These are sensitivity checks on accumulated season value.

The Selke may be the wrong target for a defense-only score. The average percentile of its 50 top-ten entries among forwards with five hours of five-on-five play was:

| Measure | Average percentile |
| --- | ---: |
| Strength of opponents | 88 |
| Total season contribution | 87 |
| Ice time per game | 86 |
| Penalty-kill minutes | 84 |
| Season offense | 82 |
| Season defense | 77 |
| Five-on-five chance suppression rate | 72 |
| Defensive zone starts | 45 |

Recipients look like heavily used, two-way forwards facing strong opponents. Ranking by any one of 13 measures matched at most 10 of 50. This description was made after seeing the votes and does not justify fitting to them.

## Next step

The [locked candidate](hockey-candidate.md) uses chance-based defense, position-specific skater calibration and stabilized goalies without the four groups here. That report covers its one-time 2026–27 test and the Selke comparison.

## Measurement

- **Penalty killing.** Use four against five with both goalies present. For each stint, model power-play expected goals per hour with exposure-weighted ridge regression. Fit all four defenders, all five attackers, the defending goalie, both clubs and signed faceoff zone together. The regularization equivalents are three hours per skater, five per goalie, eight per club and 0.01 for zone. Positive defensive values mean fewer chances allowed. Compare with each player's unadjusted league-relative rate stabilized with three hours of neutral play.
- **Assignments.** At five-on-five measure defensive minus offensive faceoff starts per hour, opposing skaters' average attacking strength, the other four teammates' average chance suppression and time leading minus trailing. Weight by overlapping seconds and add three neutral hours. Use completed-season lineup estimates to forecast the next season. The player is excluded from the teammate average.
- **Recovery.** Count credited defensive-zone takeaways and giveaways. Look at the next recorded giveaway, takeaway, shot on goal, miss or goal within ten seconds of a takeaway. Count progress when that event belongs to the recovering club in neutral or offensive territory and is not a giveaway. Count an immediate setback when the opponent shoots. Unresolved sequences may be successful exits without a recorded event. These are sparse proxies for possession recovery.
- **Transition.** Identify a five-on-five shot one to ten seconds after the opposing club's shot, miss or giveaway outside its defensive zone, or after a defensive or neutral-zone takeaway by the shooting club. Use consecutive qualifying events. Reset on a faceoff, stoppage, penalty, period boundary or observed strength change. Attribute shot counts, xG and turnover-linked xG to the five defenders at the shot. This omits prevented entries and may include changes of personnel during the sequence. No individual is assumed responsible for the breakdown.

## Evaluation

Forecast seasons ending 2022–26. Start training on earlier pairs ending in 2020 and 2021 and expand by one year for each test. Each forecast uses last season's information and the test game's actual lineup minutes. Club changes and newly eligible players can leave missing histories, which receive neutral centered effects. The model measures performance conditional on deployment. In particular a power-play goal can end a penalty, so actual short-handed minutes are outcome-dependent.

At five-on-five the control includes venue, exposure, club effects, attacking strength, goalie, chance suppression, penalty-kill workload and ice time per game. At four-on-five it includes venue, exposure, both clubs, power-play usage and quality, goalie and penalty-kill share. Fit independently for goals and xG. Center new skater signals within position. Compare the two sides of each game together using 1,000 paired game bootstrap resamples. Positive gains mean a reduction in root mean squared error. Intervals omit selection across many exploratory comparisons, shared player effects across games and season shocks.

For a second check, predict next-season five-on-five chance and goal suppression relative to the bench in the same games. Require at least five hours on ice in the prior season and five on and off the ice in the target season. Standardize from training data only. Fit separate ridge regressions by position with a penalty equal to training count and outcome hours capped at 20. The controls are chance suppression, penalty-kill share and minutes per game. The mover subset requires disjoint sets of clubs across seasons. Arizona and Utah use a common franchise identity.

For repeatability, require five hours at five-on-five in both seasons, and one hour at four-on-five for the penalty-kill rates. For the zone-start check, regress the same player outcomes on chance suppression, penalty-kill share, ice time and prior zone starts, then add next season's zone starts. Both use 1,000 bootstrap resamples of players. They are descriptive and were added after the forecasts were seen.

The season sensitivity test changes only the four-on-five portion of penalty killing. Remove its previous share of the league-relative goal and xG blend. Add the new adjusted suppression rate times four-on-five hours. Leave even-strength defense, other short-handed situations, offense, discipline and goalie results unchanged. Use the chance-based season variant as the comparison. Votes are read after the independent scores have been calculated.

## Replay

After the independent attribution replay, use the [event extractor](../../scripts/python/nhl_rating/hockey_defense_events.py) and [defense study](../../scripts/python/nhl_rating/hockey_defense.py) with the same local NHL rating root. Both commands use local data. The extractor verifies each play-by-play digest and game identity. The study reconciles skater exposure and reproduces the earlier team-game control columns. The hockey-evidence/defense directory contains coverage, game and player comparisons, repeatability, the zone-start check, season ranks, ballot overlap and the Selke profile.

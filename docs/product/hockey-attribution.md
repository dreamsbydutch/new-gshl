# Defensive attribution and goalie calibration

Keep the [independent hockey model](hockey-talent.md) experimental. The strongest candidates for further testing are skater defense based on chances allowed, and separate attack and defense calibration by skater position. Keep actual goals saved visible. A single goalie adjustment cannot answer both how much a season was worth and how much skill should carry forward.

## Evidence and replay

Use the [NHL extraction](../../scripts/python/nhl_rating/hockey_evidence.py) with the same local NHL rating root. The context-only option verifies both existing tables before writing aligned game, date, team and goalie identifiers. The [attribution analysis](../../scripts/python/nhl_rating/hockey_attribution.py) consumes those shifts, the independent season and skill exports and historical votes. All outputs stay in the local hockey-evidence/attribution folder. No prior rating, AAV or external player model enters a fit.

The 9,109 eligible games span seasons ending 2019–26. Each five-on-five stint has two attacking observations. The ridge model controls for home ice, faceoff zone, score and the ten skaters. The original estimates match the independent model within 1e-9 goals per hour. Try adding the defending goalie, then both clubs, with penalties of 12 hours for skaters, 20 for goalies and 40 for clubs. These penalties are assumptions. The chances variant keeps those controls and uses expected goals allowed alone for skater defense. All season comparisons keep penalty killing, scoring credit, discipline and other contributions fixed.

## Does defense travel?

Estimate each player's effects in one season, aggregate them over actual lineups the following year and predict five-on-five goals and expected goals per attacking team-game. Fit slopes on earlier season pairs only. The 6,371 test games span ending years 2022–26. This measures conditional prediction given actual deployment. It cannot forecast roster availability. Gains below are reductions in root mean square error. Intervals use 1,000 paired game bootstrap draws and omit model selection, season shocks and dependence across games.

| Change | Goals | Expected goals |
| --- | ---: | ---: |
| Add skater defense after club effects, attack and goalie | +0.161% | +0.260% |
| Add goalie and club controls when estimating individual defense | −0.001% | −0.055% |
| Use chances alone after adding those controls | +0.051% | +0.048% |
| Use chances plus penalty-kill share versus original defense | +0.098% | +0.087% |

The final comparison's intervals are −0.006% to +0.202% for goals and −0.030% to +0.205% for expected goals. The team and goalie effects can absorb genuine player value. Estimates of chances allowed may also reflect coaching and opponent behavior.

For a second test, compare prior defensive rates with later on-ice suppression relative to the bench in the same games. Require five hours on and off the ice in the outcome season and five on-ice hours in the prior season. Rank within year and position, separately for players with overlapping or disjoint club sets. Arizona and both Utah identifiers count as continuous. These are player-season observations.

| Group | N | Expected goal suppression correlation | Goal suppression correlation |
| --- | ---: | ---: | ---: |
| Forwards staying | 1,448 | .192 → .249 | .163 → .190 |
| Forwards moving | 324 | .129 → .160 | −.062 → −.031 |
| Defensemen staying | 780 | .175 → .222 | .120 → .129 |
| Defensemen moving | 187 | .237 → .256 | .011 → .041 |

The chances variant improves the direction of all eight comparisons. Actual goal suppression after a move remains close to unpredictable. Both xG measurements share a shot model.

## Calibrating skill versus season results

The gains in this section used minutes actually played. The [offense study](hockey-offense.md) found that those minutes bias the scales, and recommends against applying them.

For preseason skill, convert each position's forecast attack and defense rates into contributions using actual five-on-five hours, plus the defending goalie's projected saving rate. Fit separate slopes from earlier forecasts starting with 2022 and 2023. Score 3,913 games in 2024–26. The reference uses unit slopes with fitted home and exposure terms. The skater forecasts include special-team signals, so these fitted five-on-five adjustments should not be applied directly to all-situations ratings.

| Rates recalibrated | Gain | Paired 95% interval | Seasons improved |
| --- | ---: | ---: | ---: |
| Skaters only | +0.145% | +0.029 to +0.272% | 3/3 |
| Goalies only | −0.036% | −0.078 to +0.008% | 0/3 |
| Both | +0.103% | −0.022 to +0.228% | 3/3 |

For seasons, raw goalie saving totals have much wider dispersion than regularized skater contributions. As a sensitivity test, estimate fractional saving variance from earlier seasons by subtracting Poisson noise (goals allowed) from summed squared goals saved and dividing by summed squared calibrated xG. Clamp the variance at zero. Multiply each goalie's observed saving by v × xG / (1 + v × xG). This approximates reliability under independent shots. It can overstate shot noise and discount real performance.

Across 290 consecutive goalie-season pairs with ten hours each year, future saving-rate RMSE weighted by future hours was 0.486 for carrying forward raw rates, 0.343 after shrinkage and 0.341 for predicting league average. This test uses one season of goalie evidence. The independent multi-season skill forecast is a different estimator.

## Award checks and interpretation

| Top-ten matching slots | Original scoring blend | Chance defense | Chance defense and stabilized goalies |
| --- | ---: | ---: | ---: |
| Hart overall | 24/50 | 23/50 | 30/50 |
| Norris defensemen | 34/50 | 36/50 | 36/50 |
| Selke defensive forwards | 6/50 | 10/50 | 10/50 |
| Vezina goalies | 29/44 | 29/44 | 32/44 |
| Goalie slots in overall top ten | 30/50 | 32/50 | 4/50 |

Award results were available during exploration. None set a coefficient. The change in goalie representation is large enough to warrant a separate assessment of performance and repeatable skill. In 2025–26, Sam Malinski moved from fourth to tenth among defensemen on season contribution when replacing blended defense with chances. Adam Fox moved from eleventh to eighth and Jaccob Slavin from 59th to 53rd. These are season totals, sensitive to games missed.

The next validation should hold out a fresh season and separate power-play and penalty-kill deployment from five-on-five calibration. Keep the observed season and stabilized sensitivity estimates side by side until goalie uncertainty is better measured.

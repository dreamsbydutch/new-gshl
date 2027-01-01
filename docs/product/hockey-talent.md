# Independent NHL hockey ratings

The research model produces season contributions and preseason skill in goal units. Zero denotes neutral contribution under the model's assumptions. No replacement level or goals-to-wins conversion is imposed. There is no fantasy, salary, AAV, voting, external player rating or previous WAR input. The inherited shot model estimates the chance of a shot becoming a goal. Its calibration and the archive's game eligibility still affect the results.

## Data and replay

The [extractor](../../scripts/python/nhl_rating/hockey_evidence.py) reads audited NHL stint archives and the raw [play-by-play counts](../../scripts/python/nhl_rating/war2_events.py) for seasons ending 2019–26. The latter supply goals, shots, assists, goalie results and penalties only. Of 9,781 games, 9,109 passed existing coverage checks. Missing games are omitted, including 232 games in 2019–20 and 190 in 2020–21. The script verifies the archive digest, frozen shot model, game identities and counts. The raw event totals are matched by season counts and player ID. They lack an independent per-game manifest in this replay.

Run the extractor and then [the model](../../scripts/python/nhl_rating/hockey_talent.py) with the same local NHL rating root. The hockey-evidence directory holds derived tables. Both commands operate on the local archive. No production publication, live-season refresh or remote data retrieval is included.

## Season contribution

Each five-on-five stint contributes two observations, one for each attacking side. Simultaneously estimate all ten skaters' effects on scoring and conceding, controlling for score, home ice and offensive or defensive faceoff starts. Fit goals and expected goals separately with a 12-hour ridge penalty. Weight by actual exposure. Combine the two estimates equally, reverse the sign of goals allowed, then multiply by hours on ice.

Power play and penalty kill receive credit for goals and expected goals relative to the season's rates, split using five attacking and four defending skaters as approximations. Empty nets are excluded from these stint estimates. Scale penalty minutes drawn minus committed by the difference between power-play and even-strength scoring per minute. Goalies receive expected minus actual goals allowed after league calibration. The resulting goalie totals are more variable than the regularized skater estimates.

The first score is season_goals. After inspecting the first results, a second score, blend_goals, replaced half the attack estimate with individual scoring credit relative to positional ice time. Goal, primary assist and secondary assist receive 50%, 35% and 15% respectively. These are exploratory choices. The season-2026 export sorts on this second score and retains both. Historical votes cannot serve as fresh validation of that choice.

## Skill forecast

Each forecast uses up to three preceding years, with relative weights 1, 0.6 and 0.36. Standardize skater evidence within position using only that forecast's histories and a pooled scale. Unknown players contribute zero in lineup tests. Estimate attack and defense coefficients directly against subsequent five-on-five goals using earlier season pairs. Historical lineup overlap controls for teammates and opponents. The model gets the actual future deployment for evaluation, so the test measures conditional prediction rather than advance knowledge of who plays.

Scale the five-on-five rates by historical usage share, add stabilized power-play, penalty-kill and discipline rates, and scale to the prior season's 75th percentile of hours by position. This standardizes workload for comparing skill. Fit goalie persistence separately on earlier shot-adjusted results. The main list requires an appearance in the most recent completed season. The separate inactive file includes injured and potentially retired players last seen one or two seasons earlier. No availability or age forecast is included.

## Independent checks

Each test year from 2022 through 2026 uses only prior years for fitting. Compare held-out five-on-five goal-rate squared loss with a separately fitted context-only model. Both forecasts use the prior season's league scoring rate. Adding player evidence reduced loss each year. Mean annual player rank correlations with subsequent on-ice goal differential were 0.358 for forwards and 0.289 for defensemen, with at least five hours of five-on-five play. These outcomes still reflect deployment and teammates. Goalie prediction beat a neutral shot-adjusted forecast in three of five years. Neither test establishes optimal cross-position scaling.

| Top-ten voting overlap | Season | Season with scoring credit | Preseason skill |
| --- | ---: | ---: | ---: |
| Hart, all players | 14/50 | 24/50 | 16/50 |
| Norris, defensemen | 23/50 | 34/50 | 18/50 |
| Vezina, goalies | 29/44 | 29/44 | 18/44 |
| Selke, forward defense | 6/50 | 6/50 | 8/50 |

The [ballots](war31-votes.csv) enter only after predictions are computed. Selke uses even-strength defense plus penalty killing. Vezina has 44 listed positions across the five seasons. Some award voters value scoring, ice time and team results. Use these overlaps alongside future hockey outcomes. The main open questions are goalie versus skater scale, attribution of forward defense, special-team credit and stability for players changing teams.

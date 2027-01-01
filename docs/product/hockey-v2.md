# Hockey talent, version 2

Version 2 rates every NHL player from automatically available game data. It was frozen on December 31, 2026, before any game from that date onward was read. It will be scored once on those games. Production ratings are unchanged.

No earlier rating was used as an input, target or comparison. The rating to beat is a simple baseline built from ice time and club strength.

## The role baseline

The baseline knows two things about a skater: the average line or pair by five-on-five ice time, and how the club did at five-on-five. It uses the same three seasons, weights and goalies as version 2. Goals, assists and individual on-ice results are left out. Later goals decide how much each of the two counts.

It is a demanding baseline. On 6,371 games in 2022–26, with every forecast made from earlier seasons:

| Measure | Last season's club record | Role baseline | Version 2 |
| --- | ---: | ---: | ---: |
| Five-on-five goals, gain over no player information | +0.46% | +0.80% | **+1.18%** |
| Five-on-five xG, gain over no player information | +1.71% | +1.97% | **+2.72%** |
| Correlation with full-game goal margin | .205 | .244 | **.268** |

Version 2 beats the baseline by 0.38% on goals (0.20 to 0.56), 0.77% on xG (0.47 to 1.05) and .024 on margin (.016 to .032). It led on goals and on xG in four of five seasons each. Single games are mostly luck, so all gains are small in absolute terms.

### Does a third line on a strong club match a first line on a weak one?

Almost. The second line does. The table shows later five-on-five goals per hour, scoring plus prevention, after accounting for all ten skaters. Zero is the average of the cells for that position. Strong and weak are the top and bottom thirds of clubs in the previous season.

| Previous season | Strong club | Middle | Weak club |
| --- | ---: | ---: | ---: |
| First line | +.43 | +.22 | +.13 |
| Second line | +.18 | +.11 | +.03 |
| Third line | −.05 | −.06 | −.18 |
| Fourth line | −.14 | −.32 | −.35 |
| First pair | +.12 | +.17 | +.12 |
| Second pair | +.06 | +.03 | −.01 |
| Third pair | −.09 | −.24 | −.15 |

- A second-liner on a strong club is level with a first-liner on a weak one (+.05 ± .12).
- A third-liner on a strong club is behind that first-liner (−.18 ± .13).
- For defensemen, the club makes no clear difference on the first pair.
- Club strength predicts later results for players who stayed (.14 ± .03 per goal of club strength). For players who moved it is .04 ± .09, which could be zero. Much of the club credit may belong to the club.

The intervals treat goals as independent, so they are somewhat narrow.

Adding line and club to version 2 did not help: goals changed by +0.02% (−0.06 to +0.10), xG got worse by 0.23% and margin correlation fell by .004. Version 2 already uses ice time and on-ice results. The baseline therefore stays separate, as a yardstick and a way to find players worth a closer look.

## What changed from the first candidate

| Change | Result against the uncalibrated first candidate |
| --- | --- |
| No calibration step | Starting point. See the [offense study](hockey-offense.md) |
| Players with no NHL evidence start at a learned rating below average | xG +0.12% (0.05 to 0.18), goals no change |
| Power-play and penalty-kill value learned from later power plays | Margin correlation +.005 |
| Goalies: longer memory, workload and a learned newcomer rating | Rate error .4160 against .4188. League average is .4206 |
| All together | xG +0.18% (0.08 to 0.28), goals +0.01% (−0.05 to +0.07), margin +.007 (.003 to .011) |

These are modest gains, and the 2022–26 seasons informed the choices. The frozen test is the cleaner evidence.

Two earlier attempts were dropped. A sliding adjustment for players with little evidence gave fringe forwards extra defensive credit and made goal forecasts worse. The old power-play credit had the wrong sign in full games.

On the shifts themselves the rating is about the right size. A scale of 1 is perfect: five-on-five is 1.05 ± 0.06, power play 1.30 ± 0.14 and penalty kill 1.49 ± 0.40. Full-game margins are too noisy to confirm the special-teams part by itself.

## Award check

Votes did not set anything. This counts how many players with votes were in the preseason top ten, for 2022–26.

| Award | Role baseline | Uncalibrated first candidate | Version 2 |
| --- | ---: | ---: | ---: |
| Hart | **19/50** | 16/50 | 16/50 |
| Norris | 18/50 | 19/50 | **20/50** |
| Vezina | 17/44 | **19/44** | 17/44 |
| Selke, total value | 5/50 | **11/50** | 10/50 |
| Selke, defense only | **11/50** | 8/50 | 8/50 |

Hart voters favor first-line players on winning clubs, so the baseline does well there. Defense only remains the weakest part of version 2.

## Frozen ranking

Ranks are within position, for players active in 2025–26.

| Player | Version 2 | Role baseline |
| --- | ---: | ---: |
| Nathan MacKinnon, F | 1 | 1 |
| Connor McDavid, F | 2 | 2 |
| Nikita Kucherov, F | 3 | 3 |
| Brandon Hagel, F | 5 | 26 |
| Alex DeBrincat, F | 21 | 42 |
| Robert Thomas, F | 25 | 64 |
| Quinton Byfield, F | 57 | 50 |
| Luke Evangelista, F | 61 | 106 |
| Anton Lundell, F | 125 | 140 |
| Arseny Gritsyuk, F | 162 | 266 |
| Quinn Hughes, D | 1 | 2 |
| Adam Fox, D | 2 | 12 |
| Cale Makar, D | 5 | 1 |
| Jaccob Slavin, D | 16 | 15 |
| Sam Malinski, D | 38 | 66 |
| Jordan Spence, D | 44 | 101 |
| Logan Thompson, G | 4 | same goalies |

Aleksander Barkov missed 2025–26 and is listed without a rank. His value would place 15th among forwards.

The largest gaps above the baseline are Fox, Moritz Seider and Lane Hutson. The largest gaps below it include Ben Chiarot, Adam Fantilli and Chandler Stephenson. A gap is a question to look into. It does not say which rating is right.

## The one-time test

SHA-256 of locked.json: `5b09372949919c5a50fd885a58af1a7f3026ce6e1a22b6382952eeb5b2ad23bc`, frozen 2026-12-31 22:03:53 UTC. Only games dated December 31, 2026 or later count, and at least 600 must be available. Earlier 2026–27 games are used for expected minutes only.

1. Five-on-five xG error lower than with no player information, 95% interval above zero.
2. Five-on-five goals error lower than with no player information.
3. Five-on-five goals error lower than the role baseline.
4. Correlation with full-game goal margin higher than the role baseline.
5. Goalie rate error lower than league average.

A rehearsal frozen on data through 2024–25 and scored on 689 games from December 31, 2025 passed the first four. It missed the goalie rule, .5384 against .5368. Half a season says little about goalies, so that rule is close to a coin flip.

## Limits

- The forecast is a preseason one. [Version 3](hockey-v3.md) also learns from current-season games.
- Expected minutes use who dressed and which goalie played most.
- The baseline's club credit can include teammates, coaching and goaltending.

## Replay

All commands are local and offline. Run [hockey_v2.py](../../scripts/python/nhl_rating/hockey_v2.py) from the repository root with the local NHL rating root and `backtest`, `freeze` or `score`. Scoring needs the digest above and a folder from [export-hockey-season.mts](../../scripts/src/commands/ratings/export-hockey-season.mts). The baseline is in [hockey_role.py](../../scripts/python/nhl_rating/hockey_role.py). Outputs are in hockey-evidence/v2, with the full ranking in talent-2027.csv.

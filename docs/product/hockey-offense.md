# Why the locked candidate cut star offense

The cut came from how the calibration was fitted. It does not describe the players. The calibration used the minutes players received, and those minutes partly depend on the score. Remove the calibration step from the next version. This study uses seasons ending 2019–26 only. The 2026–27 games were not read, and the [locked candidate](hockey-candidate.md) is unchanged.

It also corrects an earlier claim. The new model does not yet beat WAR 2.3.

## The cause

The locked model multiplies forward offense by 0.58. The same forecasts give different scales depending on the comparison. A scale of 1 means no change. Brackets are 95% intervals.

| Forward offense scale, goals | Scale |
| --- | ---: |
| Whole games, minutes actually played (locked model) | 0.58 [0.39, 0.75] |
| Whole games, minutes expected beforehand | 0.84 [0.64, 1.02] |
| Same team, game to game, minutes actually played | −0.42 [−0.78, −0.05] |
| Same team, game to game, minutes expected beforehand | 1.09 [0.70, 1.48] |
| Shift by shift, after score and faceoff zone | 1.24 [1.16, 1.33] |

The third row is the giveaway. Taken literally, a team scores less when its better offensive forwards play more. With minutes expected from who dressed and their earlier ice time, the result returns to about 1. The likely reason is that the score changes who plays. Offensive skaters had slightly more ice than usual while tied or trailing and less while leading. Defensive skaters showed the opposite pattern, which is consistent with their scales being pushed above 1. Expected minutes explain about 60% of the forward cut. The remaining gap from 1 is within the margin of error.

The effect on stars is large. After accounting for all ten skaters, venue, faceoff zone and score, lines with a top-ten offensive forward outscored the locked forecast by 0.65 goals per hour more than lines with forwards ranked below 90th. Without calibration that gap is 0.21.

## Alternatives

Each version was fitted on earlier seasons and tested on 3,913 games in 2024–26 with expected minutes. Positive gains mean less error than the locked model.

| Version | Goals gain | xG gain | Hart | Norris | Selke, defense |
| --- | ---: | ---: | ---: | ---: | ---: |
| Locked | | | 5/30 | 8/30 | 10/30 |
| No calibration | 0.00% [−0.12, +0.13] | +0.40% [+0.17, +0.63] | 10/30 | 13/30 | 10/30 |
| Refit with expected minutes | −0.03% [−0.08, +0.02] | +0.01% [−0.08, +0.09] | 6/30 | 9/30 | 10/30 |
| Refit shift by shift | −0.14% [−0.30, +0.01] | −0.02% [−0.30, +0.23] | 11/30 | 12/30 | 10/30 |

No calibration is the simplest version and none of the others beats it. Vezina stays at 12 of 27 in all four. Votes did not set any value. With actual minutes the locked model still leads on goals by 0.15%, which is the advantage the flawed comparison was rewarding.

The cost is two-way value. Selke overlap using total value falls from 8 to 5 of 30, and Anton Lundell moves from 85th to 117th among forwards.

| Preseason 2026–27 rank | Locked | No calibration |
| --- | ---: | ---: |
| Nathan MacKinnon, F | 12 | 3 |
| Nikita Kucherov, F | 17 | 4 |
| Cale Makar, D | 15 | 8 |
| Quinn Hughes, D | 4 | 1 |
| Adam Fox, D | 2 | 2 |
| Jaccob Slavin, D | 7 | 15 |
| Brandon Hagel, F | 2 | 5 |
| Logan O'Connor, F | 15 | 84 |

## Correction: comparison with WAR 2.3

Earlier tests multiplied each rating by minutes actually played. That penalizes ratings which value offense. Repeating the full-game margin test for 2024–26 with expected minutes reverses the order.

| Correlation with goal margin | Actual minutes | Expected minutes |
| --- | ---: | ---: |
| WAR 2.3 | .194 | **.248** |
| Locked candidate | **.213** | .230 |
| No calibration | .204 | .234 |
| First independent model | .195 | .223 |

Expected minutes improve every rating even though they contain less information about the game, which supports using them. WAR 2.3 leads the locked model by .018 (.004 to .032) and the uncalibrated one by .014 (.002 to .026). Two diagnostic changes to the uncalibrated ratings account for most of that. Rating newcomers at the lower quartile of their position, not the average, reaches .238. Also using WAR 2.3's goalie ratings reaches .244, and the remaining gap of .003 (−.007 to +.014) is not distinguishable from zero.

The 2026–27 check in the candidate report used actual minutes, so its win over WAR 2.3 should not be relied on. The first four checks there share the same weakness. The goalie check does not.

## Limits

- Expected minutes use who dressed and which goalie played most. They remove tonight's distribution of ice time, not lineup decisions.
- Shift comparisons can still favor players who stay on during long offensive possessions.
- These seasons have now informed several choices. The next version needs new games.

## Next step

[Version 2](hockey-v2.md) has no calibration step, lower starting values for newcomers and a new goalie forecast. It is judged on hockey results against a line and club baseline, and WAR 2.3 is no longer a comparison.

## Replay

Run [hockey_offense.py](../../scripts/python/nhl_rating/hockey_offense.py) from the repository root with the local NHL rating root, after the candidate backtest. It takes about two minutes and writes scales, fits, star lines, goal tests, margins, votes and both rankings to hockey-evidence/offense.

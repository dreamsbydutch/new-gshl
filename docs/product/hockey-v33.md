# Hockey talent, version 3.3

Version 3.3 is [version 3.2](hockey-v32.md) with the best available estimate of how positions compare. Defensemen's five-on-five play now counts 8.6% more, and the fringe level is lower at every position. The scale reads the same way: 100 is the usual best player, 50 an average regular and 40 a fringe player. Ratings here run through December 30, 2026. Production ratings are unchanged, and no nightly job runs this yet. [Version 3.4](hockey-v34.md) builds on this one.

## Why it changed

Version 3.2 treated positions as equal unless one check proved otherwise. No single check did, but they all leaned the same way. Version 3.3 combines them, and steadier checks count for more.

**Defensemen count for more at five-on-five.** Zero would mean an equal balance. The two checks are combined with a starting guess of 0% ± 20%, which gives +8.6%.

| Measured on | Extra weight for defensemen |
| --- | ---: |
| Individual shifts | +5% ± 7% |
| Whole games | +49%, likely between +23% and +80% |

**Fringe players are worse than their ratings.** These are net goals an hour compared with what their ratings said. The combined figure, −.049 ± .017, is used at every position. Lowering the fringe level makes regulars more valuable, mostly goalies, who play the whole game.

| Measured on | Forwards | Defensemen | Goalies |
| --- | ---: | ---: | ---: |
| Shifts or shots | −.026 ± .030 | −.048 ± .036 | −.039 ± .040 |
| Whole games | −.126 ± .068 | −.053 ± .069 | −.088 ± .052 |

The goalie ratings themselves did not need stretching. A point of goalie rating was worth .89 ± .25 of a point in later results, where 1 is perfect.

## What changed for players

| Best players today | Forwards | Defensemen | Goalies |
| --- | ---: | ---: | ---: |
| Top 50, version 3.2 | 39 | 10 | 1 |
| Top 50, version 3.3 | 38 | 11 | 1 |
| Top 100, version 3.2 | 74 | 23 | 3 |
| Top 100, version 3.3 | 69 | 28 | 3 |
| Top 200, version 3.2 | 139 | 55 | 6 |
| Top 200, version 3.3 | 133 | 58 | 9 |

| Player | Version 3.2 | Version 3.3 | Overall rank |
| --- | ---: | ---: | ---: |
| Connor McDavid, F | 111 | 111 | 1 |
| Quinn Hughes, D | 87 | 91 | 5 |
| Adam Fox, D | 84 | 87 | 10 |
| Lane Hutson, D | 79 | 82 | 14 |
| Cale Makar, D | 77 | 80 | 20 |
| Moritz Seider, D | 76 | 79 | 22 |
| Ilya Sorokin, G | 70 | 72 | 41 |
| Logan Thompson, G | 63 | 66 | 70 |
| Connor Hellebuyck, G | 63 | 65 | 76 |

With today's formula, 8 to 13 defensemen make the top 50 each season. Goalies take at most one place, except for four in 2022–23.

## How exact a rating is

Ratings were rebuilt from two random halves of all games, four separate times. The differences put the typical error at about 5 points for the best players and 4 for other regulars. This covers luck in the games only, not flaws in the method.

## Cale Makar

Makar is 80, fourth among defensemen and 20th overall. Only 20 players are at 80 or higher. This is today's formula applied to each season, so these are not forecasts made at the time.

| After season | Rating | Rank among defensemen | Norris vote |
| --- | ---: | ---: | ---: |
| 2020–21 | 74 | 3 | |
| 2021–22 | 85 | 1 | 1 |
| 2022–23 | 84 | 1 | 3 |
| 2023–24 | 73 | 3 | 3 |
| 2024–25 | 78 | 2 | 1 |
| 2025–26 | 73 | 7 | 2 |
| Today | 80 | 4 | |

- **For him.** His scoring and setup passing are the strongest of any defenseman, his special-teams value tops Hughes and Fox, and he ranks first on ice time and club strength.
- **Against him.** Colorado stays good without him. It outscores opponents by .46 goals an hour with him off the ice and 1.00 with him on. New York without Fox and Vancouver without Hughes were both outscored. Makar's chance prevention is also only a little above average for a regular.
- **How sure.** With an error of about 5 points, anything from 2nd to 12th fits the evidence. He cannot be separated from Hutson or Seider.

| Goals over 82 games | Attack | Defense | Special teams |
| --- | ---: | ---: | ---: |
| Quinn Hughes | 13.5 | 5.2 | 5.8 |
| Adam Fox | 11.6 | 8.4 | 3.6 |
| Lane Hutson | 11.1 | 5.8 | 3.3 |
| Cale Makar | 8.8 | 4.0 | 6.1 |
| Moritz Seider | 2.7 | 12.7 | 3.0 |

**Tried and dropped.** These asked whether strong teammates hide his credit. None moved him above fourth, and none improved forecasts overall.

- Adding club strength helped goals (+.10%) and hurt chances (−.15%).
- Adding his line changed nothing.
- Starting on-ice credit from a player's own production made forecasts slightly worse at both strengths tried.

## Forecasts

The change was meant to fix the balance. Goals and margins are level with version 3.2. Chances are slightly worse, by .03% [.02, .05], in the 2022–26 games.

| Measure, 2022–26, 6,371 games | Line and club | Version 3 | Version 3.2 | Version 3.3 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals, gain over no player information | +1.33% | +1.49% | +1.46% | +1.45% |
| Five-on-five xG, gain over no player information | +2.62% | +3.37% | +3.49% | +3.46% |
| Correlation with full-game goal margin | .274 | .290 | .288 | .288 |

| Measure, 2026–27 through December 30, 632 games | Line and club | Version 3 | Version 3.2 | Version 3.3 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals gain | +1.68% | +2.31% | +2.27% | +2.30% |
| Five-on-five xG gain | +1.73% | +2.27% | +2.53% | +2.52% |
| Margin correlation | .318 | .321 | .320 | .321 |

Earlier versions had already been tested on these 632 games. In the 2022–26 tests, each season's stretch came from earlier seasons only. Trophy votes barely moved: one more Hart match, one fewer Selke match, and the same for the Norris and Vezina.

## The next clean test

Only games from December 31, 2026 onward count, at least 600 of them, scored once with `check --start 2026-12-31`. Version 3.3 should match version 3.2 on goals and margin correlation, and trail it on xG by no more than .05%.

SHA-256 of hockey_v33.py: `eb5a8b4c1124a561b7deafeb6ceede86c9cb56b4cdaa34b3191bec2b5ab41bb4`. It relies on the files listed for [version 3.2](hockey-v32.md), [version 3.1](hockey-v31.md) and [version 3](hockey-v3.md).

## Limits

- The 8.6% is a best estimate, not a proven figure. Whole games want far more and shifts a little less.
- The corrections were learned from the same seasons used to set the scale.
- This rates lasting skill. A goalie's great season mostly does not carry over, so it belongs in a season rating, which is not built yet.

## Replay

All commands are local and offline, run from the repository root with the local NHL rating root.

1. Update the evidence and both sets of `blocks` as in [version 3.2](hockey-v32.md#replay).
2. [hockey_v33.py](../../scripts/python/nhl_rating/hockey_v33.py) `current` for today's ratings and `history` for each season's. `learn` repeats the two corrections. `backtest` and `check` work as before.

Outputs are in hockey-evidence/v33, with every player in talent-today.csv.

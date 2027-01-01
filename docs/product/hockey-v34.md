# Hockey talent, version 3.4

Version 3.4 is [version 3.3](hockey-v33.md) with one rule changed. How a club does without a player can only help the player. A clear decline earns a bonus, and a club that holds up costs nothing. Results against tough opponents now count for more. The scale reads the same way: 100 is the usual best player, 50 an average regular and 40 a fringe player. Ratings here run through December 30, 2026. Production ratings are unchanged. [Version 3.5](hockey-v35.md) builds on this one.

## What was wrong

Version 3.3 judged on-ice results against the same teammates without the player. That cuts both ways. A star on a deep club was marked down because the club stayed good without them, as with Cale Makar and Colorado.

## How it works now

1. **Own rating.** Production, role, ice time and special teams count as before. On-ice results now mean how the club did with the player on, and never how it did without. The strength of the five opponents is allowed for, using ratings from before that month.
2. **Is the decline clear?** Each club's five-on-five results with the player are compared with its results without, in the same season. Bench time and missed games both count as time without. A decline no bigger than its usual error counts for nothing. It counts in part above that, and in full at three times the error. Small changes are treated as luck or schedule.
3. **Bonus.** If the decline is clear, the player gets the part of it that linemates do not explain. It is never below zero, and it levels off at .10 net goals an hour. Small bonuses are paid almost in full.

Today 147 of 923 active players have a bonus. For 12 it is worth 5 points or more, and the largest is 8.

| Player | Club's decline without them, per hour | Bonus before the limit | Bonus now |
| --- | ---: | ---: | ---: |
| Adam Fox, D | .98 ± .14 | 18 | 7 |
| Lane Hutson, D | 1.16 ± .22 | 18 | 8 |
| Matthew Schaefer, D | .81 ± .29 | 13 | 8 |
| Quinn Hughes, D | .64 ± .14 | 12 | 8 |
| Moritz Seider, D | .44 ± .15 | 12 | 7 |
| Auston Matthews, F | .85 ± .12 | 10 | 5 |
| Zach Werenski, D | .38 ± .12 | 9 | 7 |
| Nick Suzuki, F | .46 ± .15 | 9 | 5 |
| Connor McDavid, F | 1.02 ± .12 | 2 | 2 |
| Nathan MacKinnon, F | .87 ± .12 | 0 | 0 |
| Cale Makar, D | .54 ± .14 | 0 | 0 |

The decline is the average of goals and expected goals. A zero does not mean the player has no effect. It means the own rating already covers the whole decline.

## Why opponents count

Plain on-ice results first ignored who was on the other side. That undersold defensemen who are sent out against top lines every night. Moritz Seider faces the fifth-hardest opponents of 192 regular defensemen, and often does it with weaker teammates.

| Defensemen with hard matchups | Before | After |
| --- | ---: | ---: |
| Jake Sanderson | 74 | 75 |
| Moritz Seider | 72 | 74 |
| Artem Zub | 58 | 59 |
| Erik Cernak | 54 | 56 |

Seider's chance prevention went from .9 to 1.6 standard deviations better than a regular defenseman. Some others slipped, such as Shayne Gostisbehere by about a point.

Forecasts are level with and without the change, so fairness is the reason for it. From 2022 to 2026 the goals gain went from 1.43% to 1.45% and the xG gain from 3.44% to 3.43%, and the margin correlation stayed at .281.

Weak teammates are still not allowed for directly. Doing that would also mark down players on strong clubs, which this version is meant to stop.

## Why linemates count

The simpler bonus would pay for the whole decline. Later shifts did not support that, because players who ride with a star show the same decline as the star. These are later net results for each point of bonus, in 2019–20 to 2025–26. The own rating is worth about 1.2 to 1.3 on goals, so a fair bonus should be too.

| Bonus | Forwards, goals | Forwards, chances | Defensemen, goals | Defensemen, chances |
| --- | ---: | ---: | ---: | ---: |
| The part linemates do not explain | 1.83 ± .53 | 1.60 ± .19 | 1.73 ± .71 | .97 ± .26 |
| What the whole decline adds to that | −.08 ± .09 | −.09 ± .03 | −.03 ± .16 | .03 ± .06 |

Paying for the whole decline would put Makar first or second among defensemen.

## Why it levels off

The limit was added after a first try without one, which had Adam Fox's bonus at 19 points. Later shifts paid back the first .10 of a bonus in full and nothing clear past it.

| Part of the bonus | Forwards, goals | Forwards, chances | Defensemen, goals | Defensemen, chances |
| --- | ---: | ---: | ---: | ---: |
| The first .10 an hour | 2.40 ± .73 | 2.30 ± .27 | 1.77 ± .98 | 1.21 ± .36 |
| Anything past .10 | −.34 ± 1.99 | −1.01 ± .74 | 1.61 ± 2.16 | .27 ± .80 |

Few players get past .10, so the second row is rough, above all on goals. The limit keeps about 93% of what bonuses add on chances and 85% on goals.

**Goalies** get no bonus. A club's decline in front of its other goalies said nothing beyond the goalie's own saves (−.22 ± .13).

## What changed for players

| Player | Version 3.3 | Version 3.4 | Overall rank |
| --- | ---: | ---: | ---: |
| Connor McDavid, F | 111 | 115 | 1 |
| Nathan MacKinnon, F | 90 | 95 | 3 |
| Auston Matthews, F | 94 | 89 | 6 |
| Quinn Hughes, D | 91 | 87 | 7 |
| Ilya Sorokin, G | 72 | 85 | 12 |
| Cale Makar, D | 80 | 85 | 14 |
| Martin Necas, F | 67 | 77 | 27 |
| Logan Thompson, G | 66 | 77 | 29 |
| Adam Fox, D | 87 | 76 | 31 |
| Mikko Rantanen, F | 64 | 76 | 32 |
| Evan Bouchard, D | 70 | 75 | 36 |
| Connor Hellebuyck, G | 65 | 75 | 37 |
| Moritz Seider, D | 79 | 74 | 41 |
| Lane Hutson, D | 82 | 73 | 43 |
| Brock Faber, D | 51 | 63 | 101 |
| Alex Vlasic, D | 54 | 47 | 389 |

Good players on strong clubs gained most. Players whose rating leaned on a large club decline lost most, because the bonus pays for only the first part of it.

**Goalies rose about 10 to 13 points at the top.** This is a side effect. Whole games set how skaters and goalies compare, and the new skater ratings need less boosting there (1.20, down from 1.49). Shifts on their own give skaters about the same weight.

| Best players today | Forwards | Defensemen | Goalies |
| --- | ---: | ---: | ---: |
| Top 50, version 3.3 | 38 | 11 | 1 |
| Top 50, version 3.4 | 37 | 10 | 3 |
| Top 100, version 3.3 | 69 | 28 | 3 |
| Top 100, version 3.4 | 73 | 21 | 6 |

Cale Makar's rank among defensemen, with today's formula applied to each season:

| After season | 2020–21 | 2021–22 | 2022–23 | 2023–24 | 2024–25 | 2025–26 | Today |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Version 3.3 | 3 | 1 | 1 | 3 | 2 | 7 | 4 |
| Version 3.4 | 1 | 1 | 1 | 1 | 1 | 1 | 2 |

Ratings rebuilt from random halves of all games, three times, put the typical error at about 4 points for top skaters and 7 for top goalies. This covers luck in the games only.

## What the rule costs

A club that holds up without a player does say something about the player. In later shifts that evidence was clearly real, and this version ignores it on purpose. Overall forecasts lose a little.

| Measure, 2022–26, 6,371 games | Line and club | Version 3 | Version 3.3 | Version 3.4 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals, gain over no player information | +1.33% | +1.49% | +1.45% | +1.45% |
| Five-on-five xG, gain over no player information | +2.62% | +3.37% | +3.46% | +3.43% |
| Correlation with full-game goal margin | .274 | .290 | .288 | .281 |

Only the margin loss is beyond chance, at −.007 [−.012, −.001]. Goals and chances are level with version 3.3. The limit itself costs nothing that shows here. In the build before opponents were allowed for, results without it were .282 on margin and +3.38% on chances.

| Measure, 2026–27 through December 30, 632 games | Line and club | Version 3 | Version 3.3 | Version 3.4 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals gain | +1.68% | +2.31% | +2.30% | +2.38% |
| Five-on-five xG gain | +1.73% | +2.27% | +2.52% | +2.74% |
| Margin correlation | .318 | .321 | .321 | .330 |

Version 3.4 leads on this season's games, but by less than chance allows. Earlier versions had already been tested on them.

Trophy votes are an outside check only. These are matches with the voting after each season, 2022 to 2026.

| Award | Version 3.3 | Version 3.4 |
| --- | ---: | ---: |
| Hart | 20 | 21 |
| Norris | 25 | 28 |
| Selke, by defense | 8 | 12 |
| Vezina | 34 | 34 |

**Tried and dropped.** Leaving on-ice results out of the own rating altogether lost 9% of the goals gain on shifts and 20% of the chances gain.

## The next clean test

Only games from December 31, 2026 onward count, at least 600 of them, scored once with `check --start 2026-12-31`. Version 3.4 should stay within .01 of version 3.3 on margin correlation.

SHA-256 of hockey_v34.py: `780f11840c477a011292c26054a1d45d4803ca7f806dfe77389eb28f50b0795e`. It relies on the files listed for [version 3.3](hockey-v33.md) and earlier versions.

## Limits

- Plain on-ice results share credit among linemates, so players beside stars are somewhat flattered. That is the price of not using the time without them.
- The bonus, its limit and the rule were designed with the 2020–26 seasons in view.
- The comparison with public ratings was not rerun for versions 3.3 and 3.4.

## Replay

All commands are local and offline, run from the repository root with the local NHL rating root.

1. Update the evidence and blocks as in [version 3.3](hockey-v33.md#replay).
2. [hockey_v34.py](../../scripts/python/nhl_rating/hockey_v34.py) `evidence`, then `blocks`, then `current` for today's ratings and `history` for each season's. `bonus` repeats the evidence for the bonus. `learn`, `backtest` and `check` work as before.

Outputs are in hockey-evidence/v34, with every player in talent-today.csv.

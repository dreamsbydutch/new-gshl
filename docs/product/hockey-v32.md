# Hockey talent, version 3.2

Version 3.2 is [version 3.1](hockey-v31.md) with a fairer balance between forwards and defensemen. The scale reads the same way: 100 is the usual best player, 50 an average regular and 40 a fringe player. Ratings here run through December 30, 2026. Production ratings are unchanged, and no nightly job runs this yet. [Version 3.3](hockey-v33.md) builds on this one.

## What was wrong

With little ice time to go on, version 3.1 fell back toward an average player. Fringe players are not average, and the error ran in opposite directions. Fringe defensemen did worse than their ratings and fringe forwards did a little better. Since everyone is measured against a fringe player at their position, good defensemen looked too replaceable.

Version 3.2 learns from later shifts what light use says about a player at each position. It now raises forwards with almost no ice time by about .05 net goals an hour and lowers defensemen by about the same. It fades to nothing at the ice time of the league's last regular.

| Fringe defensemen's results against their ratings, less the same for forwards | Version 3.1 | Version 3.2 |
| --- | ---: | ---: |
| Goals an hour | −.067 ± .115 | −.028 ± .115 |
| Scoring chances an hour | −.093 ± .043 | −.059 ± .043 |

Zero would be perfect. Here fringe means outside the league's most used 384 forwards or 192 defensemen over the past year. Four other definitions agree on chances, and three of the four agree on goals. Part of the remaining gap on chances is expected, because forwards' ratings include finishing and chances do not.

## What changed for players

Defensemen gained about 1 point at the top and a third of a point at the bottom. Forwards lost about a third of a point. Order within each position barely moved.

| Best players today | Forwards | Defensemen | Goalies |
| --- | ---: | ---: | ---: |
| Top 50, version 3.1 | 39 | 10 | 1 |
| Top 50, version 3.2 | 39 | 10 | 1 |
| Top 100, version 3.1 | 77 | 20 | 3 |
| Top 100, version 3.2 | 74 | 23 | 3 |
| Top 200, version 3.1 | 145 | 49 | 6 |
| Top 200, version 3.2 | 139 | 55 | 6 |

| Player | Version 3.1 | Version 3.2 | Overall rank |
| --- | ---: | ---: | ---: |
| Connor McDavid, F | 111 | 111 | 1 |
| Brandon Hagel, F | 88 | 88 | 7 |
| Aleksander Barkov, F | 88 | 87 | 8 |
| Quinn Hughes, D | 86 | 87 | 10 |
| Adam Fox, D | 83 | 84 | 12 |
| Lane Hutson, D | 78 | 79 | 21 |
| Cale Makar, D | 76 | 77 | 25 |
| Moritz Seider, D | 76 | 76 | 28 |
| Matthew Schaefer, D | 75 | 76 | 30 |
| Ilya Sorokin, G | 70 | 70 | 50 |
| Jaccob Slavin, D | 62 | 63 | 89 |
| Sam Malinski, D | 61 | 62 | 103 |

## Is a point worth the same at both positions?

Every normal shift has three forwards and two defensemen, so ordinary results cannot rank one position above the other. They can show whether ratings are stretched or squeezed at one of them. These are results per point of rating in 2019–20 to 2025–26, so equal numbers mean a fair balance.

| Measured in | Forwards | Defensemen | Gap |
| --- | ---: | ---: | ---: |
| Whole games, goals | 1.32 | 1.96 | .65 ± .62 |
| Whole games, five-on-five goals | 1.11 | 1.55 | .43 ± .56 |
| Whole games, five-on-five chances | 1.30 | 1.42 | .11 ± .30 |

On individual shifts a point of version 3.1 was worth 1.22 goals for forwards and 1.29 for defensemen, in a one-time check. Whole games hint that defensemen deserve more, but the gap nearly vanishes on chances, which are much less noisy. A separate multiplier for defensemen did not improve later forecasts, so both positions count equally.

The evidence leaves room for defensemen to count 6% to 12% more. That would add 2 to 4 points to the best of them and at most 2 more defensemen to the top 50. Whole-game goals taken alone would put 19 there, but that one measure is not reliable enough.

## Why forwards still lead

- **Ratings spread further among forwards.** Regulars differ by .19 net goals an hour for forwards and .155 for defensemen at five-on-five.
- **Forwards gain more on the power play.**
- **Defense is changing.** Today's formula puts 5 to 9 defensemen in the top 50 in each season before 2025–26, and 12 in that season, when the spread among defensemen jumped from .136 to .155.

Neil Paine's ratings averaged 11 defensemen in the top 50 over 2021–22 to 2024–25. Version 3.2, as it would have stood at the time, averaged 4. His goalies also take about 10 places. Those are single-season results, while these ratings hold back whatever has not been shown to last.

## Forecasts

The tests are version 3.1's own. The change was meant to fix the balance, and it neither helps nor hurts forecasts.

| Measure, 2022–26, 6,371 games | Line and club | Version 3 | Version 3.1 | Version 3.2 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals, gain over no player information | +1.33% | +1.49% | +1.46% | +1.46% |
| Five-on-five xG, gain over no player information | +2.62% | +3.37% | +3.49% | +3.49% |
| Correlation with full-game goal margin | .274 | .290 | .288 | .288 |

| Measure, 2026–27 through December 30, 632 games | Line and club | Version 3 | Version 3.1 | Version 3.2 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals gain | +1.68% | +2.31% | +2.26% | +2.27% |
| Five-on-five xG gain | +1.73% | +2.27% | +2.56% | +2.53% |
| Margin correlation | .318 | .321 | .318 | .320 |

Versions 3 and 3.1 had already been tested on these 632 games. Results against public ratings match version 3.1's. Hart, Norris and Vezina counts after each season did not change.

**Tried and dropped.** Letting light use change attack and defense separately looked much better on shifts, in all five seasons. It had learned that depth lines play a slower game at both ends, which is how they are used and not how good they are. In full games it was worse on goals than version 3, −0.07% [−0.13, 0.00], so only the net effect was kept.

## The next clean test

Only games from December 31, 2026 onward count, at least 600 of them, scored once with `check --start 2026-12-31`. Version 3.2 should match version 3.1 on goals, xG and margin correlation. Then `positions` should be rerun on the finished season. If defensemen still count for clearly more than forwards in whole games, their weight should rise.

SHA-256 of hockey_v32.py: `43078cb99275e0255fb528221501a852b7b80d0dc32d044be580532cf31d9d4d`. It relies on [version 3.1](hockey-v31.md) and [version 3](hockey-v3.md) files listed in those documents.

## Limits

- The gap between positions is known to within about 5 points on goals and 2 on chances.
- The balance between skaters and goalies was not studied here.
- The fixed scale and the seasons behind these checks overlap.

## Replay

All commands are local and offline, run from the repository root with the local NHL rating root.

1. Update the evidence and version 3.1's `blocks` as in [version 3.1](hockey-v31.md#replay).
2. [hockey_v32.py](../../scripts/python/nhl_rating/hockey_v32.py) `blocks`, then `current` for today's ratings. `positions` repeats the balance checks. `backtest`, `check` and `scale` work as before.
3. [hockey_public.py](../../scripts/python/nhl_rating/hockey_public.py) repeats the public comparison for both versions.

Outputs are in hockey-evidence/v32, with every player in talent-today.csv.

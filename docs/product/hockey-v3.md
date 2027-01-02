# Hockey talent, version 3

[Version 3.1](hockey-v31.md) builds on this one.

Version 3 uses every usable game, from October 2016 through the latest one played. Each game counts a little less every day. It can be updated after any night of games. The ratings here run through December 30, 2026. Production ratings are unchanged, and no nightly job runs this yet.

No earlier rating, salary or award vote is used. The yardsticks are later NHL games and the [line and club baseline](hockey-v2.md).

## How games fade

A game loses about 0.095% of its weight each day, and half after two years. Days count the same in and out of season, so there are no jumps between seasons.

| Season | Average weight of a game | Share of all evidence |
| --- | ---: | ---: |
| 2026–27 so far | .96 | 17% |
| 2025–26 | .71 | 26% |
| 2024–25 | .51 | 19% |
| 2023–24 | .36 | 13% |
| 2022–23 | .25 | 9% |
| 2016–17 to 2021–22 | .03 to .18 | 16% |

The two-year speed was measured. For each speed, ratings were rebuilt at the start of every month and tested on that month's five-on-five shifts in 2022–26. The table shows the error removed, so higher is better.

| Time to lose half its weight | With current-season games | Stopping at opening day |
| --- | ---: | ---: |
| Six months | 335.0 | 290.9 |
| One year | 351.1 | 304.9 |
| **Two years** | **354.4** | 307.7 |
| Four years | 351.0 | 305.2 |
| Never, all games equal | 341.0 | 297.6 |

- Current-season games improve the result by about 15%.
- Equal weights are worse than any fade of one to four years. In an earlier build, equal weights on everything also lost to equal weights on the last three seasons, 341.0 to 345.2.
- Two years was also the best single speed in 2022, 2023, 2024, 2025 and 2026 when chosen from earlier seasons only.
- A separate speed for each statistic did not help when chosen the same way (355.0 against 356.3, averaged by season).
- Goalies also do best at two years.

## Five-season test

Each month of 2022–26 was forecast from earlier games only, using minutes expected before each game. That is 6,371 games. The baseline fades and updates in the same way and shares version 3's goalies and special teams.

| Measure | Version 2 | Line and club | All games equal | Version 3 |
| --- | ---: | ---: | ---: | ---: |
| Five-on-five goals, gain over no player information | +1.18% | +1.33% | | **+1.49%** |
| Five-on-five xG, gain over no player information | +2.72% | +2.62% | | **+3.37%** |
| Correlation with full-game goal margin | .268 | .274 | .281 | **.290** |
| Goalie error removed | 3.8 | same goalies | 6.1 | **7.8** |

| Version 3 against | Goals | xG | Margin correlation |
| --- | ---: | ---: | ---: |
| Version 2 | +0.31% [0.18, 0.44] | +0.67% [0.44, 0.90] | +.022 [.014, .031] |
| Line and club | +0.16% [−0.02, 0.35] | +0.76% [0.45, 1.06] | +.016 [.009, .023] |
| All games equal | +0.08% [0.01, 0.15] | +0.20% [0.07, 0.33] | +.009 [.005, .014] |

The baseline is a strong rival once it updates during the season. Version 3's lead on goals is not certain. Adding club strength to version 3 raised goals by 0.10%, lowered xG by 0.26% and did not improve margin, so it stays out.

The 2022–26 seasons informed these choices. Monthly updates also understate a nightly one slightly.

## 2026–27 so far

This was run once after the design was final, on the 632 usable games through December 30. No version 3 choice used them. An [earlier model](hockey-candidate.md) had already been tested on them.

| Measure | Version 2 | Line and club | Version 3 |
| --- | ---: | ---: | ---: |
| Five-on-five goals gain | +2.16% | +1.68% | **+2.31%** |
| Five-on-five xG gain | **+2.48%** | +1.73% | +2.27% |
| Margin correlation | .313 | .318 | **.321** |

Only the goals lead over the baseline is clear, +0.64% [0.05, 1.15]. The gaps to version 2 are too small to call after three months, and version 2 is ahead on xG.

## Award check

Players with votes who were in the top ten, 2022–26. Votes set nothing. "Forecast" uses opening-day ratings. "After" also knows the season being voted on.

| Award | Version 2 forecast | Version 3 forecast | Version 3 after | Line and club after |
| --- | ---: | ---: | ---: | ---: |
| Hart | 16/50 | 16/50 | 22/50 | **25/50** |
| Norris | 20/50 | 17/50 | **26/50** | 23/50 |
| Vezina | 17/44 | 20/44 | **29/44** | **29/44** |
| Selke, total value | 10/50 | 8/50 | **12/50** | 3/50 |
| Selke, defense only | 8/50 | 7/50 | 9/50 | **15/50** |

A talent rating spans several seasons, so it should not match one season's votes closely. Forward defense is still the weakest part.

## Ratings through December 30, 2026

Ranks are within position, among players who have played this season.

| Player | Opening day | Now | Line and club |
| --- | ---: | ---: | ---: |
| Connor McDavid, F | 1 | 1 | 1 |
| Nikita Kucherov, F | 3 | 2 | 3 |
| Nathan MacKinnon, F | 2 | 4 | 2 |
| Aleksander Barkov, F | 7 | 7 | 14 |
| Brandon Hagel, F | 13 | 8 | 33 |
| Macklin Celebrini, F | 34 | 18 | 40 |
| Alex DeBrincat, F | 21 | 22 | 44 |
| Robert Thomas, F | 26 | 31 | 82 |
| Luke Evangelista, F | 64 | 38 | 74 |
| Arseny Gritsyuk, F | 199 | 60 | 152 |
| Quinton Byfield, F | 65 | 64 | 64 |
| Anton Lundell, F | 159 | 128 | 135 |
| Adam Fox, D | 1 | 1 | 10 |
| Cale Makar, D | 5 | 3 | 1 |
| Sam Malinski, D | 38 | 18 | 33 |
| Jaccob Slavin, D | 20 | 23 | 4 |
| Jordan Spence, D | 18 | 42 | 76 |
| Logan Thompson, G | 4 | 4 | same goalies |

## The next clean test

Only games from December 31, 2026 onward count, at least 600 of them, scored once with `check --start 2026-12-31`. Earlier results keep updating the ratings during the test, because each month is forecast before it is added. Version 3 should beat version 2 and the baseline on five-on-five goals and on margin correlation. The [frozen version 2 test](hockey-v2.md) still runs separately.

SHA-256 of the code to be tested:

- hockey_v3.py `9016e68c454c805851acd3277ab042e6d365ad578628904877bd7a805790a2d5`
- hockey_state.py `48e3a34a26cc2a4c4964789a663fd8be5168825b9fcbab2733ae04990619706b`
- hockey_games.py `f156e0d3736d1a8e9ffa88967da942caf1d00486cbcbfd02e7fb90b7c914d6f0`

## Limits

- 12,124 of 12,923 regular-season games are used. The other 799 failed the shift or goal checks. Most are from 2019–20 to 2021–22.
- Playoff games are not in the archive.
- The fade is by age alone. It does not know about injuries, aging or a new role.

## Replay

All commands are local and offline. Run them from the repository root with the local NHL rating root.

1. [export-hockey-season.mts](../../scripts/src/commands/ratings/export-hockey-season.mts) adds new games to the current season.
2. [hockey_games.py](../../scripts/python/nhl_rating/hockey_games.py) writes dated per-game evidence. The nine seasons with audited totals match exactly. Use `--years 2027` with `--archive` and `--cache` for new games.
3. [hockey_v3.py](../../scripts/python/nhl_rating/hockey_v3.py) `states`, `blocks`, then `current` for today's ratings. `speeds`, `backtest` and `check` repeat the tests.

Outputs are in hockey-evidence/v3, with every player in talent-today.csv.

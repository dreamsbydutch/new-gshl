# Hockey talent, version 3.1

[Version 3.2](hockey-v32.md) builds on this one and corrects the balance between forwards and defensemen.

Version 3.1 gives every NHL player one number on an uncapped 0–100 scale. It keeps [version 3](hockey-v3.md)'s evidence, so every usable game since October 2016 counts, and each counts a little less every day. Ratings here run through December 30, 2026. Production ratings are unchanged, and no nightly job runs this yet.

No earlier WAR, salary, award vote or public rating is used.

## Reading the number

| Rating | Meaning |
| ---: | --- |
| 100 | The usual best player in the league, averaged over 2018–19 to 2025–26 |
| 50 | An average regular: 12 forwards, 6 defensemen or 2 goalies per club |
| 40 | A fringe player, the next one in line for a job |

Equal steps mean equal value at every level and position, and nothing is capped. One player is above 100 today. The numbers behind the scale are fixed in the code, so a rating never moves because other players joined or left. Goals are used underneath, but only as a common unit for comparing scoring, defense and goaltending.

## What changed

| Part | Version 3 | Version 3.1 |
| --- | --- | --- |
| Formula for forwards and defensemen | One shared formula | Mostly shared, but each position may differ a little |
| What it learns from | Later goals | Three parts later goals, one part later scoring chances |
| Weight of each part of the game | Equal | Set by whole games: five-on-five counts 1.53, special teams and penalties 1.01, goaltending 0.96 |
| Ice time | One flat workload per position | Each player's own expected minutes |
| Compared with | Average at the position | A fringe player at the position |

- Two fully separate formulas were tried. They were slightly better on goals and worse on scoring chances than a mostly shared one.
- Learning half from scoring chances was tried. It forecast chances slightly better, but goals measurably worse.
- Ice time fades faster than skill because roles change faster. It loses half its weight in 90 days, the best of eight speeds at forecasting the next month's minutes.
- Missed games never lower expected ice time. A goalie's workload is their share of the net in months they played.
- More ice time helps anyone better than a fringe player, which was not true when players were compared with average.

## Five-season test

This is version 3's own test: 6,371 games in 2022–26, rebuilt every month from earlier games only, with minutes expected before each game.

| Measure | Line and club | Version 3 | Version 3.1 |
| --- | ---: | ---: | ---: |
| Five-on-five goals, gain over no player information | +1.33% | **+1.49%** | +1.46% |
| Five-on-five xG, gain over no player information | +2.62% | +3.37% | **+3.49%** |
| Correlation with full-game goal margin | .274 | **.290** | .288 |

| Version 3.1 against | Goals | xG | Margin correlation |
| --- | ---: | ---: | ---: |
| Version 3 | −0.03% [−0.08, 0.01] | **+0.13% [0.05, 0.20]** | −.002 [−.005, .001] |
| Line and club | +0.13% [−0.03, 0.29] | **+0.89% [0.60, 1.16]** | **+.014 [.005, .022]** |

Version 3.1 is better on scoring chances and level with version 3 on the rest. Within each position the two orders are nearly the same, with a rank correlation of .99. Most of the gain is in what the number means, not in forecasting.

The 2022–26 seasons informed these choices, and ice time and the fringe level cannot be judged by this test.

**Players who changed clubs.** Later results moved 1.26 goals per goal of rating for players who moved and 1.22 for players who stayed. The credit travels with the player.

## 2026–27 so far

Run once after the design was final, on the 632 usable games through December 30. No version 3.1 choice used them, but version 3 had already been tested on them.

| Measure | Line and club | Version 3 | Version 3.1 |
| --- | ---: | ---: | ---: |
| Five-on-five goals gain | +1.68% | **+2.31%** | +2.26% |
| Five-on-five xG gain | +1.73% | +2.27% | **+2.56%** |
| Margin correlation | .318 | **.321** | .318 |

The xG lead over version 3 held up, +0.30% [0.06, 0.53]. The other gaps to version 3 are too small to call.

## Against public ratings

Every rating was frozen on opening day and forecast the same 5,185 games in 2022–23 to 2025–26 with the same expected minutes. The public ratings were averaged over earlier seasons with our fade and given their best of four settings, which favors them. The first three rows use skaters only. Higher is better.

| Correlation with | Version 3.1 | Public impact | Paine GAR | Line and club |
| --- | ---: | ---: | ---: | ---: |
| Full-game goal margin | **.253** | .230 | .226 | .233 |
| Five-on-five goals | **.177** | .166 | .159 | .161 |
| Five-on-five xG | **.306** | .303 | .261 | .269 |
| Full-game goal margin, with goalies | **.256** | .218 | .232 | .231 |

- Public impact is SportsDataverse's chance-based player impact, with its goals saved above expected for goalies. Paine GAR is Neil Paine's goals above replacement.
- Version 3.1's leads on full-game margin are clear against both. Its lead on xG over public impact is not, nor is its lead on five-on-five goals.
- Once version 3.1 is known, neither public rating adds a clear improvement.
- Goalies are too close to separate. Over 404 goalie seasons the correlations are .15 for version 3.1, .17 for public impact and .18 for Paine.
- Regulars rank similarly in public impact and version 3.1: .82 for defensemen and .76 for forwards.
- Public impact starts in 2020–21 here. Paid models such as Evolving-Hockey were not tested.

## Award check

Players with votes who were in the top ten, 2022–26, with ratings that also know the season being voted on. Votes set nothing.

| Award | Line and club | Version 3 | Version 3.1 |
| --- | ---: | ---: | ---: |
| Hart | **25/50** | 22/50 | 19/50 |
| Norris | 23/50 | **26/50** | 25/50 |
| Vezina | 29/44 | 29/44 | **34/44** |
| Selke, total value | 3/50 | **12/50** | 11/50 |
| Selke, defense only | **15/50** | 9/50 | 8/50 |

The Vezina gain comes from counting workload. Forward defense is still the weakest part.

## Ratings through December 30, 2026

Ranks are within position, among players who have played this season.

| Player | Rating | Rank | Version 3 rank | Line and club rank |
| --- | ---: | ---: | ---: | ---: |
| Connor McDavid, F | 111 | 1 | 1 | 1 |
| Auston Matthews, F | 94 | 2 | 5 | 12 |
| Nikita Kucherov, F | 92 | 3 | 2 | 3 |
| Nathan MacKinnon, F | 90 | 5 | 4 | 2 |
| Brandon Hagel, F | 88 | 7 | 8 | 33 |
| Aleksander Barkov, F | 88 | 8 | 7 | 14 |
| Macklin Celebrini, F | 83 | 11 | 18 | 40 |
| Alex DeBrincat, F | 76 | 24 | 22 | 44 |
| Robert Thomas, F | 74 | 27 | 31 | 82 |
| Luke Evangelista, F | 69 | 40 | 38 | 74 |
| Quinton Byfield, F | 69 | 41 | 64 | 64 |
| Arseny Gritsyuk, F | 63 | 70 | 60 | 152 |
| Anton Lundell, F | 58 | 115 | 128 | 135 |
| Quinn Hughes, D | 86 | 1 | 2 | 2 |
| Adam Fox, D | 83 | 2 | 1 | 10 |
| Cale Makar, D | 76 | 4 | 3 | 1 |
| Jaccob Slavin, D | 62 | 19 | 23 | 4 |
| Sam Malinski, D | 61 | 25 | 18 | 33 |
| Jordan Spence, D | 58 | 33 | 42 | 76 |
| Ilya Sorokin, G | 70 | 1 | 1 | same goalies |
| Logan Thompson, G | 63 | 2 | 4 | same goalies |
| Connor Hellebuyck, G | 63 | 3 | 3 | same goalies |

The top 50 has 39 forwards, 10 defensemen and 1 goalie. Version 3 had 33, 14 and 3. Goalies sit closer together because their results are the hardest to repeat, so a hot season moves them less.

## The next clean test

Only games from December 31, 2026 onward count, at least 600 of them, scored once with `check --start 2026-12-31`. Version 3.1 should beat the line and club baseline on five-on-five goals, xG and margin correlation, and beat version 3 on xG without a clear loss on goals. The frozen version 2 and version 3 tests still run separately.

SHA-256 of hockey_v31.py: `11e808c8f9f96f23f5bc575f2a9354ecbf6304b0c081fdfb4010c1a3c7b24ace`. It relies on the version 3 files listed in [that document](hockey-v3.md).

## Limits

- The balance between forwards, defensemen and goalies is the least certain part. Whole games hint that defensemen may deserve somewhat more, but five seasons cannot settle it.
- Expected ice time reflects a coach's current use. It takes about three months to reflect half of a sudden change in role.
- It has the same missing games and no playoffs, as in version 3.

## Replay

All commands are local and offline, run from the repository root with the local NHL rating root.

1. Update the games, `states` and `blocks` as in [version 3](hockey-v3.md#replay).
2. [hockey_v31.py](../../scripts/python/nhl_rating/hockey_v31.py) `blocks`, then `current` for today's ratings. `backtest` and `check` repeat the tests. `scale` recomputes the fixed numbers and does not change them.
3. [hockey_public.py](../../scripts/python/nhl_rating/hockey_public.py) repeats the public comparison from the saved public files.

Outputs are in hockey-evidence/v31, with every player in talent-today.csv.

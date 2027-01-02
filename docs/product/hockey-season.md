# Hockey season rating

The season rating says how good one player's season was. The [talent rating](hockey-v36.md) says how good the player is now. Both share the same final display scale via `hockey_v36.display()`: internally fitted with 50 as an average regular and 100 as the usual best, then smoothly mapped at output so ~73 is an average regular, 92 is an internal 80, ~114 is the usual best, and nothing is capped (the historical tables below show the pre-display 50/100 snapshot through December 30, 2026). Production ratings are unchanged. A [nightly job](../operations/hockey-nightly.md) keeps this season's ratings current.

| | Talent rating | Season rating |
| --- | --- | --- |
| Games used | Every game since 2016–17 | That season only |
| Weight of a game | Falls a little every day | The same for all |
| Missed games | Little effect | Earn nothing |
| Lucky results | Mostly discounted | Partly discounted |

## This season so far

A season in progress reads as a full one at the same pace.

| | Player | Season rating | With no games missed | Games | Talent rating |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | Connor McDavid, F | 105 | 105 | 42 | 114 |
| 2 | Leon Draisaitl, F | 92 | 92 | 42 | 95 |
| 3 | Jackson Blake, F | 91 | 91 | 38 | 71 |
| 4 | Sebastian Aho, F | 88 | 88 | 38 | 81 |
| 5 | Kirill Kaprizov, F | 86 | 91 | 37 | 90 |
| 6 | Cale Makar, D | 83 | 92 | 32 | 97 |
| 7 | Brady Tkachuk, F | 83 | 83 | 40 | 76 |
| 8 | Quinn Hughes, D | 83 | 94 | 34 | 102 |
| 9 | Matt Boldy, F | 82 | 82 | 40 | 80 |
| 10 | Miro Heiskanen, D | 82 | 92 | 32 | 85 |
| 11 | Matthew Tkachuk, F | 82 | 84 | 38 | 86 |
| 12 | Zach Benson, F | 81 | 84 | 38 | 73 |
| 13 | Jack Hughes, F | 81 | 81 | 41 | 83 |
| 14 | Macklin Celebrini, F | 80 | 82 | 39 | 78 |
| 15 | Auston Matthews, F | 78 | 78 | 41 | 89 |

## Last season

| | Player | Season rating | With no games missed | Games |
| ---: | --- | ---: | ---: | ---: |
| 1 | Connor McDavid, F | 102 | 102 | 82 |
| 2 | Nathan MacKinnon, F | 93 | 94 | 80 |
| 3 | Moritz Seider, D | 90 | 90 | 82 |
| 4 | Nikita Kucherov, F | 89 | 93 | 75 |
| 5 | Jason Robertson, F | 86 | 86 | 82 |
| 6 | Esa Lindell, D | 84 | 84 | 82 |
| 7 | Quinn Hughes, D | 84 | 91 | 74 |
| 8 | Jack Eichel, F | 83 | 89 | 73 |
| 9 | Cale Makar, D | 83 | 89 | 75 |
| 10 | Evan Bouchard, D | 83 | 83 | 82 |
| 11 | Martin Necas, F | 82 | 85 | 78 |
| 12 | Logan Thompson, G | 82 | – | 58 |
| 13 | Miro Heiskanen, D | 82 | 86 | 77 |
| 14 | Ilya Sorokin, G | 81 | – | 53 |
| 15 | Lane Hutson, D | 80 | 80 | 82 |

## Best season at each position

| Season | Forward | Defenseman | Goalie |
| --- | --- | --- | --- |
| 2016–17 | Connor McDavid 103 | Ryan Suter 79 | Sergei Bobrovsky 90 |
| 2017–18 | Connor McDavid 90 | Ryan Suter 83 | John Gibson 80 |
| 2018–19 | Sidney Crosby 88 | Brent Burns 73 | John Gibson 76 |
| 2019–20 | Nathan MacKinnon 92 | Roman Josi 82 | Connor Hellebuyck 85 |
| 2020–21 | Connor McDavid 102 | Devon Toews 91 | Connor Hellebuyck 83 |
| 2021–22 | Connor McDavid 105 | Cale Makar 96 | Igor Shesterkin 77 |
| 2022–23 | Connor McDavid 107 | Adam Fox 85 | Ilya Sorokin 91 |
| 2023–24 | Nathan MacKinnon 105 | Cale Makar 88 | Connor Hellebuyck 81 |
| 2024–25 | Nathan MacKinnon 92 | Cale Makar 100 | Connor Hellebuyck 88 |
| 2025–26 | Connor McDavid 102 | Moritz Seider 90 | Logan Thompson 82 |
| 2026–27 | Connor McDavid 105 | Cale Makar 83 | Joel Hofer 75 |

Top defensemen by season, with the place among defensemen in brackets:

| | 2020–21 | 2021–22 | 2022–23 | 2023–24 | 2024–25 | 2025–26 | 2026–27 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cale Makar | 74 (5) | 96 (1) | 76 (4) | 88 (1) | 100 (1) | 83 (4) | 83 (1) |
| Quinn Hughes | 48 (69) | 54 (37) | 73 (6) | 82 (2) | 71 (7) | 84 (3) | 83 (2) |
| Adam Fox | 84 (3) | 74 (5) | 85 (1) | 68 (14) | 73 (5) | 63 (16) | 73 (6) |
| Moritz Seider | – | 52 (41) | 64 (18) | 49 (54) | 69 (12) | 90 (1) | 64 (18) |

## How it works

1. **Describe the season.** Production, on-ice results, special teams and penalties come from that season's games alone.
2. **Learn what matters.** One game in five is hidden. Players are described by the other four, and the weights are whatever best explains the hidden games. This is repeated until every game has been hidden once. Good play counts in full, and luck that did not carry into other games counts for less.
3. **Add up the season.** Value is the margin over a fringe player at the same position, times ice time.
4. **Line up positions.** The same [position mix](hockey-v35.md#the-mix) is used as a soft baseline.

These rules carry over from the talent rating:

- Tough opponents are allowed for.
- A club holding up without a player costs the player nothing. A clear decline earns a small bonus with the same limit.
- Goalie results are discounted for shot luck. In hidden games a point of the discounted result was worth .86 ± .12, where 1 is a perfect discount.

Goals over 82 games behind some of last season's ratings:

| 2025–26 | Five-on-five attack | Five-on-five defense | Special teams and penalties | Saves | Regular job over a fringe player | Total | Rating |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Connor McDavid, F | 11.8 | −1.6 | 10.5 | 0.0 | 7.1 | 27.9 | 102 |
| Moritz Seider, D | 2.9 | 4.2 | 1.9 | 0.0 | 6.2 | 15.3 | 90 |
| Cale Makar, D | 3.0 | 0.0 | 5.3 | 0.0 | 5.5 | 13.9 | 83 |
| Esa Lindell, D | 0.5 | 5.6 | 2.4 | 0.0 | 5.6 | 14.0 | 84 |
| Logan Thompson, G | 0.0 | 0.0 | 0.0 | 14.4 | 19.1 | 33.5 | 82 |

## What is different from the talent rating

**Ice time per game is left out of the formula.** It reflects what a coach already thought of the player. Leaving it out explained hidden games slightly better (.269 against .265 on full-game margin). Ice time still matters, because value adds up over minutes played.

**Penalty-killing role stays in.** It improved goals and full-game margin beyond chance over eight seasons. This is why steady defensive defensemen such as Esa Lindell rate well.

**Penalties are discounted more.** Only 60% to 70% of a player's penalty results carried into hidden games.

**No extra weights are needed.** Forwards and defensemen, and five-on-five and special teams, already counted about the same in hidden games.

**The bonus earns its place.** A point of bonus was worth 1.2 ± .7 in hidden games, the same as a point of the rest.

## How well it holds up

These are correlations with the results of hidden games, using the players who took part. Weights come from earlier seasons only. "Line and club" knows each player's line and how good the club is.

| 2021–22 to 2025–26, 6,371 games | Season rating | Line and club | Talent before the season |
| --- | ---: | ---: | ---: |
| Five-on-five chances | .358 | .340 | .312 |
| Five-on-five goals | .214 | .210 | .180 |
| Full-game margin | .282 | .273 | .259 |

The season rating leads line and club beyond chance on chances and margin. On goals they are level.

| 2026–27 so far, 632 games | Season rating | Line and club | Talent before the season |
| --- | ---: | ---: | ---: |
| Five-on-five chances | .341 | .317 | .302 |
| Five-on-five goals | .228 | .234 | .236 |
| Full-game margin | .294 | .292 | .320 |

None of the gaps in 2026–27 is beyond chance.

Award votes are an outside check only, and set nothing. These are matches between each award's top 10 in voting and the rating's top 10, for 2022 to 2026.

| Award | Season rating | Talent after the season | Points |
| --- | ---: | ---: | ---: |
| Hart, of 50 | 25 | 21 | 31 |
| Norris, of 50 | 31 | 27 | 39 |
| Selke, of 50 | 13 | 13 | – |
| Vezina, of 44 | 33 | 34 | – |

Voters follow points more closely than this rating does.

## Position mix

| Average, 2018–19 to 2025–26 (F / D / G) | The mix | Season ratings | 2026–27 so far |
| --- | ---: | ---: | ---: |
| Top 50 | 35 / 10 / 5 | 36 / 10 / 5 | 33 / 15 / 2 |
| Top 100 | 70 / 20 / 10 | 72 / 18 / 10 | 66 / 23 / 11 |
| Top 200 | 139 / 42 / 19 | 143 / 37 / 21 | 141 / 38 / 21 |
| Top 400 | 269 / 93 / 38 | 259 / 104 / 36 | 264 / 94 / 42 |
| Top 600 | 388 / 156 / 56 | 365 / 177 / 58 | 360 / 178 / 62 |

Each position's curve starts at zero, since someone who barely played added nothing at any position. The fit covers the first 640 places, which is the number of regular jobs. Distance from the mix fell from 17.5 to 0.68, where 1 is ordinary counting noise. Seasons left out of the fit averaged 0.78. Goalies needed the most adjusting, because on raw value they would fill most of the top places.

## Limits

- **Luck remains.** Rebuilding seasons from random halves puts the typical error at about 5 points for top forwards, 7 for top defensemen and 6 for top goalies. So far this season it is about 7 for top forwards and 9 for top defensemen.
- **Linemates share credit.** Players on strong lines are somewhat flattered. Jackson Blake's place this season leans on Carolina's results with Blake on the ice.
- **Regular season only.** Playoff games are not in the data.
- **Some games are missing.** Games without reliable shift reports are left out, mostly in 2019–20 and 2020–21. Totals are scaled to 82 games.

## Replay

All commands are local and offline, run from the repository root with the local NHL rating root.

1. Update the game data with [hockey_games.py](../../scripts/python/nhl_rating/hockey_games.py).
2. [hockey_season.py](../../scripts/python/nhl_rating/hockey_season.py) `evidence --years 2027`, then `history`. Both together take about a minute. Finished seasons need `evidence` only once.

`learn` repeats the fixed numbers and `test` repeats the checks above.

SHA-256 of hockey_season.py: `0403c09977d62ed0501a7694c4ab7df70cf6c5071ce541f7a4aec305591282af`.

Outputs are in hockey-evidence/season. history.csv has every player in every season, and this-season.csv has 2026–27 only.

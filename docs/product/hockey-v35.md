# Hockey talent, version 3.5

Version 3.5 is [version 3.4](hockey-v34.md) with positions lined up to a league-wide mix. The mix is a baseline and not a quota. The scale reads the same way: 100 is the usual best player and 50 an average regular. Ratings here run through December 30, 2026. [Version 3.6](hockey-v36.md) builds on this one. A [nightly job](../operations/hockey-nightly.md) keeps today's ratings current. The [season rating](hockey-season.md) covers single seasons.

## The mix

The top 100 hold steady. After that defensemen catch up and goalies thin out, a little with every place.

| Around overall rank | Forwards per defenseman | Skaters per goalie |
| ---: | ---: | ---: |
| 1 to 100 | 3.5 | 9.25 |
| 200 | 2.95 | 9.4 |
| 300 | 2.5 | 9.6 |
| 400 | 2.2 | 9.8 |
| 500 | 1.9 | 10.0 |
| 600 | 1.7 | 10.2 |
| 800 | 1.3 | 10.6 |
| 1,000 | 1 | 11 |

The ratios near the top, the turn at 100 and the end at 1 to 1 were requested. Where the taper ends (1,000) and how far goalies thin out (11) were chosen here. About 1,000 players appear in a season, and the mix adds up to a real league:

| Players in a season | Forwards | Defensemen | Goalies |
| --- | ---: | ---: | ---: |
| The mix, 1,000 players | 593 | 316 | 91 |
| Average, 2018–19 to 2025–26 | 607 | 321 | 99 |

Under the mix the 10th best defenseman is about 50th overall and the 10th best goalie about 103rd.

## How it works

Defensemen and goalies each get one curve that moves their value toward the mix. It has two straight pieces that meet at the average regular. Forwards stay where they are.

| Goals over 82 games, above a fringe player | Start | Multiplier below an average regular | Multiplier above |
| --- | ---: | ---: | ---: |
| Forwards | 0 | 1 | 1 |
| Defensemen | −.48 | .684 | 1.531 |
| Goalies | −1.16 | 1.691 | .969 |

- **Set once.** The curves come from the eight seasons ending 2019 to 2026 taken together. They do not change from day to day.
- **Never forced.** A season with unusually good defensemen still shows more of them.
- **Same order.** Nobody passes a player at the same position.
- **Every depth counts.** The fit runs from the top 10 to the top 900, with the top, middle and bottom weighted alike.

## How close it gets

| Average, 2019–26 (F / D / G) | The mix | Version 3.4 | Version 3.5 |
| --- | ---: | ---: | ---: |
| Top 10 | 7.0 / 2.0 / 1.0 | 9.4 / .2 / .4 | 7.9 / 1.1 / 1.0 |
| Top 50 | 35.1 / 10.0 / 4.9 | 40.2 / 7.1 / 2.6 | 34.2 / 11.2 / 4.5 |
| Top 100 | 70.2 / 20.1 / 9.8 | 74.4 / 20.8 / 4.9 | 69.8 / 21.4 / 8.9 |
| Top 200 | 139.0 / 41.5 / 19.4 | 137.5 / 51.9 / 10.6 | 136.2 / 43.1 / 20.6 |
| Top 400 | 268.8 / 93.0 / 38.2 | 250.6 / 121.4 / 28.0 | 274.6 / 85.9 / 39.5 |
| Top 600 | 387.7 / 155.9 / 56.4 | 364.1 / 183.2 / 52.6 | 382.0 / 161.0 / 57.0 |
| Top 900 | 545.8 / 271.8 / 82.4 | 545.9 / 264.2 / 89.9 | 554.9 / 264.1 / 81.0 |

Single seasons still differ. The top 50 has held 9 to 14 defensemen and 2 to 6 goalies. Today was not used to set the curves. Its top 50 is 32 / 14 / 4 and its top 100 is 66 / 23 / 11.

Distance from the mix fell from 1.78 to .36, where 1 is ordinary counting noise. Refitting without each season in turn gave similar curves, and the season left out averaged .40.

**Tried and dropped.** One straight line per position left nearly twice the distance (.63, against .37 for a bent one, in an earlier build of version 3.4). It could not add defensemen at the top without leaving too few further down.

## What changed for players

| Player | Version 3.4 | Version 3.5 | Overall rank before | Overall rank now |
| --- | ---: | ---: | ---: | ---: |
| Connor McDavid, F | 115 | 114 | 1 | 1 |
| Quinn Hughes, D | 87 | 102 | 7 | 2 |
| Cale Makar, D | 85 | 97 | 14 | 3 |
| Leon Draisaitl, F | 95 | 95 | 2 | 4 |
| Nathan MacKinnon, F | 95 | 95 | 3 | 5 |
| Ilya Sorokin, G | 85 | 90 | 12 | 7 |
| Auston Matthews, F | 89 | 89 | 6 | 9 |
| Miro Heiskanen, D | 76 | 85 | 30 | 14 |
| Adam Fox, D | 76 | 85 | 31 | 15 |
| Jake Sanderson, D | 75 | 83 | 34 | 17 |
| Logan Thompson, G | 77 | 82 | 29 | 20 |
| Connor Hellebuyck, G | 75 | 81 | 37 | 25 |
| Moritz Seider, D | 74 | 81 | 41 | 26 |
| Lane Hutson, D | 73 | 80 | 43 | 29 |
| John Carlson, D | 59 | 59 | 141 | 152 |
| Darnell Nurse, D | 51 | 46 | 291 | 364 |

Defensemen above about 60 gained, and most of those below lost a few points. Goalies above about 40 gained.

## Does it hurt?

Game forecasts use per-hour ratings, which this version leaves alone. As a check, the same curves were applied there too. Correlation with full-game goal margin went from .2815 to .2797, a change of −.0018 [−.0044, .0008], over 6,371 games from 2022 to 2026. Games neither support nor reject the mix, so it is a choice and not a finding.

Votes within one position cannot change. Hart matches are 21 of 50 over 2022 to 2026.

## Limits

- Errors stretch along with the ratings. Typical error works out to about 5 points for the top defensemen, 7 for the top goalies and 4 for the top forwards.
- 40 no longer marks a fringe player. That is now about 36 for forwards and defensemen and 34 for goalies.

## Replay

All commands are local and offline, run from the repository root with the local NHL rating root.

1. Update version 3.4's `evidence` and `blocks` as in [version 3.4](hockey-v34.md#replay).
2. [hockey_v35.py](../../scripts/python/nhl_rating/hockey_v35.py) `current` for today's ratings and `history` for each season's ratings and mix. `fit` repeats the curves and the scale. `margins` repeats the forecast check.

The ratios are two lines near the top of that file. After changing them, run `fit` and copy its curves and scale into the file.

SHA-256 of hockey_v35.py: `04b3729f040b1f501ac966a48b0ea2f74b25053a2438f603a33f91cdac9a778e`.

Outputs are in hockey-evidence/v35, with every player in talent-today.csv.

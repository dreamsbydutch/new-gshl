# Hockey talent, version 3.6

Version 3.6 gives every skater five ratings: **offense, defense, power play, penalty kill and overall**. It uses [version 3.5](hockey-v35.md)'s evidence with new rules for putting a player together. On every scale 50 is an average regular and 100 the usual best. Ratings here come from the nightly job and run through December 31, 2026.

The rules came from a review of Team Canada on January 1, 2027.

## The five ratings

| Rating | What it covers | Compared with |
| --- | --- | --- |
| Offense | Five-on-five scoring and chances, plus penalties drawn beyond those taken | Regulars at the same position |
| Defense | Five-on-five chances prevented, less penalties taken beyond those drawn | Regulars at the same position |
| Power play | Quality on the power play | Same position, among those who play it |
| Penalty kill | Quality on the penalty kill | Same position, among those who play it |
| Overall | Everything, with ice time | Everyone |

The first four are per minute played, so ice time shows only in overall. Goalies have only overall.

## How overall is built

**Five-on-five play leans toward the stronger side.** A weakness counts only half as far as the stronger side makes up for it. A defensive defenseman is not held back by his offense, and a scorer pays less for weak defense. Two-way players still come out ahead of specialists with the same strength.

**Special teams are earned.** A phase is rated only for players who get at least 20% of their club's time in it, in recent games they played.

| Plays | Five-on-five | Power play | Penalty kill | Left empty |
| --- | ---: | ---: | ---: | ---: |
| Neither | 95% | | | 5% |
| Power play only | 92.5% | 5% | | 2.5% |
| Penalty kill only | 92.5% | | 5% | 2.5% |
| Both | 90% | 5% | 5% | |

Two safeguards go with it. Credit grows from nothing at 20% to full at 30%, so nobody jumps by crossing a line. And a phase never lowers a player: a star with a weak penalty-kill rating simply gets no credit for it.

**Penalty-kill use no longer counts as five-on-five defense.** It was costing offensive defensemen about 4 points for a job they are not given.

**The bonus has no ceiling.** When a club clearly declines without a player, he is credited for it. Version 3.4 stopped at a limit. Now it keeps growing, but each step is worth less. With no slowdown at all, Adam Fox reached 100 with 27 points of bonus, which is too much for something injuries and luck can swell.

**A defenseman's bonus counts half for attack and in full for defense.** It also never lowers either side of a player. See [the change](#the-change-to-the-bonus).

**Goalies need games.** A full rating takes 75 recent hours, where an hour counts half after two years. Short of that, the rating is pulled toward a typical backup in proportion, whatever the results so far. A bigger share of the club's starts also still raises a goalie.

Age is not used. Skaters past 30 did do somewhat worse than their ratings afterward, and allowing for it improved game forecasts a little. It was tried and left out as the owner's choice.

## Does it cost anything?

| Change, tested alone on 6,371 games from 2022 to 2026 | Change in correlation with goal margin |
| --- | ---: |
| No penalty-kill use in defense | −.0001 [−.0019, .0017] |
| And the bonus paid in full | +.0008 [−.0011, .0028] |
| And half of a weakness covered | +.0004 [−.0018, .0026] |

The last two rows each add one rule to the first. Forecasting games from overall alone gives .2872, against .2891 for version 3.5. The difference of −.0019 [−.0056, .0019] could be chance. None of these rules makes forecasts clearly better or worse, so they are choices and not findings.

For goalies, 75 hours leaves the forecast error where it was. Longer requirements made it slightly worse.

The position curves and the scale were fitted again with version 3.5's method. Distance from the position mix is .44, where 1 is ordinary counting noise.

## The change to the bonus

This was decided on January 1, 2027, after version 3.6 was first published. The bonus was inflating some defensemen. The same bonus is worth about twice as many points to a top defenseman as to a top forward, mostly because of the position curve (45% of the difference), ice time (32%) and the stretch (18%).

Later shifts show which part was earned. A player's own rating scores about 1.1 to 1.4 on this measure. These are seasons 2019–20 to 2025–26, counting goals three times as much as chances, with 90% ranges.

| Part of the bonus | Defensemen | Forwards |
| --- | ---: | ---: |
| Attacking | .6 [−.7, 1.7] | 1.9 [1.1, 2.6] |
| Defensive | 4.4 [3.3, 5.6] | 2.0 [1.1, 2.7] |

For defensemen the defensive part did better in every one of those seasons, and in 2026–27 too. The attacking part is weak but not shown to be worthless, so it counts half. Dropping it forecast games equally well. That was the other choice, and the owner preferred half.

| Rule, curves refitted each time | Change in correlation with goal margin |
| --- | ---: |
| **Half the attacking part** | +.0001 [−.0003, .0006] |
| None of it | +.0002 [−.0004, .0008] |
| A defenseman's bonus priced like a forward's | −.0002 [−.0006, .0003] |
| Every bonus halved | −.0010 [−.0017, −.0003] |

About a dozen rules were tried, so only future games are a clean test.

The bonus also used to move credit from one side of a player to the other. That lowered a side for 56 of 151 players, and gave Dougie Hamilton 5 points for almost no gain. Now it goes only to the sides that gained.

Stars with a clear club decline and no bonus, such as Nathan MacKinnon, are not being missed. Players like them did no better later than their own ratings said.

| Overall, games through December 30 | Before | After |
| --- | ---: | ---: |
| Quinn Hughes, D | 107 | 104 |
| Cale Makar, D | 94 | 95 |
| Lane Hutson, D | 89 | 88 |
| Adam Fox, D | 88 | 86 |
| Moritz Seider, D | 82 | 82 |
| Matthew Schaefer, D | 82 | 79 |
| Zach Werenski, D | 81 | 78 |
| Dougie Hamilton, D | 58 | 53 |

The [season rating](hockey-season.md) still uses version 3.4's bonus.

## What changed for players

These are the ratings as first published, before the change to the bonus.


| Player | Overall before | Overall now | Offense | Defense | Power play | Penalty kill |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Connor McDavid, F | 114 | 111 | 98 | 60 | 103 | 56 |
| Quinn Hughes, D | 102 | 107 | 108 | 82 | 99 | — |
| Cale Makar, D | 98 | 94 | 108 | 73 | 106 | 68 |
| Nathan MacKinnon, F | 94 | 92 | 89 | 54 | 93 | — |
| Lane Hutson, D | 80 | 89 | 96 | 78 | 76 | — |
| Adam Fox, D | 84 | 87 | 93 | 84 | 94 | 70 |
| Macklin Celebrini, F | 79 | 78 | 71 | 58 | 68 | — |
| Zach Benson, F | 73 | 74 | 68 | 66 | 50 | 46 |
| Sidney Crosby, F | 72 | 72 | 72 | 37 | 79 | — |
| Mark Scheifele, F | 70 | 71 | 70 | 28 | 68 | — |
| Ryan O'Reilly, F | 72 | 69 | 60 | 65 | 62 | 56 |
| Jared Spurgeon, D | 62 | 64 | 55 | 89 | — | 89 |
| Josh Morrissey, D | 57 | 60 | 69 | 56 | 68 | — |
| Colton Parayko, D | 54 | 55 | 41 | 76 | — | 70 |
| Michael DiPietro, G | 60 | 45 | | | | |

## Limits

- The penalty-kill rating rests mostly on chances prevented at five-on-five, plus ice time. Penalty-kill results themselves are too noisy to use.
- Typical errors for overall are about 4 points for top forwards, 5 for top defensemen and 7 for top goalies, measured on earlier versions. The four parts have not been measured and are rougher.

## Replay

Update version 3.4's `evidence` and `blocks` as in [version 3.4](hockey-v34.md#replay). Then run [hockey_v36.py](../../scripts/python/nhl_rating/hockey_v36.py) from the repository root with the local NHL rating root:

- `fit` works out every fixed level, curve and scale. Copy its result into `FIT` after changing a rule.
- `margins` repeats the forecast check.

Today's ratings come only from the [nightly job](../operations/hockey-nightly.md). To see a changed formula before publishing it, install the job into a separate folder and run it with its own output folder.

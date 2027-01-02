# Hockey talent, version 3.6

> History. [How Hockey Talent works](hockey-engine.md) describes the current engine, which keeps these rules and replaces `hockey_v36.py`. The old file is in Git at `fc46765f`.

Version 3.6 gives every skater five ratings: **offense, defense, power play, penalty kill and overall**. It uses [version 3.5](hockey-v35.md)'s evidence with new rules for putting a player together. Internally every rating is fitted on the 50/100 scale (50 for an average regular, 100 for the usual best), then mapped at final output through a smooth, strictly increasing display curve (`display()` in [hockey_v36.py](https://github.com/dreamsbydutch/new-gshl/blob/fc46765f/scripts/python/nhl_rating/hockey_v36.py)) that never changes any rank: **~73 is an average NHL regular, 92 is an internal 80 star, ~114 is the usual best, and the top stays uncapped with room toward 150**.

The rules came from the Team Canada and Best-on-Best reviews on January 1, 2027.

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

| Plays | Five-on-five | Power play | Penalty kill | Total |
| --- | ---: | ---: | ---: | ---: |
| Neither | 92.5% | | | 92.5% |
| Power play only | 87.5% | 12.5% | | 100% |
| Penalty kill only | 87.5% | | 10% | 97.5% |
| Both | 82.5% | 15% | 10% | 107.5% |

These weights apply to the combined five-on-five score and the two special-teams ratings before position and scale adjustments. The totals stand as shown. A skater with 100 in all three earns 107.5 at full usage.

Each phase earns zero credit at 20% of the club's time and full credit at 30%. The extra 2.5 percentage points for power play ramp up with both phases. For example, a full-time power-play skater who plays 25% of the penalty kill gets halfway between the power-play-only and two-phase scores.

Adding a phase can never lower overall. Each single-phase score is at least as high as the score without special teams, and the two-phase score is at least as high as the better single-phase score.

**Penalty-kill use no longer counts as five-on-five defense.** It was costing offensive defensemen about 4 points for a job they are not given.

**The bonus has no ceiling.** When a club clearly declines without a player, he is credited for it. Version 3.4 stopped at a limit. Now it keeps growing, but each step is worth less. With no slowdown at all, Adam Fox reached 100 with 27 points of bonus, which is too much for something injuries and luck can swell.

**A defenseman's bonus counts half for attack and in full for defense.** It also never lowers either side of a player. See [the change](#the-change-to-the-bonus).

**Established skaters keep more of their role after a long absence.** The original estimate gives each game half its weight after 90 days and adds one game at the lower quartile for the position. Missed games contribute no rows, but as the real games fade, that one extra game can outweigh a full season. The revised estimate blends in a 180-day half-life with the same extra game.

- Count recent games with the 90-day half-life. At 10 or more, use the original estimate. Below 10, the share available to the longer estimate grows linearly from zero at 10 to 100% at zero.
- Count experience with a 730-day half-life. At 20 or fewer weighted games, use the original estimate. From 20 to 80, the fraction of the available share earned grows linearly from zero to 100%.
- Multiply the two shares. For example, five recent games and 50 games of experience give the longer estimate 25% of the weight. Every game still fades daily, so a very old role can still lose weight. The four per-minute ratings and goalie workloads are unchanged.

**Goalies need games.** A full rating takes 75 recent hours, where an hour counts half after two years. Short of that, the rating is pulled toward a typical backup in proportion, whatever the results so far. A bigger share of the club's starts also still raises a goalie.

**Final display scale.** After `overall()` and `rated()` finish on the internal 50/100 scale, `display()` applies a smooth two-slope softplus curve (`DISPLAY` in `hockey_v36.py`: slope 0.45 below stars rising smoothly to 1.45 above stars around knee 83 with width 10, pinned at `80 -> 92.0`) to overall and all four skater sides. Special-teams mixing, position curves, and forecast checks stay on the internal 50/100 scale so refitting `FIT` never alters the display rules.

Age is not used. Skaters past 30 did do somewhat worse than their ratings afterward, and allowing for it improved game forecasts a little. It was tried and left out as the owner's choice.

## Does it cost anything?

| Change, tested alone on 6,371 games from 2022 to 2026 | Change in correlation with goal margin |
| --- | ---: |
| No penalty-kill use in defense | −.0001 [−.0019, .0017] |
| And the bonus paid in full | +.0008 [−.0011, .0028] |
| And half of a weakness covered | +.0004 [−.0018, .0026] |

The last two rows each add one rule to the first. The original version 3.6 gave each special-teams phase 5%. Its correlation with goal margin was .2871, against .2891 for version 3.5.

With the revised special-teams weights and refitted position curves, correlation was .2860 on the same 6,371 games. With the updated ice-time estimate in both runs, the change was −.00103, with a 95% interval of −.00231 to +.00017 from resampling games. That small difference could be chance. The [change to the bonus](#the-change-to-the-bonus) then brought it to .2863, a gain of .0003 [.0000, .0006].

For goalies, 75 hours leaves the forecast error where it was. Longer requirements made it slightly worse.

The ice-time revision was tested separately with the original scale held fixed. From 2021–22 through 2025–26, 67 skaters with at least 80 prior recorded games returned 73 times after gaps of at least 365 days between regular-season appearances. Mean absolute error on the first game fell from 2.79 to 2.44 minutes. For the 48 returns with five appearances in 45 days, error on the five-game average fell from 2.67 to 2.06 minutes.

The gains were largest among forwards and skaters returning to the same club. In the six qualifying returns in 2026–27 through December 30, five-game error rose from 1.28 to 1.99 minutes. The 6,371-game margin correlation remained .2871.

The position curves and the scale were fitted again with version 3.5's method. After all the revisions, distance from the position mix is .44, where 1 is ordinary counting noise.

## The change to the bonus

This was decided on January 1, 2027, after version 3.6 was first published. The bonus was inflating some defensemen. The same bonus is worth about twice as many points to a top defenseman as to a top forward, mostly because of the position curve (45% of the difference), ice time (32%) and the stretch (18%).

Later shifts show which part was earned. A player's own rating scores about 1.1 to 1.4 on this measure. These are seasons 2019–20 to 2025–26, counting goals three times as much as chances, with 90% ranges.

| Part of the bonus | Defensemen | Forwards |
| --- | ---: | ---: |
| Attacking | .6 [−.7, 1.7] | 1.9 [1.1, 2.6] |
| Defensive | 4.4 [3.3, 5.6] | 2.0 [1.1, 2.7] |

For defensemen the defensive part did better in every one of those seasons, and in 2026–27 too. The attacking part is weak but not shown to be worthless, so it counts half. Dropping it forecast games equally well. That was the other choice, and the owner preferred half.

The rules were compared before the ice-time and special-teams revisions.

| Rule, curves refitted each time | Change in correlation with goal margin |
| --- | ---: |
| **Half the attacking part** | +.0001 [−.0003, .0006] |
| None of it | +.0002 [−.0004, .0008] |
| A defenseman's bonus priced like a forward's | −.0002 [−.0006, .0003] |
| Every bonus halved | −.0010 [−.0017, −.0003] |

About a dozen rules were tried, so only future games are a clean test.

The bonus also used to move credit from one side of a player to the other. That lowered a side for 56 of 151 players, and gave Dougie Hamilton 5 points for almost no gain. Now it goes only to the sides that gained.

Stars with a clear club decline and no bonus, such as Nathan MacKinnon, are not being missed. Players like them did no better later than their own ratings said.

These are display ratings through December 30, with the ice-time and special-teams revisions on both sides. Nobody moved more than about 2 points overall. Separate offense and defense ratings moved more, such as Hamilton's offense from 102 to 85.

| Player | Before | After | Rank before | Rank after |
| --- | ---: | ---: | ---: | ---: |
| Quinn Hughes, D | 117 | 116 | 2 | 2 |
| Cale Makar, D | 111 | 113 | 3 | 3 |
| Adam Fox, D | 99 | 98 | 12 | 13 |
| Lane Hutson, D | 97 | 96 | 15 | 16 |
| Moritz Seider, D | 94 | 95 | 19 | 19 |
| Zach Werenski, D | 93 | 91 | 23 | 30 |
| Matthew Schaefer, D | 91 | 90 | 30 | 34 |
| Dougie Hamilton, D | 79 | 77 | 125 | 172 |

## What changed with the new special-teams weights

This isolated test of the special-teams rule used games through December 30, 2026, the original ice-time estimate and the internal 50/100 scale. The four individual ratings stayed the same. The refit also moved goalies on the overall scale. The top 100 went from 66 forwards, 23 defensemen and 11 goalies to 68, 21 and 11. The number qualifying for both phases rose from 37 to 42.

| Player | Original 3.6 | Revised 3.6 | Rank before | Rank after |
| --- | ---: | ---: | ---: | ---: |
| Cale Makar | 93.75 | 97.10 | 3 | 3 |
| Nathan MacKinnon | 92.12 | 92.01 | 4 | 4 |
| Leon Draisaitl | 90.96 | 91.31 | 6 | 6 |
| Ilya Sorokin | 86.00 | 87.12 | 13 | 11 |
| Miro Heiskanen | 85.01 | 88.56 | 14 | 8 |
| Jack Eichel | 78.83 | 81.73 | 29 | 21 |
| Sam Malinski | 65.48 | 60.57 | 92 | 146 |
| Jared Spurgeon | 64.90 | 63.74 | 94 | 108 |

## Earlier comparison of version 3.5 and the original version 3.6

These nightly results through December 31, 2026 use the internal 50/100 scale before the ice-time and special-teams revisions.

| Player | Version 3.5 | Original 3.6 | Offense | Defense | Power play | Penalty kill |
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

Update version 3.4's `evidence` and `blocks` as in [version 3.4](hockey-v34.md#replay). Then run [hockey_v36.py](https://github.com/dreamsbydutch/new-gshl/blob/fc46765f/scripts/python/nhl_rating/hockey_v36.py) from the repository root with the local NHL rating root:

- `fit` works out every fixed level, curve and scale for a recalibration. The special-teams recalibration includes the revised ice-time estimate.
- `margins` repeats the forecast check.

Today's ratings come only from the [nightly job](../operations/hockey-nightly.md). To see a changed formula before publishing it, install the job into a separate folder and run it with its own output folder.

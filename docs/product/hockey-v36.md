# Hockey talent, version 3.6

Version 3.6 gives every skater five ratings: **offense, defense, power play, penalty kill and overall**. It uses [version 3.5](hockey-v35.md)'s evidence with new rules for putting a player together. Internally every rating is fitted on the 50/100 scale (50 for an average regular, 100 for the usual best), then mapped at final output through a smooth, strictly increasing display curve (`display()` in [hockey_v36.py](../../scripts/python/nhl_rating/hockey_v36.py)) that never changes any rank: **~73 is an average NHL regular, 92 is an internal 80 star, ~114 is the usual best, and the top stays uncapped with room toward 150**. Ratings here come from the nightly job and run through December 31, 2026.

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

The last two rows each add one rule to the first. Forecasting games from overall alone gives .2871, against .2891 for version 3.5. The difference of −.0021 [−.0058, .0019] could be chance. None of these rules makes forecasts clearly better or worse, so they are choices and not findings.

For goalies, 75 hours leaves the forecast error where it was. Longer requirements made it slightly worse.

The ice-time revision was tested separately with the original scale held fixed. From 2021–22 through 2025–26, 67 skaters with at least 80 prior recorded games returned 73 times after gaps of at least 365 days between regular-season appearances. Mean absolute error on the first game fell from 2.79 to 2.44 minutes. For the 48 returns with five appearances in 45 days, error on the five-game average fell from 2.67 to 2.06 minutes.

The gains were largest among forwards and skaters returning to the same club. In the six qualifying returns in 2026–27 through December 30, five-game error rose from 1.28 to 1.99 minutes. The 6,371-game margin correlation remained .2871.

The position curves and the scale were fitted again with version 3.5's method. Distance from the position mix is .47, where 1 is ordinary counting noise.

## What changed for players

The table below shows the v3.5 → v3.6 rule comparison on the internal 50/100 scale before the final `display()` transform (`80 → 92`, `50 → 73`, `111 → 128`). These nightly results predate the ice-time revision.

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

- `fit` works out every fixed level, curve and scale for a recalibration. The ice-time revision keeps the original `FIT` values.
- `margins` repeats the forecast check.

Today's ratings come only from the [nightly job](../operations/hockey-nightly.md). To see a changed formula before publishing it, install the job into a separate folder and run it with its own output folder.

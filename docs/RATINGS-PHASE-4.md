# Phase 4 · Player scoring experiments

December 30, 2026 · [Rating definitions](RANKING.md) · [Earlier specialist study](RATINGS-VALIDATION.md)

**Historical backfill completed December 30, 2026.** Player season scoring now halves the extra shots
and blocks discount. The comparison tables below use the previous rule as
the baseline. Daily goalie scoring now uses the halfway adjustment below 50.

## Historical publication

The backfill updated 6,467 NHL skater grades for season-ending years
2009–26. For GSHL seasons ending 2015–26 it updated 4,783 splits and
3,233 totals, then 4,783 career splits and 1,203 career totals. Of the
20,469 skater rows, 337 changed contribution without changing the rounded
display grade. The career calculation included the existing 2026–27
parents without changing those season lines. Both skater peer groups
were refreshed for each of the 18 NHL seasons.

The SQLite archive received 1,115 lower goalie grades, including 824
retro grades. Each previous grade was reproduced using its original
market and reference before changing the minutes adjustment. The archived
native lines and signed values were preserved. No goalie weeks, keeper
prices or team grades were recalculated.

## Daily goalies · fresh season test

**Implemented halfway downside.** Full downside improves the overall ordering
but compresses poor short outings near zero. The halfway adjustment improved
short-outing rank agreement in all five seasons. The new scorer matched all
444 reconciled replay grades, including the 14 week 13 sensitivity cases.
In the tables below, “Current” refers to the v2 baseline used in the study.

For a goalie below 50, the current grade scales the distance from 50 by
`min(1, TOI / 55)`. Full downside uses a multiplier of one. The halfway
variant averages the two multipliers. All three use the same unrounded
percentile and goalie leverage, then round the final grade once. Positive
grades and appearances of 55 minutes or more are unchanged.

The local 2026–27 snapshot contained 473 counted appearances. The primary
test uses 430 reconciled appearances from completed regular-season weeks
1–12. It excludes week 13 because team and player totals disagree. Adding
its 14 matched appearances leaves the conclusions unchanged. The snapshot
stored older v1 grades, so the baseline was recomputed from native lines
with the current v2 scorer and its frozen reference.

| Spearman correlation, 2026–27 | Current | Halfway | Full downside |
| --- | ---: | ---: | ---: |
| All 430 against qualified teams | 0.886 | 0.898 | 0.904 |
| Same group, GAA and save percentage only | 0.899 | 0.909 | 0.912 |
| 412 with a qualified, reconciled scheduled opponent | 0.623 | 0.629 | 0.629 |
| 22 under 40 minutes | 0.578 | 0.640 | 0.486 |
| 18 confirmed starts under 40 minutes | 0.412 | 0.412 | 0.139 |

Across 1,500 paired week resamples, the 95% interval for the full change
was +0.006 to +0.034 overall and −0.358 to +0.261 under 40 minutes. Only
four short outings were relief appearances. There is too little evidence
to tune a separate relief formula. A starter leaving early does not
establish why the goalie left.

Full downside changed 25 grades. It identified 29 of the 43 worst category
outcomes in its bottom tenth, up from 25. All 13 drops of at least 20
points were confirmed starts with negative category impact. But 14 of the
20 affected short outings scored below 2/100, compared with zero under
either alternative. The gain comes from moving poor outings lower among
all games. The short outings themselves were harder to distinguish.

### Rolling reference check

For seasons ending 2023–26, each goalie percentile pool used only the
preceding three seasons of played goalie lines. The 2027 replay used the
frozen 2024–26 pool. The baseline matched the active day scorer on all
444 reconciled current-season lines, including the 14 sensitivity cases.
The older seasons overlap earlier research and are a robustness check.

Across 3,193 eligible appearances, current, halfway and full downside
scored 0.890, 0.901 and 0.908 respectively. Full downside improved overall
agreement every season. Under 40 minutes, halfway improved agreement in
all five samples. Full downside improved the first three and declined in
the two most recent. Its pooled gain for 137 short outings was 0.105
with a paired 95% interval of −0.010 to +0.238.

Matched each short appearance to an [official NHL box score](https://api-web.nhle.com/v1/gamecenter/2026020051/boxscore)
by date, team, saves, shots against, goals against and time within 0.02
minutes. The NHL starter flag identified 109 starts and 28 relief appearances.
Full downside improved pooled agreement from 0.360 to 0.428 for starters
and 0.747 to 0.789 for relief. Both role-specific intervals include zero.
These results measure realized fantasy impact, not future goaltending skill.

## Earlier replay

The implementation reproduced the candidate grades for all 2,119 NHL skater
lines. New GSHL split and total contributions use market-v3. Careers retain
the signed published units of older seasons and carry v3 when any input
uses it. Day, week, team and keeper calculations retain their prior rules.
The historical publication above applies the adjustment to completed seasons.

The extended goalie check covered 3,625 reconciled days across 110 regular
season weeks ending in 2022–26. Full downside improved overall rank agreement
in every season. The two seasons outside the daily reference pool improved
from 0.892 to 0.906 across 1,690 days. This historical replay uses the same
frozen reference throughout and cannot establish prospective accuracy.

Among 154 appearances under 40 minutes, agreement rose from 0.540 to 0.728.
The paired 95% interval for the gain was 0.069–0.314 across 1,000 week
bootstrap samples. A halfway change reached 0.623. Capping the drop at 20
points reached 0.610. Full downside cost 90 appearances at least 20 points.
Of those, 87 hurt the team's category result, two helped and one was neutral.

In the 2025–26 sample of 29 short outings
agreement fell from 0.727 to 0.687. The fresh test above follows up on that
result with unrounded inputs and confirmed starter status.

## Season skaters and NHL grades

In [adjustForSpotStarts](../scripts/src/runtime/nhl-fantasy-impact.ts), move
shots and blocks halfway back toward their supply-weighted values. Leave hits,
the supply weights and daily and weekly scoring alone.

| Adjustment | Pregame Brier ↓ | NHL grades moving ≥5 points |
| --- | ---: | ---: |
| Current | 0.218834 | 0 |
| Halve extra shots and blocks discounts | 0.218508 | 21 |
| Remove all extra discounts | 0.217874 | 208 |
| Also remove supply weights | 0.217241 | 343 |

The smaller change improved all five season samples. Its paired 95% interval
for the Brier change was −0.000522 to −0.000130, resampling 3,000 times by
season-week. Removing both adjustments predicted best. It also moved some
grades by more than 36 points. Matchup prediction alone cannot establish the
value of a waiver pickup or justify repricing keepers.

The NHL comparison used 2,119 skater seasons with at least 21 games in
2023–24 through 2025–26. All baseline grades matched the period scorer.
The smaller change moved forwards by 0.21 points on average and defensemen
by 0.56 in absolute terms. All 21 large changes were defensemen, with a
maximum of 13.37. Review those cases before adopting the change.

The 705 pregame tests follow the earlier study's prior-season rates, common
70-game workload and rolling calibration starting in 2022. Each prediction
uses the preceding week's starters once each. The official outcome includes
home tiebreaks. Both weeks must reconcile all seven skater totals. Local
snapshots disagreed for two team lines in 2023–24 week 8 and all 14 in
2026–27 week 13. Only 14 eligible games extend beyond the earlier study's
week 10 cutoff. Most evidence overlaps the original candidate selection.

## Goalies

| Scope | Finding | Decision |
| --- | --- | --- |
| 1,186 days | Rank correlation rose from 0.888 to 0.903 with full downside. Using the larger of minutes/55 and shots faced/25, capped at one, reached 0.890. | Test full downside on new data. Only 49 outings lasted under 40 minutes and results there reversed direction between seasons. |
| 1,161 weeks | Raising win weight from 25% to 50% improved agreement with all three categories from 0.909 to 0.926. Agreement with GAA and save percentage alone fell from 0.921 to 0.912. | Retain 25% while distinguishing goalie performance from team wins. Scaling minutes per start made virtually no difference. |
| 137 season lines | Summed weekly impact reached 0.906 versus 0.896 for pooled totals. The advantage reversed in 2026–27 and the target itself sums weeks. | Keep pooled native totals. |

For each qualified team, replace the player's counted appearances with
market-average replacement production at the same workload. Keep teammates
fixed. Interpolate between adjacent integer replacement win counts. Average
the change in signed category results against every other qualified team
that week. Compare with Spearman rank correlation, using day grades or
unrounded period impact. This measures realized category value. Including
wins in the target naturally favors a higher win weight.

The weekly replay covers regular seasons ending 2025–27, including partial
2026–27. Six qualified team lines failed goalie reconciliation and were
excluded as subjects. Season lines require full start coverage. Days require
matching player-week totals and use the frozen 2027 reference on 2024–25
and 2025–26 archive data. Both seasons helped calibrate that reference.
The daily result is retrospective. Full downside was approximated by
undoing minutes shrinkage below 50 on rounded grades.

## Splits, totals and playoffs

Across the three completed seasons ending 2024–26, 760 regular-season
split/total pairs matched on player, position, starts and impact. The
different reference curves produced a mean absolute gap of 4.74 points.
322 gaps reached five points and 101 splits reached 75 while their totals
fell below it. Among 713 playoff pairs the average gap was 0.21 and the
largest was 1.03.

Keep the separate curves for comparisons among team stints. Label that
scope clearly. For direct season comparisons use the total curve on both
impacts. This eliminates the matched gaps but moves 836 short partial
stints of ten starts or fewer by 2.62 points on average. Neither scale
gave any of those short stints a 75. Avoid switching curves at a starts
threshold, which could reverse player order.

## Validation before release

Use the next unseen weeks for paired tests. Inspect defense outliers,
short relief appearances and early pulls separately. Recheck keeper and
salary effects independently before changing shared market logic. Run
candidate scoring offline on the same inputs with the existing runtime
utilities. No extra Convex queries, writes or stored trial fields are needed.

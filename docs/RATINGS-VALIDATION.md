# Testing the specialist discount and lineup flexibility

December 15, 2026 · [Model and publication baseline](RATINGS-HANDOFF.md)

**Decision.** Keep published prices. Compare one candidate in parallel
through the remaining regular season. Retain every supply weight and the
current hits penalty. Halve only the additional penalty on excess shots
and blocks. Avoid a separate scoring bonus. Keep the positional model.
The small gains below concern matchup prediction. They do not establish
that a different keeper salary produces fairer contracts.

## Matchup tests

Used 661 completed regular-season matchups ending in 2023–2026 and 70
completed games from the first ten weeks of 2026–27. All seven summed
skater categories reconciled with team totals. Official scores determine
the winner, including the home tiebreak. Goalie results enter the outcome.
Only skater inputs vary between alternatives.

For each test year, estimate replacement and matchup margins with
`fit` using the preceding NHL season and only earlier GSHL games.
The first reference season ends in 2021. Use 2022 as the first calibration
year. Give skaters with at least 30 prior NHL games a common 70-game
workload at their prior rates. Score with the market formula and substitute
each candidate at `adjustForSpotStarts`. Missing or changed position groups
contribute zero above replacement. Prior rates covered 95.8% of counted
skater starts. This tests the scoring rule independently of keeper age,
eligibility and contract assumptions.

Fit a linear probability model each year on earlier seasons with an
intercept, home minus away volume and difference in summed skater impact.
Clip probabilities to 0–1. The workload test weights impact by actual starts
and uses the same starts in every variant. This is retrospective. The
pregame test uses only the previous regular-season week's starters, once
each, and excludes openers. It has 694 games. Brier score is mean squared
error for the home win probability. Lower is better within each column.

| Variation | Actual workload | Pregame | Changed base prices | Absolute change ≥ $250k |
| --- | ---: | ---: | ---: | ---: |
| Published rule | 0.187745 | 0.218132 | 0 | 0 |
| Waive extra penalty for scorers | 0.187757 | 0.218066 | 275 | 5 |
| Restore peripheral credit in proportion to scoring | 0.187682 | 0.217969 | — | — |
| Halve extra penalty on shots and blocks | 0.187599 | 0.217833 | 188 | 2 |
| Halve all three extra penalties | 0.187471 | 0.217668 | 252 | 13 |
| Remove extra penalty on blocks | 0.187520 | 0.217654 | 203 | 7 |
| Remove all three extra penalties | 0.187196 | 0.217271 | 318 | 68 |
| Remove supply weighting and extra penalties | 0.187241 | 0.216686 | — | — |

Scorers in the waiver test beat replacement in points and at least two
other scoring categories. Proportional relief restores positive peripheral
edges toward their unweighted values by the ratio of positive points edge
to the largest positive peripheral edge, in margin units, capped at one.
Dashes indicate scenarios without a price replay in this study.

Halving the shots and blocks penalties improved pregame Brier in all five
periods and actual-workload Brier in four. Paired 95% intervals for change
were −0.000491 to −0.000117 pregame and −0.000265 to −0.000022 with
known starts (5,000 whole-week resamples). The differences are small.
The same teams recur. Intervals omit model refitting and multiple testing.
Several alternatives were explored after seeing results, so a new prospective
sample matters. The 70 current-season games are included in the table.

## What happens to individual players?

Replayed the December board with historical NHL grades recomputed from
2015, refitting the keeper model and ranking all 1,226 eligible players.
The baseline reproduced every base price. The candidate's maximum absolute
change was $250k. Removing all three extra penalties reached $800k.

| Player | Published rank and price | Half shots and blocks | No extra penalty |
| --- | ---: | ---: | ---: |
| Cutter Gauthier | 19 · $9.30M | 18 · $9.30M | 16 · $9.40M |
| Matt Boldy | 23 · $9.15M | 23 · $9.15M | 22 · $9.20M |
| Brady Tkachuk | 33 · $8.80M | 32 · $8.85M | 28 · $9.00M |
| Kiefer Sherwood | 252 · $3.90M | 251 · $3.90M | 233 · $4.25M |

In 1,609 forward and 798 defense seasons with 60+ games ending 2022–2026,
rank each rate within year and position. Top-quarter points plus at least
two top-quarter peripherals gained 0.14 forward and 0.31 defense grade
points on average under the candidate. Bottom-half points plus at least
one top-quarter peripheral gained 0.33 and 0.60. Removing all extra
penalties raised that second group by 2.67 and 2.97. Removing only the
blocks penalty raised Alec Martinez's 2022–23 grade by 8.57. The candidate
still helps specialists more on average. It cannot be described as a
targeted fix for well-rounded players.

As another check, replace actual starts with equal starts at positional
fringe rates in each matchup. Use `skaterImpact` to interpolate fractional
counts around observed margins. Among players with 30+ starts in the four
completed seasons, correlation between prior value and estimated win
contribution per start barely changed when dropping the entire extra
penalty (552 forward seasons, 0.240 to 0.238, and 224 defense seasons,
0.337 to 0.336). The half shots and blocks candidate moved those same
correlations from 0.24024 to 0.24019 and 0.33675 to 0.33631. Team
prediction and individual value are distinct tests.

## What does a streaming start cost?

For each qualifying player-week in the four completed seasons, replace
the player's actual counted line with the same starts at positional fringe
rates. Then add one specialist start targeting the player's highest-ranked
peripheral from the previous season. Use GP-weighted rates of the best
available skaters in that category, one per league team beyond roster depth.
Compare a free extra start with one displacing a typical fringe skater or
a rostered skater. The table shows modeled wins retained by the original
line per 100 player-weeks against each alternative.

| Prior forward profile | Weeks | Equal starts at fringe | Extra free start | Displace fringe | Displace rostered |
| --- | ---: | ---: | ---: | ---: | ---: |
| Top-quarter points and a top-quarter peripheral | 5,081 | 3.93 | 1.54 | 4.04 | 4.88 |
| Same with at least two such peripherals | 1,386 | 3.64 | 1.33 | 3.88 | 4.69 |
| Bottom-half points and a top-quarter peripheral | 787 | 0.39 | −2.34 | 0.67 | 1.68 |

The first group includes the second. A free start materially changes the
comparison. Real waiver availability, transaction costs and the displaced
player are unknown. These are alternative scenarios, not observed extra
wins. Simultaneously producing several categories has value even without
an explicit bonus.

## Positional eligibility

Replay non-IR skaters who played on each archived team-day. Remove one
forward at a time, try every eligibility mask and maximize filled slots
with the league's two C, two LW, two RW, three D and shared utility. Compare
incremental starts with the best eligible single position over identical
opportunities. Exclude team-days with inconsistent eligibility. The two
oldest seasons lacked multi-position detail despite cross-position starts.
Usable data covered 18,470 forward appearances on 3,916 team-days ending
in 2025 and 2026.

| Eligibility | Published first-year premium | Observed schedule simulation |
| --- | ---: | ---: |
| C/LW | 5.00% | 4.28% |
| C/RW | 5.00% | 4.31% |
| LW/RW | 1.77% | 3.40% |
| C/LW/RW | 6.89% | 6.99% |

These are relative opportunities to fill an extra slot. They do not
measure the value of the displaced player. Using the empirical percentages
directly, without caps, kept Gauthier ahead of Boldy at ranks 20 and 22.
Of 71 multi-position forwards with 20+ eligible appearances in both years,
63 retained multiple positions and 56 retained the same combination.
There is only one transition and selection favors returning players.
The evidence is insufficient to recalibrate third-year eligibility,
positional scarcity or the salary curve.

## Next decision

Freeze the candidate before adding new results. At season end, compare
new pregame games separately, check actual-workload results and individual
win contributions, and reprice offline. Retain the current formula if
the pregame gain reverses or if specialists gain disproportionately without
corresponding matchup value. Review changes of $250k or more and unusual
defense grades before any publication. No change was made to live ratings,
the production runtime, signed contracts or refresh jobs during this study.

## Regular-season workload normalization

This separate display change keeps the published category weights and
keeper model intact. Only market-version regular-season player totals and
team splits qualify. In [the shared projection](../src/lib/utils/domain/gshl-performance-rating.ts),
let V be signed impact in hundredths of an expected win and N be counted
appearances. Divide V by the fraction of NHL games played through the last
GSHL regular-season date. Let C be the mean games per NHL club through
that date. If the year is unavailable or unlisted, use 70/82 and C = 70.
Apply the following before the usual logistic conversion.

- Skaters receive a multiplier of 1 + weight × evidence × remaining share.
  Evidence ramps from zero at 10 starts to one at 20. Remaining share is
  max(0, 1 − N/C). Weights are 0.25 for forwards and 0.15 for defense.
  Only positive impact is multiplied. Negative impact gets the calendar
  adjustment alone. The smaller defense adjustment reflects a smaller gap
  and little improvement from more aggressive scaling.
- Goalies share a single lineup slot. The NHL simulation already rewards
  volume above its reference goalie, roughly 30–41 appearances in seasons
  ending 2022–26. Extra display credit builds from 18 starts, reaches its
  maximum at 28 and holds, so more starts never lower a grade at the same
  impact. Add max(0, min(5 × (N − 18), 50, 1.5 × V)) hundredths of a win.
  This is a bounded approximation. An unconditional workload bonus lifted some negative
  performances above replacement and was rejected.

These are fixed calibration choices. The historical comparisons informed
their selection and are descriptive. No individual NHL stat line is used
to set the corresponding GSHL grade.

The original calibration below used a fixed 70/82 calendar and a goalie
credit that peaked at 70 at 32 starts and faded to zero at 60. The
[plateau replay](#goalie-plateau) covers the current rule. Replay
2015–26 ending years by matching regular-season total lines with
positive counted starts to NHL lines with positive GP by player and season.
Compare the mean absolute grade gap against the calendar-only projection.

| Group | Matched lines | Calendar only | Position adjusted |
| --- | ---: | ---: | ---: |
| Forwards | 2,978 | 4.28 | 4.25 |
| Defense | 1,373 | 3.76 | 3.75 |
| Goalies | 672 | 10.67 | 9.23 |
| Goalies with 20+ starts, 2022–26 | 92 | 11.83 | 6.97 |

Also replayed 7,310 totals and 10,892 splits including unplayed and playoff
lines. Confirm projection agrees with scheduled display writes, preserves
raw impact and leaves playoffs unchanged. A high NHL grade can still
coexist with a low GSHL grade if few games counted or the counted games
had materially different production. Across all matched years, 13 NHL
grades of 80+ still had GSHL grades in the 50s, down from 16 with only
the calendar adjustment.

### Maintaining the season calendar

Use the season ending year. Find the latest RS week end date, inclusive.
Sum games played across clubs in the [NHL standings on that date](https://api-web.nhle.com/v1/standings/2026-03-22)
and divide by two. Repeat for the final NHL regular-season standings.
Use actual completed games in shortened seasons, including the
[March 11, 2020 standings](https://api-web.nhle.com/v1/standings/2020-03-11).
Store these counts with the club count in `seasons.nhlSchedule` as
`cutoffGames`, `totalGames` and `clubs`. Seasons through 2027 fall back to
the frozen tuples in the shared projection. Any later season without a valid
stored schedule logs a warning and assumes 70 of 82 games, so set it before
the season starts. Each season uses one league-wide share so a trade
or missed games cannot change the denominator for an individual player.

For an upcoming cutoff, count regular-season games (gameType 2) in every
[club schedule](https://api-web.nhle.com/v1/club-schedule-season/TOR/20262027),
again dividing by two. The March 14, 2027 cutoff includes 1,137 of 1,344
scheduled games. Recheck after postponements and replace with actuals at
season end. Convex resolves the year from the season ID for reads, market
publication and scheduled aggregate writes.

Replaying with season calendars preserved signed contribution on all 18,202
rows and every grade on 4,526 playoff rows. Mean absolute gaps to NHL grades
were 4.27 for forwards, 3.78 for defense and 9.18 for goalies. Schedule
accuracy is the reason for the change. The replay shows no consistent
improvement in agreement with NHL grades across positions.

### Goalie plateau

The fading goalie credit lowered grades as starts rose past 32 with equal
impact. At 80 impact the grade fell from 87.64 at 32 starts to 75.44 at 60.
Replaying the stored December 27, 2026 snapshot for 2015–26 compared
plateaus with that rule using mean absolute gaps to NHL season grades.

| Goalie totals | Lines | Fading credit | Plateau 30 | Plateau 50 | Plateau 70 |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 672 | 9.18 | 9.46 | 9.26 | 9.32 |
| 20+ starts | 231 | 7.69 | 8.51 | 7.91 | 8.09 |
| 20+ starts, 2022–26 | 92 | 6.96 | 8.01 | 7.36 | 7.47 |
| 45+ starts | 54 | 3.26 | 3.54 | 3.95 | 4.99 |

Of the tested plateaus, 50 had the smallest gap for goalies with 20+ starts.
It gives 41 goalie totals a grade of 90+, matching the 41 NHL grades of 90+.
Choosing the plateau with each season held out always picked 50 to 60. The
fading credit fits slightly better, but only by penalizing volume. Grades
at 45+ starts now average 2.5 points above the NHL grade.

Limiting the skater multiplier to positive impact left the forward and
defense gaps at 4.27 and 3.78.

## Regular-season split anchor

For splits without a position grade, the market-v1 grade measures **stint standing among equivalent stints**.
Use counted starts with one team, pooling positions after the calendar and
workload adjustments above. Keep the operator's signed season-block impact
intact for career aggregation. Only the display anchor changes.

For the December 27, 2026 snapshot, group played regular-season splits from
seasons ending 2015–2026 by counted starts. Sort adjusted impacts ascending
and take the zero-based element at floor(0.99 × count). This approximates
the rarity of a 90 on the full-season scale. The frozen anchors smooth the
observed upper tail and converge to the season scale near the middle of
the 31–40 group.

| Starts | Splits | Approximate 99th percentile | Starts at anchor | Impact earning 90 |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1,262 | 9.4 | 1 | 10 |
| 2–3 | 1,297 | 13.6 | 3 | 14 |
| 4–5 | 716 | 24.5 | 5 | 25 |
| 6–10 | 1,065 | 29.7 | 8 | 30 |
| 11–15 | 593 | 44.6 | 13 | 45 |
| 16–20 | 411 | 59.1 | 18 | 60 |
| 21–25 | 361 | 102.2 | 23 | 102 |
| 26–30 | 295 | 134.2 | 28 | 134 |
| 31–40 | 513 | 173.7 | 36 | 183.82 |

Interpolate linearly between anchors. At 20 starts, 76.8 adjusted impact
earns 90. At 36 or more, use the exact full-season anchor. Zero impact
still earns 50 and zero starts remain ungraded. Among 3,275 splits with
one to five starts, 885 graded from 45 through 55 after calibration,
down from 3,236. These are in-sample results. No live refit is needed.

## Playoff run anchor

The full-season scale left 94% of player playoff totals between 45 and 55,
with a best grade of 67.33. Position grades now replace it on every played row.
The fallback for rows without one adds the contribution of each counted week
and uses its own logistic anchor.

Sum the stored market-v1 weekly contributions over PO weeks for each player
in the seasons ending 2015–2026. This gives 2,058 played totals over one to
three weeks. Compare them with the published grades of 5,023 regular-season
totals. For each grade, take the share of regular seasons at or above it,
find the playoff contribution with the same share above it and solve for
the anchor.

| Regular-season grade | Share at or above | Matching playoff contribution | Implied anchor |
| ---: | ---: | ---: | ---: |
| 90 | 0.8% | 29.16 | 29.16 |
| 80 | 4.6% | 17.74 | 28.11 |
| 70 | 12.4% | 10.93 | 28.34 |
| 60 | 27.0% | 5.59 | 30.30 |

The frozen anchor is 29. New playoffs never refit it. The calibration uses
the stored December 27, 2026 snapshot and adds weekly player rows by owner.
A rebuild pools a player traded within a playoff week before scoring.

## Keeper training target

The keeper model used to invert the logistic season grade to recover value.
The live `gshl-position-v1` grades are fitted within each position, so that
inversion is invalid for them and moved money from goalies to defense.
Version 3 scores each NHL line directly in expected wins.

Goalies need one more adjustment. A lineup starts one goalie, so much of a
goalie's NHL value never counts. For the seasons ending 2015-2026, divide
positive GSHL regular-season contribution by positive NHL value. The goalie
ratio relative to skaters was 0.515-0.580 whichever season the fit stopped.
Signed contributions gave 0.48-0.55. The frozen share is 0.55.

Replay seven origins, seasons ending 2019-2025, using only earlier lines and
fitting the goalie share on seasons through the origin. Score each board
against the next season. Seasons use the December 29, 2026 snapshot and
current position eligibility.

| Target | Salary correlation with GSHL value, top 325 | GSHL value captured, top 160 | Pay to F / D / G |
| --- | ---: | ---: | ---: |
| Position grades, inverted | 0.633 | 84.6% | 60.4 / 29.4 / 10.3 |
| Expected wins | 0.624 | 83.3% | 57.1 / 21.3 / 21.6 |
| Expected wins, goalie share | **0.649** | **85.7%** | 61.8 / 23.4 / 14.9 |
| Realized GSHL value | | | 63.4 / 23.0 / 13.6 |

The goalie share beat plain expected wins on salary correlation in all seven
seasons and position grades in five. Position grades kept a slightly higher
rank correlation over the whole player pool, 0.633 against 0.631. Against NHL value alone, plain
expected wins remains the better forecast, as it should. Regressing goalie
wins in the target did not help. GSHL value reflects who was rostered, and
seven seasons is a small sample.

## Player Overall rates

The weights were fitted to what players did next. At eight dates, two in each
season ending 2024 through 2027, official NHL totals to that date and the three
earlier seasons predicted per-game rates over the following four weeks (22 days
for the last window). Players with at least four games in the window count:
3,408 forward and 1,756 defense windows. Error is squared, in units of each
category's spread between players, summed over the seven GSHL categories.

| Weights | Forwards | Defense |
| --- | ---: | ---: |
| This season only, eight games of prior | 5.31 | 5.53 |
| Earlier seasons at 0.3 then ×0.55 | 4.51 | 4.94 |
| Best without recent form (0.4 / 0.3, then ×0.4) | 4.50 | 4.93 |
| Best with the last 28 days counted extra | 4.49 | 4.94 |

Using earlier seasons removed 11% to 15% of the error. Extra weight on the last
four weeks changed it by less than half a percent, so Overall has no hot-streak
term. The published skater weights use 0.35 then ×0.4 for both positions.

For goalies, 689 windows preferred earlier seasons at about half weight for save
percentage. Save percentage stays hard to predict. Recent starts improved the
start-share error from 0.189 to 0.183. They are left out because the source holds
season totals only.

The windows overlap the seasons used for fitting, so treat small differences
between weights as noise.

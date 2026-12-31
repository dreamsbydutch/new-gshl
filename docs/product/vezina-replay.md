# Vezina · Phase 5

The scorer now uses 85% weekly category share and 15% season category
percentiles. The comparisons below use the previous 65/35 split as the
baseline. The change emphasizes weekly consistency while retaining season
credit.

## Why the split matters

Across 12 completed seasons, the average within-season standard deviation
was 8.19 points for weekly shares and 24.48 for season percentiles.
Multiplying each spread by its weight, then dividing the weekly spread
by the sum of both weighted spreads, gives a mean weekly share of 38.1%
at 65/35 and 65.1% at 85/15. This describes relative scale. The inputs
are correlated, so it is not a decomposition of variance or rank changes.

## Independent weekly comparison

For each regular-season week, compare every team's goaltending with
every other team that week. Use the season's active goalie categories,
award half credit for ties, and average the category results. A team
missing the appearance minimum loses to a qualified team. Two unqualified
teams tie in this benchmark. The award itself gives forfeits zero weekly
credit. The benchmark uses no scheduled opponents or award weights.

At each cutoff, rank the teams using completed weeks only. Compare that
ranking with average performance over the remaining weeks using Spearman
correlation. Each season carries equal weight. Halfway means the first
half rounded down to whole weeks.

| Weekly / season | Quarter | Half | Three quarters | Second-half top four identified at halfway | Finalists retained vs baseline | Leaders changed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 / 50 | .154 | .249 | .333 | 18/48 | 44/48 | 1/12 |
| 65 / 35 | .177 | .278 | .362 | 20/48 | 48/48 | 0/12 |
| 75 / 25 | .192 | .285 | .371 | 20/48 | 45/48 | 2/12 |
| 80 / 20 | .195 | .296 | .372 | 20/48 | 45/48 | 3/12 |
| 85 / 15 | .208 | .324 | .376 | 19/48 | 44/48 | 3/12 |
| 90 / 10 | .210 | .343 | .378 | 19/48 | 44/48 | 3/12 |
| 100 / 0 | .229 | .371 | .367 | 23/48 | 41/48 | 6/12 |

At halfway, 85/15 improved rank correlation in nine seasons but identified
one fewer second-half top-four team overall. It also improved correlation
with second-half pooled category percentiles from .154 to .178. Weekly-only
scoring led on both halfway measures but removed pooled season credit.
Shrinking the season component toward 50 by minutes divided by minutes
plus 360 changed halfway correlation from .278 to .280.

## Historical leaders affected by 85/15

| Season | Previous leader | 85/15 leader |
| --- | --- | --- |
| 2016–17 | Dirty F & Gs | Ben Eagers Hands |
| 2018–19 | BlazerDri | Toronto Maple Reg's |
| 2021–22 | Peps | BlazerDri |

## Scope and limits

The local Phase 4 weekly export and archived goalie usage covered 184
team-seasons and 3,842 team-weeks from 2014–15 through 2025–26. All
qualification flags agreed with appearance counts, including the first
season's one-appearance rule. There were 294 forfeits and no qualified
weeks without minutes or shots faced. The replay reproduced all 48 saved
finalist places. Historical leaders refer to the model, not recorded votes.

The weekly benchmark favors weekly consistency by design. The frozen
references include historical seasons, and candidates were explored on the
same sample used to compare them. Predictive accuracy is a secondary
diagnostic for a retrospective award. No extra Convex reads or stored
fields would be required for a weight change.

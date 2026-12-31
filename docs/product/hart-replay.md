# Hart · Phase 5

Keep 85% team production and 15% official standings. Hart recognizes the
best team over the completed season. The current split had the closest
agreement with results against a common set of opponents. Giving standings
25% improved forecasting slightly but changed no final leaders or finalists.

## Common opponents

Compare each team's weekly line with every other team that week using the
season's active categories. The team winning more categories earns one win.
Split tied matchups evenly to remove home advantage. A missed goalie minimum
loses the goalie categories against a qualified opponent. Two unqualified
teams tie those categories. Average win shares across weeks.

The checkpoint columns show how closely Hart ranks tracked common-opponent
win shares over the remaining weeks. The full-season column compares both
measures over the same completed season. Values are within-season Spearman
correlations averaged equally over 12 seasons.

| Production / standings | Quarter | Half | Three quarters | Full season | Final leaders changed |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 / 0 | .673 | .682 | .734 | .979 | 0 |
| 85 / 15 | .676 | .685 | .738 | .981 | 0 |
| 75 / 25 | .673 | .701 | .743 | .978 | 0 |
| 65 / 35 | .676 | .704 | .739 | .971 | 3 |
| 50 / 50 | .633 | .686 | .736 | .965 | 4 |

At halfway, 85/15 and 75/25 each identified 27 of 48 second-half top-four
teams. They identified the published season leader in 10 and six seasons
respectively. Excluding the 13-week 2020–21 season narrowed the halfway
correlation difference to .701 versus .710. The small sample and shared
stat inputs limit how much these differences tell us.

## Verification

The local replay covered 3,842 team-weeks from 2014–15 through 2025–26.
The shared award scorer reproduced all 184 published Hart scores within
.000001 using saved production grades and official ranks. Summing weekly
points with the shared standings calculator matched all 184 season totals.
The current split and 75/25 agreed on all 48 finalist places.

Checkpoints use completed weeks, [reconstructed production](award-replay.md)
and standings points with shared ranks for ties. These are estimates because
official midseason tiebreaks and exact production snapshots were unavailable.
The comparison uses model leaders, independent of recorded trophy recipients.
No additional Convex reads, stored fields or scoring changes are needed.

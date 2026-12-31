# Jack Adams historical replay

The scorer now uses the half adjustment for the 15% improvement component.
The comparison below uses the previous full rank adjustment as its baseline.
The four component weights are unchanged.

## Reconstructing the race

The local effective player-day archive covered 26,541 regular-season
team dates with appearances across 184 team-seasons from 2014–15 through
2025–26. Replay used the season's roster slots, current lineup matcher,
recorded coverage, frozen opening scores and saved production grades.
All starts reconciled and no played rows lacked ratings.

Excluding open-slot fills from bench alternatives reduced opportunities
from 12,089 to 10,451 across 179 affected team-seasons. Missed starts
and bad starts were unchanged. This changed four of 48 finalist places
and the model leader in 2021–22, 2022–23 and 2025–26 compared with the
earlier replay. Recorded trophies were outside this analysis.

## Opening roster bias

The previous calculation ranks the difference between production percentile
and opening roster percentile. It treats each point of opening advantage
as one point of expected production advantage. Across these seasons,
the observed relationship was about 0.37 points.

For example, the proposed baseline for a 90th percentile opening roster
is 70. Finishing at 80 would exceed expectations by 10 points. A 10th
percentile opening roster would have a baseline of 30. Rank these
differences across the league before applying the existing 15% weight.

| Opening group | Production | Previous improvement credit | Half adjustment | Fitted adjustment |
| --- | ---: | ---: | ---: | ---: |
| First | 56.6 | 21.3 | 38.5 | 43.4 |
| Top four | 59.7 | 27.7 | 44.5 | 48.8 |
| Bottom four | 37.8 | 71.8 | 53.2 | 48.0 |

The fitted alternative estimates a slope on centered percentiles from
the other eleven seasons, holding out each season in turn. Root mean
squared error predicting production percentile was 32.45 for the unmodified
opening rank, 28.81 for a constant 50, 27.09 for the half adjustment and
27.04 for the fitted adjustment. The fitted adjustment beat the original
in ten seasons. The fixed half adjustment was explored on this sample.
These errors measure the quality of expectations, not coaching skill.

## Impact of alternatives

| Change relative to the corrected replay | Different leaders | Retained finalist slots |
| --- | ---: | ---: |
| Half adjustment | 3/12 | 46/48 |
| Fitted adjustment | 4/12 | 46/48 |
| Remove improvement and normalize remaining weights | 4/12 | 41/48 |
| Move ten points from coverage to bench decisions | 1/12 | 41/48 |

The half adjustment changes the 2018–19 leader from Ben Eagers Hands to
BlazerDri, the 2022–23 leader from Ben Eagers Hands to Hubie's Beauties
and the 2025–26 leader from Oxford Dandellions to Hubie's Beauties.
The highest projected roster moves from zero wins to one and from four
finalist appearances to five.

First-half and second-half coverage had a mean within-season rank
correlation of 0.641. Bench decision credit averaged 0.137. Each half
used its own opportunity counts and league error rate. The small samples
and hindsight in evaluating starts make a larger bench weight difficult
to justify. A smaller opening penalty would also increase the influence
of production, already worth 10% directly. Review that overlap before
adoption. The fixed adjustment requires no additional database reads.

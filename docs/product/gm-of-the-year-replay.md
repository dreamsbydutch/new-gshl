# GM of the Year · Phase 5

The scoring code now uses the half workload adjustment below. The replay
compares it with the previous unadjusted baseline, labelled current in
the tables. Roster changes alone cannot establish a trade cost.

## What the current model rewards

The replay covered all 184 team-seasons from 2014–15 through 2025–26.
It reproduced every saved GM score within 0.000001 using regular-season
signed player impact outside each team's opening roster. Each experiment
kept 56% acquisitions, 17% Calder, 17% production and 10% standings.
Only the input to the acquisition percentile changed.

The average winner ranked at the 79th percentile for the number of distinct
non-opening players, the 67th percentile for their counted starts and the
92nd percentile for their contribution above the workload benchmark below.
Only three winners tied or led for most additions. Removing each team's
single most valuable addition changed three winners. These results suggest
that both activity and the quality of individual decisions matter.

## Alternatives

| Acquisition adjustment | Leaders changed | Finalist places retained | Mean absolute rank change | Correlation with activity |
| --- | ---: | ---: | ---: | ---: |
| Current | 0/12 | 48/48 | 0.00 | 0.431 |
| Half workload benchmark | 0/12 | 46/48 | 0.51 | 0.377 |
| Full workload benchmark | 2/12 | 40/48 | 1.17 | 0.292 |
| Half direct departure impact | 1/12 | 46/48 | 0.84 | 0.394 |
| Direct departures | 3/12 | 43/48 | 1.37 | 0.353 |
| Departures with up to seven unrostered days | 3/12 | 39/48 | 1.74 | 0.290 |
| All departures with later starts elsewhere | 4/12 | 37/48 | 1.99 | 0.251 |
| All departures, charge positive contributions only | 6/12 | 34/48 | 2.38 | 0.111 |

Activity is the number of distinct non-opening players with a regular-season
team split. Correlations are within-season Spearman correlations with the
overall GM score, averaged equally over seasons. Lower correlation is a
diagnostic, not an objective. Comparisons use model leaders, independent of
recorded trophies. Seasons are the same ones used to explore the alternatives.

### Workload benchmark

Within each season and position group, divide total signed impact of
non-opening players by their counted starts. Multiply that rate by each
team's acquired starts in the group and sum across groups. Subtract half or
all of that expected contribution from gross impact before ranking.
This measures value above average acquisition usage, not waiver replacement
value. The full adjustment changed the 2019–20 and 2025–26 leaders.

The half adjustment is the least disruptive candidate tested. It uses the existing splits and opening rosters. Use only observations available at each cutoff. Track
rank movement, position mix, acquisition volume and whether a small number
of starts dominates the result. No new Convex reads or stored fields are
needed for an offline comparison.

### Departure experiment

For each player, follow regular-season ownership in date order. Repeated
observations for the same club stay together until the player joins a
different club. Attribute the recipient's signed impact to the immediately
preceding club as a cost. When a player returns to a club, allocate that
club's season contribution across its stints in proportion to counted
starts. This approximation was needed for 300 player-team splits. The
current opening-roster rule for incoming credit stays fixed.

There were 647 transitions with counted starts and no intervening roster
day, plus 3,010 with gaps. Direct transitions ranged from 8 to 93 per
season. They could include waiver moves. For 34 teams the direct cost was
negative, so subtracting it rewarded the former club for poor results
elsewhere. The direct model changed the following leaders.

| Season | Current | Direct departure model |
| --- | --- | --- |
| 2015–16 | Ben Eagers Hands | Petro Knows |
| 2016–17 | Ben Eagers Hands | Dirty F & Gs |
| 2024–25 | Oxford Dandellions | Peps |

Allowing seven intervening roster days restored the 2015–16 leader and
changed 2017–18 instead. Charging only half of direct impact changed just
2016–17. The historical records do not establish which rule is fairer.

## Evidence and next step

The local SQLite effective player-day archive reconciled all 8,584
regular-season splits to the draft research export by season, team, player
and counted starts. No split lacked roster evidence or showed competing
teams on the same day. Opening membership from the first regular-season
week reproduced the independent opening lists' acquisition totals.
The other award components came from the Phase 4 team and draft snapshots.

The local 2024 draft audit includes 46 pick movements across 18 entries,
without the player packages needed to price the deals. Do not treat
same-day movement as proof of a trade. For a prospective trade study,
use confirmed transactions with both sides, effective dates, picks and
contract obligations. Freeze asset values as of the transaction. Compare
net value with later realized returns separately to avoid counting a
player's production twice. Keep unmatched seasons on a common basis.

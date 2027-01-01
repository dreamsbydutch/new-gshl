# GM Ladder calibration review

December 30, 2026

Keep the current career weights. The strongest alternative got three more
comparisons right out of 1,093. It reduced the average score of GMs with at
least ten seasons by 29.19 points without changing the current order.

## Historical replay

The audit used 14 production season checkpoints (2014 through the ongoing
2027 season). The first checkpoint had no participants. Replaying official
matchups reproduced the regular, conference and playoff records and Elo
for all 239 owner-season observations. All 20 published scores matched
within 1e-9 points. The replay took power and career award totals from the
checkpoints. It did not reread raw team-week statistics.

For each of 11 completed follow-up seasons, compare returning GMs pairwise.
A comparison is correct when the higher-rated GM at the preceding season
close has the better regular-season win percentage the next season. Exclude
equal win percentages and give equal ratings half credit. The audit excludes
the unfinished 2027 season from this evaluation.

| Candidate | Correct out of 1,093 | Current GMs moving | Largest rank change |
| --- | ---: | ---: | ---: |
| Published weights | 683 | 0 | 0 |
| Half credit after the third playoff berth and third other award | 686 | 0 | 0 |
| Remove the additional conference adjustment | 683 | 0 | 0 |
| Exclude 40 consolation games from Elo | 683 | 2 | 1 |
| Raise the President's Trophy to 12 and conference titles to 8 | 682 | 4 | 1 |
| Combine all four adjustments | 684 | 4 | 1 |

## Tenure and interpretation

| Seasons played | GMs | Mean point change with diminishing returns | Mean point change with all adjustments |
| --- | ---: | ---: | ---: |
| 1 to 4 | 4 | -0.62 | +10.89 |
| 5 to 9 | 3 | -4.67 | +5.04 |
| 10 or more | 13 | -29.19 | -19.63 |

The combined adjustment exchanged third and fourth place. It also changed
the scale most for established GMs. The seven shorter careers include
inactive owners. Tenure, success and retention overlap, so these differences
cannot establish unfair treatment. Pair comparisons share seasons and owners
and are not independent. Predicting next-season performance is a secondary
check for a career ranking. The results do not justify changing UFA inputs.

The [audit tool](../tools/owner-ladder-audit.mts) reads a single anonymous
projection or accepts it on standard input. It checks replay parity before
reporting scenarios. Live results change as the league publishes new weeks.

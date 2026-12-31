# Team power replay

Keep the four-week half-life, half-week opening prior, 95% form and 5% expected category points. The alternative selected on earlier seasons produced steadier rankings but lost seven winner picks in the final comparison.

## Method

The operator reads local after-published season exports for league years 2015 through 2026. It replays regular-season weeks chronologically using frozen opening inputs, saved roster evidence and unrounded impact from earlier completed games. Tied games contribute form but are excluded from binary winner scoring. Equal forecasts get half credit. The baseline reproduced all 970 saved entering grades in 2024?2026 exactly.

The search tested 325 distinct profiles. Half-lives span two through six weeks, prior weights are 0.5, 1, 2, 3 or 4 weeks, and roster weights run from 0% to 20% in five-point steps. Positive roster weights use standardized category points, roster overall or an equal blend of the two standardized signals.

Each profile fits a symmetric logistic probability from the entering grade difference on 2015?2018. Minimum Brier score over 733 decisions in 2019?2023 selected a four-week half-life, one-week opening prior and 15% blended roster weight. Both profiles then refit probability calibration on 1,332 decisions through 2023. No 2024?2026 results entered selection or calibration.

## Results

| Measure | Current | Selected candidate |
| --- | ---: | ---: |
| Selection Brier, lower is better | 0.19650 | 0.19499 |
| Held-out correct picks, 451 decisions | 318 | 311 |
| Held-out Brier | 0.20372 | 0.20665 |
| Weeks 2?5 correct picks, 82 decisions | 51 | 50 |
| Weeks 2?5 Brier | 0.25063 | 0.24936 |
| Mean absolute weekly rank change | 1.14 | 0.99 |

The current model won on both accuracy and Brier in each of the three held-out seasons. The candidate's small early Brier advantage did not extend to the full season. Early-season confidence remains a useful research question.

These results compare weighting policies retrospectively. Historical grades, the display scale and opening references were already available, and the display curve uses the full historical era. This does not independently validate those upstream inputs or establish a statistically significant advantage. Probabilities are evaluation diagnostics only. No historical grades were rewritten.

## Adaptive early-season experiment

Every season uses the tapered prior and sample-size confidence adjustment
in regular-season Weeks 2 through 15, including historical rebuilds.
Both run on existing inputs. The original experiment below retains its
Week 6 cutoff for reproducibility. The selected model is the linear Week 16
calendar taper with standard playoff ratings.

The offline adaptive evaluator tested every subset of 11 adjustments under
two calibration policies (4,096 combinations). The first fits one logistic
slope on previous seasons' baseline games. The second fits each candidate's
early games only. For each year, only earlier years enter calibration, starting
with 2015-2018. Selection uses 148 decisive games in 2019-2023. The comparison
uses 82 games in 2024-2026. These seasons were inspected in earlier experiments
and informed the final choice, so this is exploratory evidence. The full
validation grid is reproducible with the operator's grid option.

| Change from previous ratings | Validation Brier | Later Brier | Correct / 82 |
| --- | ---: | ---: | ---: |
| None | 0.24958 | 0.25138 | 51 |
| Tapered opening prior | 0.24755 | 0.25081 | 52 |
| Confidence by observed weeks | 0.24255 | 0.24451 | 51 |
| Starts per seven game days | 0.24956 | 0.25052 | 50 |
| Week length | 0.25464 | 0.25235 | 51 |
| Shooting regression | 0.24993 | 0.24831 | 52 |
| Save percentage regression | 0.24997 | 0.25353 | 49 |
| Opponent opening strength | 0.24787 | 0.25502 | 50 |
| Schedule luck from relative starts | 0.24654 | 0.26445 | 48 |
| Returning roster share | 0.24994 | 0.25065 | 51 |
| Projected playable appearances | 0.24930 | 0.25215 | 52 |
| Prior lineup congestion | 0.24975 | 0.25168 | 50 |
| **Tapered prior and confidence** | **0.24065** | **0.24419** | **52** |
| All 11 adjustments | 0.24061 | 0.25634 | 46 |
| Early calibration alone | 0.23803 | 0.23908 | 51 |
| Tapered prior, confidence and early calibration | 0.23701 | 0.24060 | 52 |
| All 11 and early calibration | 0.23602 | 0.24669 | 46 |
| Validation winner with early calibration | 0.23174 | 0.24636 | 50 |

The validation winner combined the tapered prior, opponent strength,
relative starts, projected appearances and congestion. It lost accuracy
in the later sample. Early-only calibration gave the best probability score
among the reported finalists with unchanged ratings. It remains an evaluation
diagnostic. The chosen rating change improved both measures using common
calibration. One extra correct pick is weak evidence.

The schedule tests use the saved pre-week appearance forecast and prior
unused appearances (1 minus starts divided by games played). No verified
as-of NHL fixture calendar was available, so this does not test exact future
games by club. Starts also reflect injuries and lineup decisions. Continuity
uses opening-to-opening player overlap by franchise times prior-season
relative impact. Rate corrections shrink weekly shot residuals toward the
league pool using 200 shots for shooting and 300 for saves. Experiment
coefficients are fixed hypotheses, not learned player-level effects.

## Transition timing and playoff confidence

The [full grid](power-transitions.csv) covers 108 linear policies and three
nonlinear alternatives. The offline
operator's --transitions mode reproduces it from the same 2015-2026 snapshots.
Each end week (even weeks from 4 through 20) ends the prior taper. The extra
half-week of opening evidence tapers linearly from Week 2. Three clocks
measure progress by calendar week, prior completed team matchups plus one,
or prior player starts divided by 45 plus one. The denominator is the median
positive start count in seven-day regular weeks in 2015-2018. The starts
variant uses that same exposure for confidence. Byes contribute no evidence.

Confidence either tapers with the prior or applies sqrt(n / (n + 4)) to
the grade gap from 50 throughout the regular season. A separate switch
applies that confidence factor in the playoffs without adding opening
weight. The replay carries forward regular-season history. Each week's
results enter only after prediction. The linear Week 16 policy matches the
publisher to within 1e-10 on every replayed team grade.

Each season uses one shared probability slope fitted on earlier regular
seasons under the original Week 6 model. This differs from the original
experiment's pre-adaptation calibration. The score is mean squared
probability error (Brier), lower is better. Overall includes decisive
regular games after Week 1 and championship bracket games. Ties are
excluded. LT games are reported separately. Early covers Weeks 2-5,
middle 6-11 and late 12 onward. Changed counts differing predicted
grade gaps versus Week 6, including those with the same winner.

| Policy | 2019-2023 Brier (718) | 2024-2026 Brier (449) | Correct / 449 |
| --- | ---: | ---: | ---: |
| Original Week 6 | 0.195268 | 0.198563 | 320 |
| Week 4 | 0.196156 | 0.199304 | 321 |
| Week 8 | 0.194892 | 0.198318 | 322 |
| Week 10 | 0.194666 | 0.197920 | 322 |
| Week 12 | 0.194544 | 0.197773 | 322 |
| Week 14 | 0.194467 | 0.197739 | 322 |
| Selected Week 16 | 0.194443 | 0.197722 | 322 |
| Week 18 | 0.194448 | 0.197733 | 321 |
| Week 20 | 0.194484 | 0.197791 | 320 |
| Week 6 by completed matchups | 0.195268 | 0.198563 | 320 |
| Week 6 by player starts | 0.195946 | 0.198565 | 321 |
| Week 6 with continuous confidence | 0.195979 | 0.198799 | 320 |
| Week 6 with playoff confidence | 0.195232 | 0.198529 | 320 |
| Week 12 with playoff confidence | 0.194509 | 0.197739 | 322 |
| Week 16 with playoff confidence | 0.194407 | 0.197689 | 322 |

The Week 12 taper improved Brier in six of eight scored seasons, losing
in 2019 and 2024. It gained one correct pick in Weeks 2-5 and one in
Weeks 6-11 in the later sample. Completed matchups tied calendar timing
across the grid. Continuous confidence at Week 6 improved early Brier
from 0.245485 to 0.241279 but worsened late Brier from 0.174330 to 0.176566.

Playoff confidence improved later championship Brier from 0.247596 to
0.246837 with the same 11 correct picks in 20 games. It worsened the
31 separate LT games from 0.177583 to 0.180747.

Week 16 with playoff confidence led both periods among linear policies. With standard playoff
ratings, Week 16 beat Week 12 on Brier in six of eight seasons. In 2024-2026
it gained just 0.000051 overall with the same correct pick count. Its
advantage came from Weeks 2-5 (0.242340 vs 0.242863). It did slightly worse
in Weeks 6-11 (0.204291 vs 0.204250) and Weeks 12 onward (0.174397 vs
0.174330). A longer taper changes early weights too, so this offers little
evidence for keeping extra preseason influence past Week 12. These seasons
were previously inspected and the comparison is exploratory.

### Nonlinear transition

All three variants use calendar weeks, taper both the additional opening
weight and the confidence adjustment, and leave playoff grades unchanged.
Through Week 5 they use the Week 16 taper. From Week 12 onward they use
standard power. Let L(e) be (e - week) / (e - 2), bounded between 0 and 1.
For Weeks 6-11 the variants use the following weights.

- Switch immediately to L(12).
- Two-stage follows a straight line from 11/14 at Week 5 to zero at Week 12.
- Blend uses (1 - s) L(16) + s L(12), where t = min(1, (week - 5) / 4)
  and s = t²(3 - 2t). This reaches L(12) at Week 9.

| Taper | 2019-2023 Brier | Correct / 718 | 2024-2026 Brier | Correct / 449 |
| --- | ---: | ---: | ---: | ---: |
| Week 12 | 0.194544 | 504 | 0.197773 | 322 |
| Week 16 | 0.194443 | 505 | 0.197722 | 322 |
| Switch | 0.194431 | 504 | 0.197678 | 322 |
| Two-stage | 0.194436 | 502 | 0.197644 | 322 |
| Blend | 0.194437 | 503 | 0.197640 | 322 |

Switch led validation. Blend led the later comparison, improving Brier
over Week 16 in five of eight scored seasons. All three matched Week 16's
later correct count and lost one to three picks in validation. These curves
were motivated by the same seasons used to evaluate them. The small
probability gains need confirmation on fresh games.

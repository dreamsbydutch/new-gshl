# Phase 4 award replay

Keep the six published formulas for now. The clearest opportunity is to
improve how we communicate uncertainty in live races. A first-half lead
meant very different things for Hart and Vezina.

## Live races

For each checkpoint, count how many leaders and top-four teams also finished
in those positions. The sample covers 12 completed seasons from 2014–15
through 2025–26, with 184 team-seasons. Each cell shows leaders out of 12
and finalist places out of 48.

| Race | Quarter | Half | Three quarters |
| --- | --- | --- | --- |
| Hart | 9 / 33 | 10 / 38 | 11 / 40 |
| Jack Adams | 4 / 29 | 4 / 29 | 8 / 37 |
| Vezina | 1 / 26 | 3 / 30 | 7 / 35 |

The checkpoint is the last completed week at or before each fraction of
the regular season. Hart uses accumulated matchup wins with half credit for
ties as a proxy for official midseason standings. Jack Adams uses archived
lineup decisions, which predate the open-goalie-slot fix. Team production
uses the saved weekly impacts, schedule exposure and reconstructed totals.
End-of-season reconstruction differed from saved production grades by up to
3.56 points in 2014–15 and at most 0.05 in the last five seasons.
Treat the checkpoints as estimates.

## Sensitivity of final rankings

Each alternative changes one part of the current formula. The table counts
changes to the first-place team and overlap with the baseline top four.
More movement means a choice matters more. It does not establish accuracy.

| Alternative | Different leaders | Retained finalist places |
| --- | ---: | ---: |
| Hart, production only | 0/12 | 48/48 |
| Hart, 25% standings | 0/12 | 48/48 |
| Norris, exclude points in years that counted points | 1/10 | 36/40 |
| Norris, 75% totals and 25% per defense start | 2/12 | 43/48 |
| Vezina, 80% weekly and 20% season | 3/12 | 45/48 |
| Vezina, weekly only | 6/12 | 41/48 |
| Calder, shift 10 percentage points from efficiency to production after normalization | 1/11 | 43/44 |
| Calder, production only | 5/11 | 36/44 |
| Jack Adams, omit improvement and normalize remaining terms | 2/12 | 43/48 |
| Jack Adams, move 10 points from coverage to bench decisions | 3/12 | 40/48 |
| GM, move 16 points from acquisition impact to draft | 4/12 | 40/48 |
| GM, acquisition impact alone | 6/12 | 44/48 |

### What to retain and what to investigate

- **Hart.** The 85/15 model and production alone each identified 30 of 48
  top-four teams by second-half weekly impact. Mean within-season Spearman
  correlations were 0.702 and 0.694. A 75/25 blend reached 0.705 but retained
  one fewer place. There is little reason to change.
- **Norris.** Leaders averaged the 78th percentile in defense starts. A
  rate adjustment changes the award's definition. Preserve the value of
  accumulated production unless the league wants to reward efficiency.
  The blended alternative produced one tie for first before tie-breaking.
- **Vezina.** First-half rankings correlated 0.219 with the second half's
  65/35 rankings, averaged equally over seasons. The 80/20 alternative
  reached 0.230 and weekly-only reached 0.300. Weekly-only improved that
  measure in 10 seasons, but removed season credit and changed six leaders.
  Half-season finalist overlap with the final current model was 30, 30
  and 32 respectively. Shrinking season credit toward 50 using minutes
  divided by minutes plus 360 improved none of the three overlap counts.
  Keep the season component. Track the weekly-only comparison prospectively.
- **Calder.** All 172 team-seasons with component snapshots lacked the
  draft-day decision term. The observed effective weights were 50% efficiency,
  37.5% production and 12.5% depth. All 12 teams in 2014–15 used mean pick
  merit. Both paths reproduced saved scores. A dated forecast at selection
  time is needed to validate the nominal decision weight.
- **Jack Adams.** The top projected roster finished in the top four five
  times and led zero times. Its improvement ceiling is real, but twelve
  observations cannot establish unfairness. Recheck with corrected daily
  lineup evidence before tuning.
- **GM.** Leaders averaged the 80th percentile for players used. This is
  consistent with an activity effect, but it does not establish one.
  Testing net value requires linked incoming and outgoing assets with
  valuations available at the trade date.

## Evidence and limits

The replay joined local team-check after-publication exports, study-awards,
usage and lineup ledgers with the December 31 historical draft patches by
season and team, using franchise names for the older study evidence.
It used the shared team award scorer, frozen week reference, season grader
and Calder components. GM sensitivity isolates the acquisition component
from the saved GM score after removing the other three contributions.
Reconstructed final leaders and all four finalists matched the saved model
results in all six races. Small score differences remained for Vezina,
Jack Adams and GM. Comparisons use model standings, independent of trophies.

No dated defense splits, draft progress snapshots or acquisition histories
were available in these inputs for a reliable midseason replay of Norris,
Calder or GM. The frozen references incorporate historical seasons and the
alternatives were compared on the same sample. These are retrospective
diagnostics. They cannot establish optimal weights or predict future gains.
No Convex calls, publication or changes to scoring were required.

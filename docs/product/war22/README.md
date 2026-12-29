# WAR 2.2 recorded contribution research

## Production selection

The subsequent [strength grid](blends/README.md) informed the 80% release.
The recorded column below is the original unadjusted baseline.

## Initial research decision

Retain production. Test the half-strength candidate on fresh outcomes before
changing recorded history. It reduced the 2016-17 goalie top-50 count from
38 to 18 and improved mean same-season points correlation from 0.8632 to
0.8671. The full reserve plus conversion candidate scored 0.8678 but moved
every goalie out of the cumulative top ten. There is no known correct quota.
The model combining all six changes weakened same-season fit substantially.

## Scope

The archive contains 21,612 regular-season games from 2008-09 through 2025-26,
554 team-seasons and 13,325 rated player-seasons including 1,233 goalie rows.
Only 25 and 45 goalies were rated in the first two years. The better_coverage
slice drops those target seasons. Early, middle and modern each span six
seasons. Years label season ends. Forecast WAR 2.1 is separate.

Reconcile recorded GAR against the archived reviewed GB ratings. Conversion
is initially 6.08 goals per win. The saving component already incorporates
the annual reference. Subtracting the rated goalies' collective saving per
hour times individual hours centers it. A new reference replaces that gap
once. No variant changes measured goals or assigns a value to unrated players.

## Candidates

- recorded reproduces the production historical method. stable blends the
  annual gap with the preceding three available annual gaps using 10,000
  prior minutes. In the first season keep the original gap.
- workload caps replacement credit at 55 hours per 82 scheduled games.
  Saving relative to the mean and non-saving components stay intact.
- era uses the fraction of shots on goal with a goalie but no coordinates
  to blend centered GB saving toward performance against the season's rated
  goalies' aggregate save percentage. Preserve total saving. In 2008-09 only
  51 of 74,083 events had coordinates. This sensitivity mainly affects one
  year. glm_mix instead averages archived GLM and GB saving, re-centered.
  Neither reconstructs missing locations nor retrains the shot models.
- context subtracts half the other goalies' centered saving rate on the
  same club with 25 hours of shrinkage. Exclude the goalie from every club,
  weight by his minutes and preserve total saving. Other goalie performance
  is an imperfect proxy for shared defensive context.
- reliability weights centered saving by shots faced divided by shots plus
  1,000. This estimates repeatability and discounts realized contributions.
- conversion fits prior-season team win deviations on F, D and G WAR,
  centered within each year. Use expanding history after three seasons,
  ridge penalty 1,000 toward unit slopes and bounds of 0.5 to 1.5.
  These multipliers are empirical calibration, not causal wins per goal.
- war22 combines stable, era and context for recorded value. all_six adds
  the exposure cap, reliability and conversion.
- Exploratory reserve uses the prior three seasons' pooled saving deficit
  per hour of rated third-or-lower goalies relative to rated average.
  Rank by games dressed with starts, minutes and ID as tie breakers on
  the primary club. Keep the original gap for the first three seasons.
  Small samples allow negative gaps, including 2015-16. This measures the
  rated subset, not all freely available replacements. reserve_conversion
  also applies the fitted win multipliers. half averages that result and
  recorded WAR equally across all positions. These follow-ups were selected
  after the initial comparisons. No ranking quotas or caps were used.

## Evaluation

[Summary](summary.csv) compares goalie representation, positive WAR share
and rated reserves' aggregate WAR per 60. [Annual](annual.csv) includes
the highest goalie WAR per season. [Audit](audit.csv) gives coverage,
reference gaps in goals per 60 and conversion multipliers. [Player seasons](seasons.csv),
[annual leaders](leaders.csv) and [cumulative totals](career.csv) cover
only rated seasons within this window, not entire careers outside it.

[Team results](teams.csv) are within-year Pearson correlations with wins,
points and goal differential, normalized to 82 games. Lag 0 measures
association with the same season, which shares scoring information. Lag 1
compares the prior club's values with the next season's results. Allocate
traded goalie value by minutes and skater value by game roster appearances.
Unrated rows are omitted. Map Atlanta to Winnipeg and Phoenix/Arizona to
Utah for continuity. Averages weight seasons equally.

[Repeatability](repeat.csv) compares a rated goalie's WAR per 60 with his
next recorded WAR per 60 over 928 consecutive pairs. Mean annual Spearman
and pooled RMSE answer different questions. The target retains the existing
baseline and is not an independent measure of true talent. Periods use the
outcome season. [Uncertainty](uncertainty.csv) uses 10,000 paired season
resamples for differences in team correlations versus recorded. Intervals
exclude model selection, serial dependence, refitting and multiple testing.
The reserve plus conversion points difference spans zero in the same
season. Small changes should not be interpreted as proof of superiority.

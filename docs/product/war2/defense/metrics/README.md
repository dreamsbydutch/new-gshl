# Defensive measurement replay

## Findings

Keep production WAR 2.0. Across 9,109 eligible games from 9,781 archived
games, the 18 variants yielded a promising defensive signal but no clear
total WAR improvement. The combined set cut defensive process RMSE in
all five test seasons (3.186 to 3.082 goals overall). Three-year history
alone reached 3.087 goals. On total WAR, the combined set changed RMSE
by -0.25% with a paired interval from -0.78% to +0.31%. It increased error
by 0.29% over the last two seasons and 0.07% through December 28.

[Workload](workload.csv) uses prior minutes per game. For the 20 to under
23 group, historical mean overprediction fell from 0.135 to 0.118 WAR,
but partial-season bias rose from 0.219 to 0.224. This does not resolve
the calibration concern.

From 2023-24 to 2024-25, credited defensive-zone takeaways fell from
6,288 to 3,720 and giveaways rose from 9,464 to 16,530 across the same
1,303 eligible games per season. The cause is unknown. As a sensitivity
check, relative_transitions uses within-origin percentiles. Its pooled WAR
gain was 0.084% compared with 0.214% for the raw transition rates.

## Design

Reuse the [earlier feature comparison](../features/README.md) with the
same 1,097 rated defenseman-seasons. Season labels are ending years. The
2022 forecast learns from 2020 and 2021. Subsequent fits expand through the
preceding season only. The production residual model already has on-ice
shot volume, danger, defensive process, expected-goal differential and a
turnover signal. These comparisons ask what additional information survives.

- [WAR](results.csv) uses the same forecast residual fits, league depth
  adjustment, observed minutes and 6.08 goals per win as the prior replay.
  Annual Spearman correlations are averaged and top-50 matches are summed.
  Positive bias means overestimation. Wins count years with lower RMSE.
- [Defense alone](defensive_process.csv) is a separate diagnostic, with a
  standardized ridge regression including an intercept for defensive process
  goals per 60. Fit with minute weights and the same penalty against either
  the existing inputs or each candidate set. Convert to goals with actual
  minutes. Rank is pooled Spearman. This outcome is an existing model
  component, not independently observed defensive responsibility.
- [Intervals](intervals.csv) are exploratory 95% percentile intervals for
  percentage change in pooled WAR RMSE from 5,000 paired player-history
  resamples. They exclude shared season shocks, refitting and adjustment
  for multiple comparisons. Negative change means lower error.
- [Coverage](coverage.csv) counts all games, eligible games and qualifying
  events across all skaters. Inputs are local verified play-by-play and
  frozen production shot probabilities. Overall WAR also uses a separate
  December 28 partial check with 209 returners. The earlier three completed
  test seasons and the latest two are reported separately. These seasons
  have informed previous research and are not untouched validation data.

## Measurements

All new event rates use five-on-five play with both goalies. Recording
coverage varies. Inputs use prior years only, with zero for missing evidence.

- Volume counts modeled shots against per hour, shrunk toward 45 with
  five hours of prior exposure. Quality separates expected goals per shot
  and the share with xG at least 0.15, using 200 prior shots centered at
  0.07 and 0.15 respectively. These constants are modeling choices.
- Lineup uses a separate ridge regression per archived year. Each usable
  stint contributes both directions of xG per hour with duration weights,
  separate indicators for defending and attacking skaters and a ten-hour
  penalty. This estimates association after adjusting for other skaters.
  It cannot identify who missed a coverage assignment.
- Giveaway cost uses the count and xG of opposing shots following an
  attributed defensive-zone giveaway, per hour with five hours of shrinkage.
  Individual combines giveaway cost and the lineup coefficient.
- Retrieval separates credited defensive-zone takeaways and giveaways per
  hour. Exit proxy follows defensive-zone takeaways. The next qualifying
  event is a giveaway, takeaway, shot on goal, missed shot or goal within
  ten seconds, same period and strength, before a stoppage, penalty or
  faceoff. Count own-team neutral or offensive-zone events and opponent
  offensive-zone events separately per takeaway, adding ten denominator
  events. Giveaway cost uses the same sequence rule. Pooled exit sums
  counts for up to three seasons. A later event does not prove possession,
  a successful exit, or who carried the puck. Loose-puck retrievals and
  controlled exits require tracking data beyond these files.
- History pools up to three seasons with weights 1, 0.65 and 0.4 from
  newest to oldest. Pool shot counts and exposure, time-weight lineup
  effects and use 300 prior minutes for defensive process per 60. Early
  years use available history only, starting in 2018-19.
- Shots combines volume and quality. Transitions combines retrieval and
  exit proxies. All metrics adds the six groups above. Replace defense
  removes the four original defense inputs first. Replace process swaps
  the single-year process input for its pooled counterpart.

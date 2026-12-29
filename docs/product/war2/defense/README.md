# Defenseman calibration replay

Keep the WAR 2.0 hybrid. It has the lowest pooled RMSE and MAE among the
seven forecasts tested over all five completed seasons. The difference from
halving the dynamic adjustment is small (0.85227 vs 0.85300 RMSE). This is
a retrospective comparison. The same seasons informed earlier model choices.

## Design

Rebuild the frozen production method for rated returners in 2021-22 through
2025-26 (1,097 player-seasons). Verify all 283 defenseman forecasts for 2026-27
against the shipped artifact. Match 209 to reviewed results through December 28.
The earlier 212-player production comparison included three fallback estimates.
The restricted sample here ensures all methods use the same eligible players.

Forecast WAR equals preseason goals per 60 times actual minutes divided by
60 and 6.08. This isolates ability given usage. It does not test injury risk,
lineup selection or nightly updates. Historical origins use the existing
prior-appearance proxy pool. Year labels denote the season end.

[Results](results.csv) report pooled WAR errors, signed forecast minus actual
bias, mean within-season Spearman correlation, total within-season top-50
matches and seasons beating hybrid on RMSE. Full covers five completed seasons.
Recent covers the last three (668 player-seasons). A dated row is partial.

- hybrid uses the combined ridge correction and dynamic positional depth.
- combined retains the original rank-200 reference. half_depth averages these.
- mean3 and mean5 add the prior three or five years' mean annual defenseman
  GAR/60 to the combined above-average estimate. Each annual average is
  weighted by minutes. half_mean3 averages mean3 and hybrid.
- defense uses just the defensive feature group with the rank reference.
- offset, role, spread and bands regress actual minus forecast rate on a
  constant alone, prior minutes per game, predicted rate or four ice-time
  groups respectively. Weights are squared realized minutes in training.
  Each fit uses two or three earlier completed replay seasons. First test is
  2023-24. The bands comparison is exploratory after reviewing group errors.

## Interpretation

The five-year mean cuts partial RMSE from 0.5296 to 0.5081, but loses four
completed seasons and raises historical RMSE to 0.8641. Halving depth cuts
historical mean bias from +0.033 to +0.011 WAR and preserves 128 top-50 hits.
The defense-only arm improves mean rank correlation from 0.437 to 0.442 but
drops to 125 hits. No rolling correction lowers pooled recent RMSE.

[Groups](groups.csv) use prior-season minutes per game, prior age (27 when
missing), and projected goals per 60. Rate bias is minutes-weighted WAR/60.
The 20 to under 23 minute group averaged +0.135 WAR historically and +0.219
in the partial season. The 23+ group flipped from -0.077 to +0.292. Exposure
differs by period. For the 20 to under 23 group the corresponding rate bias
was +0.0054 and +0.0179 WAR/60. Monitor these groups on fresh observations.

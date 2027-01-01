# Locked hockey talent candidate

The candidate was fitted on seasons ending 2019–26, frozen, and scored once on 632 games from 2026–27. It passed all five rules written beforehand. It is not ready to publish. It undervalues star offense when compared with Hart and Norris voting. Production ratings are unchanged.

**Correction, December 31, 2026.** These tests used the minutes players actually received, which partly depend on the score. With minutes expected before the game, WAR 2.3 led this model on 2024–26 goal margin, .248 to .230. Do not rely on the fourth rule below. The [offense study](hockey-offense.md) explains the flaw and why the calibration should be removed.

## The one-time test

The freeze is dated 2026-12-31 21:25:57 UTC. The SHA-256 of locked.json is `df5935b4797a87f149a2d08e7324612f3278cbe0b09151929b712c1057e50660`. The new season was extracted afterward and scored at 21:31:14 UTC. The script refuses a second scoring run. Games run through December 30, 2026. Nine of 641 failed the existing shift or goal checks and were left out.

| Rule, set before opening the season | Result | 95% interval | Passed |
| --- | ---: | ---: | --- |
| Five-on-five xG error lower than with no player information, interval above zero | +1.84% | +0.24 to +3.43 | Yes |
| Five-on-five goals error lower than with no player information | +1.82% | +0.88 to +2.76 | Yes |
| Five-on-five goals error lower than the first independent model | +0.41% | −0.02 to +0.83 | Yes |
| Full-game goal margin correlation at least that of preseason WAR 2.3 | .296 vs .258 | gap −.002 to +.080 | Yes |
| Luck-adjusted goalie error lower than raw goalie error | .434 vs .466 | not estimated | Yes |

The third and fourth rules only required a better point estimate, because half a season cannot settle gaps this small. Both intervals include zero. In 641-game samples from 2024–26, the candidate led the first model on goals 97% of the time and WAR 2.3 on margin 87% of the time.

The first model remained slightly better on five-on-five xG, by 0.20% (−0.87 to +0.49 for the candidate). For 59 goalies, predicting league average gave an error of .443, so the adjusted forecast adds little.

## Completed seasons

Each forecast used earlier seasons only. The test covers 3,913 games in 2024–26.

| Measure | Candidate | First model | WAR 2.3 |
| --- | ---: | ---: | ---: |
| Five-on-five goals gain over no player information | +0.77% | +0.35% | |
| Five-on-five xG gain over no player information | +2.12% | +2.40% | |
| Correlation with full-game goal margin | .213 | .195 | .194 |

The margin gap over WAR 2.3 was .019 (.004 to .033). These seasons informed the design, so the 2026–27 result is the cleaner evidence.

## Award check

This was run after scoring and changed nothing. It compares preseason forecasts for 2024–26 with the votes at the end of each season.

| Top-ten overlap | Candidate | First model |
| --- | ---: | ---: |
| Hart, all players | 5/30 | 10/30 |
| Norris, defensemen | 8/30 | 12/30 |
| Vezina, goalies | 12/27 | 12/27 |
| Selke, forward defense | 10/30 | 4/30 |
| Selke, total value | 8/30 | 4/30 |

The five-on-five calibration multiplies forward offense by 0.58 and defenseman offense by 0.55, and defense by 1.38 and 1.44. That improves goal forecasts and pushes scorers down. In the frozen list Nathan MacKinnon is 12th among forwards, Nikita Kucherov 17th and Cale Makar 15th among defensemen. Voters reward scoring and ice time, so some disagreement is expected. The size of the drop needs an explanation before anyone sees these rankings.

## Definition

- **Evidence.** Up to three seasons at weights 1, 0.6 and 0.36. A player who missed the latest season keeps earlier evidence and is listed without a rank.
- **Offense.** The first model's inputs: on-ice goals and xG, individual goals, xG and assists, power-play results and ice time.
- **Defense.** xG allowed per hour after accounting for teammates, opponents, goalie and club, plus ice time and share of it spent killing penalties. Goals allowed and penalty-kill results are left out.
- **Calibration.** Four scales fitted on 2022–26 forecasts: offense and defense for forwards and for defensemen. They apply only to five-on-five rates. Power-play and discipline rates are added unscaled and were not separately tested.
- **Goalies.** Goals saved per hour times v × xG / (1 + v × xG). The share v of results beyond shot noise comes from completed seasons.
- **Talent.** Goals per hour above the positional average, times the 75th percentile of ice time at the position.

The tests use the lineups that actually played. They measure how well ratings explain results given who was on the ice, not who will be in the lineup.

## Next step

The [offense study](hockey-offense.md) covers the cause of the cut. [Version 2](hockey-v2.md) replaces this model. The games through December 30 are spent. Games from December 31 onward are the next clean test.

## Replay

All commands are local and offline. Run them from the repository root with the same NHL rating root as the [earlier study](hockey-attribution.md).

1. [hockey_candidate.py](../../scripts/python/nhl_rating/hockey_candidate.py) with `backtest`, then `freeze`.
2. [export-hockey-season.mts](../../scripts/src/commands/ratings/export-hockey-season.mts) rebuilds shifts and shots from the nightly worker's cached NHL reports with the frozen shot model. It matched 53 of 53 sampled 2025–26 games exactly.
3. `score` with the digest printed by `freeze` and the export folder.
4. [hockey_candidate_votes.py](../../scripts/python/nhl_rating/hockey_candidate_votes.py) for the award check.

Outputs are in the hockey-evidence/candidate folder. The source reports are copied to GSHL-hockey-2027/cache under the local application data folder.

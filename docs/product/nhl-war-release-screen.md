# NHL WAR release decision

> Retired January 1, 2027. The app now uses [hockey talent](hockey-v35.md) and the [hockey season rating](hockey-season.md). This page is kept as a research record; the code and data files it names were removed from the repository.

Keep recorded WAR 2.2 and the current goalie quality score. Keep the selective WAR 2.3 projection update when its signals are complete. No new offensive multiplier. The strongest research candidates are a more conservative finishing estimate for projections and stronger defensive regularization outside special teams.

## Recorded contribution

The 2023–24 through 2025–26 replay matched all 2,399 archived ranked player-seasons before changing the depth policy. Each row below changes one assumption. Points is the mean annual correlation of team WAR with standings points. Rank stability is the mean annual correlation of player ranks with the baseline. The final columns give mean rank gains among the 50 heaviest penalty killers and power-play skaters in the eligible sample. Negative values mean a drop.

| Policy | Points | Top 50 retained | Rank stability | PK | PP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current | .9091 | 50.0 | 1.0000 | 0 | 0 |
| Finishing prior of 1,200 minutes | .9114 | 41.7 | .9572 | +1.7 | −8.5 |
| Half the goalie prior | .9222 | 48.3 | .9973 | +1.0 | −1.0 |
| Smooth the goalie reserve over three years | .9091 | 50.0 | .9998 | 0.0 | −0.1 |
| Skater replacement v2 | .9090 | 48.7 | .9962 | −14.8 | −3.4 |

In 2025–26, finishing regression changed the top 50 from 30 forwards, 16 defensemen and 4 goalies to 24, 18 and 8. The mean next-season correlation with raw GAR per minute rose from .382 to .405 for forwards and .441 to .448 for defensemen. Halving the goalie prior lowered that correlation from .129 to .124. These comparisons cover two season transitions and returners with at least 800 minutes in each season. No position quota was used.

First-half finishing rates with the prior reduced later-half mean squared error from .186 to .125 for forwards and .044 to .023 for defensemen. Halving the goalie prior increased saving error from .313 to .318. These are position-centered residuals per hour with at least 200 covered minutes in each half. Better prediction alone does not justify discounting goals already scored. The projection model already adjusts finishing, so test incremental value before adding another adjustment.

## Defensive attribution

The local stint replay fit each season through roughly 75% of eligible games, keeping dates together. Across 987 supported later games, two more were unsupported. Mean annual goal-differential squared error was 6.488 with the existing ridge penalty of 4. Doubling the defensive penalty at even strength and with an empty net lowered error to 6.472, a small gain in all three seasons. Doubling only the power-play and short-handed penalties raised it to 6.495. Doubling both produced 6.479. Removing defensive coefficients after fitting raised error to 6.620.

This tests team outcomes conditional on actual deployments and frozen shot estimates. It does not validate individual defender rankings. Require a full contribution replay and specialist checks before promotion.

## Additional skills

Across consecutive seasons, five-on-five attempt rates against repeated more strongly for forwards and defensemen (.52 and .51) than rapid counterattack attempts (.16 and .17) or defensive-zone takeaways (.15 and .26). Rebound chance quality conceded per shot had .25 correlation across 116 returning goalie pairs. Team context can explain some of that persistence. The archive does not identify controlled exits, actual retrieval opportunities or goalie puck touches reliably. No extra credit was added for these proxies.

## Delivery and limitations

The current leaderboard skips the talent population subscription. A single historical fixture fell from 464 to 280 JSON bytes after source verification. This measures the observation array only. Actual Convex usage was not sampled. Salary pages request seasons relevant to visible contracts. Global talent sorts need the full candidate set, and missing NHL identities retain the broader history lookup.

The last three seasons have appeared in earlier research. Later games were withheld from the stint fits, but no fully untouched season was available. Recheck on fresh outcomes before promotion. The replay uses the local reviewed archive and existing WAR 2.2 and WAR 2.3 extracts. No production data or coefficients were published.

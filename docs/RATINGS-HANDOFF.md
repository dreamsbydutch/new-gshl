# Fantasy ratings and keeper salaries

Start by identifying which number the owner is asking about. A player can
have an outstanding season, a lower projection and a signed salary from an
earlier year. Each answers a different question.

| Question | Where to start | What enters the calculation |
| --- | --- | --- |
| How valuable was this NHL season? | [positionalNhlRating](../scripts/src/domains/ranking/period-grades.ts) | Full NHL line against same-position replacement, scored with current league categories in every year |
| How valuable was this GSHL day, week or season? | [Day grades](../scripts/src/integrations/ranking/current-day-grade.ts), [period grades](../scripts/src/domains/ranking/period-grades.ts) and [aggregation](../scripts/src/integrations/ranking/uniform-impact.ts) | Counted fantasy production under that season’s rules. The first two seasons exclude points. |
| What does this player give a GSHL team right now (Overall)? | [overallBoard](../scripts/src/runtime/player-overall.ts) | Present per-game rates over a healthy season. No age, forecast or contract. |
| What is this player worth over a short contract (Contract Value)? | [keeperBoard](../scripts/src/runtime/keeper-talent.ts) | NHL production, age, workload and current eligibility. Individual GSHL starts never enter the forecast. |
| What is the annual base price? | [Salary curve](../scripts/src/runtime/relaunch-salary-curve.ts) and [publication](../scripts/src/commands/ratings/publish-keepers.ts) | League-wide keeper rank, with a common price for all terms. Existing signed contracts stay intact. |

The behavior references are [fantasy performance](RANKING.md#current-fantasy-performance-scale)
and [keeper overall](RANKING.md#keeper-overall-and-annual-base-salary).
Older research sections in that file include experiments that never shipped.

## Decisions that affect interpretation

- **Regular-season schedule.** GSHL player totals and splits use the share
  of NHL games through the GSHL regular-season cutoff, with adjustments for
  forward, defense and goalie starts. The underlying contribution still
  measures actual counted starts. See the [workload replay](RATINGS-VALIDATION.md#regular-season-workload-normalization).
  Update the calendar when each NHL schedule or GSHL playoff date changes.
  Reconcile scheduled counts with final standings after the season.
  For a large goalie gap compare counted starts, wins, save percentage and
  goals against average with the full NHL line before changing the scale.

- **Category supply.** Compare equal games against the fringe of the roster pool.
  Estimate how easily a manager could add a category with a spot start.
  That estimate uses NHL players and roster depth as a proxy for waivers.
  In [adjustForSpotStarts](../scripts/src/runtime/nhl-fantasy-impact.ts),
  every category gets its market weight. Only shots, hits and blocks can
  receive a further discount, and only on the surplus beyond the third
  strongest positive edge measured in weekly margin units. A strong scorer
  can still trigger it. Goals, assists, points and power-play points overlap.
  The further discount covers NHL seasons, GSHL splits, totals and careers,
  team ratings and keeper forecasts. **Player days and weeks do not use it.**
  The evidence below comes from full NHL seasons and keeper prices. It says
  nothing about one game or week, where a few hits look like a specialist.
  The recommendation to keep published prices until a prospective comparison
  still stands for seasons and keepers.
- **Time and uncertainty.** Use up to five calendar seasons. Pool counts with
  weights declining by a factor of 0.55 each year. Small samples shrink toward
  position and player history. Season-equivalent workload and actual sample
  size serve different purposes. Multi-club lines use league elapsed games.
  Missed time provides evidence about availability, with no diagnosis inferred.
- **Projection.** Separate forward, defense and goalie regressions learn from
  completed future NHL seasons scored as positive impact above replacement.
  [Salary training](RANKING.md#keeper-overall-and-annual-base-salary)
  uses a workload-based goalie share of 35% to 85% and 98% replacement
  coverage for defense. A missing future season counts as zero. The current season’s
  raw NHL stats enter the features. It is excluded as a training outcome.
  Changing published season grades does not move a forecast. Changing
  `nhlSeasonValue` or the category references does.
- **Term and flexibility.** Blend the three adjusted forecasts at 75/18/7
  with a floor of 90% of first-year impact before ranking. This floor applies
  to value, not dollars. C, LW and RW share a forward forecast. Replacement
  supply and simulated extra starts are separate adjustments. Eligibility
  can change, so flexibility credit fades to 75% and 55% in later years.
  Scarcity can favor centers when the available centers are weaker.
- **Publication.** Equal displayed grades share a rank. Top three earn
  $10M, rank 20 earns $9.25M, 160 earns $5.75M, 325 earns $2.5M and 400
  reaches $1M. Prices round to $50,000. Active profiles and anyone with
  a current NHL line qualify. No NHL appearances in the window means
  minimum price with null grade and rank.

## Published baseline

[PR 127](https://github.com/dreamsbydutch/new-gshl/pull/127) introduced
the market model at `0084d236`. [PR 128](https://github.com/dreamsbydutch/new-gshl/pull/128)
published `nhl-keeper-v1` at `459cc66c`. The December 15, 2026 snapshot
uses the season **ending in 2027**, with 25–30 games per club. It covered
18,855 NHL lines from 2009 onward, 1,226 eligible profiles, 878 current
lines and four unrated players. 424 base prices changed. These are dated
observations. A later snapshot will give different results.

The reviewed operator updates `players.overallRating`, `overallRk`,
`salary`, `currentRating` and `currentRk`, plus current `playerNhlStatLines.overallRating` and `salary`.
The nightly season refresh leaves the price snapshot alone. See
[keeper publication](../scripts/README.md#keeper-price-publication) and
[market migration limits](../scripts/README.md#market-ratings-and-legacy-rebuilds).
Production writes need their own authorization. Keep private plans and
backups out of Git. A code revert leaves published values in place.

## Worked audit — Boldy and Gauthier

The [follow-up matchup and roster study](RATINGS-VALIDATION.md) tests the
alternatives below. It recommends a prospective comparison before repricing.

The question was whether discounting concentrated peripherals also
undervalues strong scorers who contribute across categories. Use the
players as diagnostic examples. Avoid fitting the model to their order.

| December snapshot | Matt Boldy | Cutter Gauthier |
| --- | ---: | ---: |
| Previous full NHL season grade | 77.54 | 65.08 |
| Current GP, goals, assists, PPP | 30, 15, 20, 9 | 28, 24, 9, 18 |
| Current shots, hits, blocks | 111, 23, 19 | 117, 28, 9 |
| Current partial NHL season grade | 61.55 | 64.62 |
| Keeper grade before eligibility adjustments | 75.50 | 74.81 |
| With positional scarcity alone | 75.38 | 75.38 |
| With scarcity and flexibility | 75.71 | 76.60 |
| Eligibility, rank and annual price | LW/RW · 23 · $9.15M | C/LW/RW · 19 · $9.30M |

Boldy led the unadjusted first two forecasts. Gauthier led the third.
Scarcity closed the blended gap to a displayed tie. The extra starts from
three positions decided the order. Removing only the concentration discount
and retraining widened Gauthier’s lead from 0.89 to 1.13 grade points.
Removing market weights too left him ahead by 1.30. These experiments
hold replacement pools and matchup samples fixed and refit keeper models.

### Does the discount reach well-rounded players?

Replay the five seasons ending 2022–2026. Within each season rank forwards
with at least 60 games by per-game rates, using competition ranks. Define
top quarter as rank at most one quarter of the eligible count. Peripherals
are SOG, HIT and BLK. Count player-seasons, including repeat players.
The mean loss includes zeros and measures NHL season grade points.

| Cohort | Lines | Lower grade due to concentration | Mean loss | Largest loss |
| --- | ---: | ---: | ---: | ---: |
| All qualifying forwards | 1,609 | 980 | 0.93 | 10.42 |
| Top quarter in points and at least one peripheral | 321 | 148 | 0.25 | 3.09 |
| Top quarter in points and at least two peripherals | 89 | 53 | 0.50 | 3.09 |
| Bottom half in points and top quarter in at least one peripheral | 409 | 408 | 2.67 | 9.76 |

The groups overlap. Brady Tkachuk in 2021–22 lost 3.09, an example worth
investigating. In 2025–26 Boldy lost 0.15, Gauthier 1.38 and Kiefer Sherwood
7.01. This measures sensitivity to a formula choice. It cannot establish
how many matchup wins those players actually added.

### Reproduce or extend the analysis offline

1. Use the private reviewed plan’s `source` with the matching code and frozen
   references. A new preview produces a contemporary comparison. Resolve
   players by canonical ID. Confirm `keeperBoard(source)` matches saved
   grades, ranks and prices before changing inputs.
2. For each skater, obtain `model` and `sample` from `marketForYear(year)`.
   In `skaterKeys` order compute `delta = (stat - replacementRate * GP) / 26`.
   Use `adjustForSpotStarts(delta, model.spotStarts, "keeper")` for keeper
   replay. The default player season path halves the excess shots and blocks
   penalty as described in the [phase 4 study](RATINGS-PHASE-4.md).
   Compare the keeper adjustment against elementwise
   `delta * model.spotStarts.weights` to isolate concentration. Plain `delta`
   removes both adjustments. Pass each through `skaterImpact`, `value`
   with model leverage and `rating` with `seasonAnchor`. Confirm baseline
   grades match. Never compare whole-season totals directly with a partial year.
3. For each alternative replace the historical skater values returned by
   `outcome` from 2015 onward and rerun the entire keeper
   board. The first forecast origin is 2014. Changing only the two current
   grades cannot test the effect. Keep goalies and raw inputs fixed.
4. To isolate eligibility, recover positive raw forecasts by dividing each
   returned `years[i]` by `1 + scarcity + flex * [1, 0.75, 0.55][i]`.
   Nonpositive forecasts are unchanged. Reapply the desired adjustments,
   then `keeperValue` and `rating` with `seasonAnchor`. Round only at the end.
5. For future tuning, compare against held-out matchup outcomes at equal
   workload. Test whether a scorer who also supplies peripherals saves a
   roster move or lineup slot that a streaming specialist would consume.
   Check specialist inflation, forward and defense cohorts, short samples
   and salary movement separately. Keep a change only if it improves the
   chosen outcome on unseen seasons. Record the snapshot and assumptions.

# Ranking and power

This is the behavior contract for GSHL ratings and weekly power. Implementation
details that can be discovered directly from code are intentionally omitted.

See [the four player ratings](product/player-ratings.md) for definitions, consumers and replay results.
For the published fantasy and keeper models, see the
[ratings handoff](RATINGS-HANDOFF.md) for entry points, decisions and a worked comparison.

## Source and runtime

The local calculation files live under
`scripts/src/runtime/`:

- `RankingEngine/config.js`
- `RankingEngine/player-pure.js`
- `RankingEngine/team-pure.js`
- `RankingEngine/index.js`
- `RankingEngine/player-day-impact.js` (explicit player-day impact profile)
- `PowerRankingsAlgo.js`

Local TypeScript commands load these runtimes into a Node `vm` with supplied
record data. Calculations do not perform storage writes. Convex persistence
belongs to the calling operator workflow.

`src/lib/utils/domain/rating-versions.ts` registers every rating version and the
periods it may describe. Add a new version there first. Readers leave an
unregistered version ungraded; operator adapters and Convex writes reject it.

Run `npm run ranking-engine:check` after runtime changes, and add representative
numerical fixtures when scoring changes. A production rebuild is a separate
authorized data operation.

## Ranking behavior

### Published team ratings

Team weeks publish `performanceImpact` (unrounded team contribution),
`performanceRating` (display grade), `powerRating` (entering strength),
`formRating`, `talentRating` and `powerRk`. Form and talent use the existing
0-100 standings display scales. The model computes power from unrounded prior
impacts and dated roster evidence before display conversion. Roster details
and the talent model remain attached to the entering snapshot.

The owner ladder publication updates `owners.gmLadderRating` and the owner
leaderboard together. The career score belongs to the person across teams.
UFA takes the published score percentile among signing-season owners, with a
neutral 0.5 for missing scores. It does not replay games or awards.

The preseason model continues to use its own dated owner evidence.

Weekly owner ladder updates can resume from the end of the prior season.
After correcting historical matchup results or power ratings, run a full
owner ladder rebuild to refresh the checkpoint. Weekly updates detect
changes to team ownership and awards but do not reread historical games
when the checkpoint matches.

The provisional label lasts for the first ten regular-season and playoff
games combined and does not affect scoring or UFA. The rating detail uses
the same record and award calculations as publication. Only the ranked-week
count is added to each public row. Older rows show Elo and power together.

Team seasons publish only `performanceRating` alongside separate award scores
and ranks. The category-impact writer skips team weeks and seasons. A null
grade records an ungraded period. In-progress weeks retain native statistics
and receive a grade after completion. Season grades and related awards use
completed weeks while native season totals include live results.

The reviewed team publication uses `team-period-grades.ts` and
`team-rating-study.ts` under `scripts/src/domains/ranking`. Its fixed
references do not absorb new observations. Weekly grades use fantasy category
contributions against a common field, independent of the scheduled opponent.
Season grades blend weekly impact (75%) with aggregate production (25%).
Short regular seasons regress toward 50. Championship runs use 70%, 85% and
100% of the standardized score for one, two and three rounds. They have no
aggregate offensive recovery. Consolation games do not earn championship grades.

Power enters each week with a four-week half-life, 95% form and 5% roster
talent. The opening estimate gives equal weight to roster and owner and carries
half a week of weight. Most displayed scores fall between 20 and 80.
Official results control matchup ratings. Category replays are diagnostic.

Matchups store `previewRating` and `performanceRating`. The Toronto league
day begins at 03:00. Existing previews freeze at the start of the week or
on completion. On opening day only, the preceding week's rollover can
reconcile an incomplete game's preview until that previous week has its
final refresh marker. Week 1 has no such exception. Current-week results
never enter the preview. Reopening a game removes its realized grade.
A completed team with zero starts and no grade leaves the game preview-only.

The shared matchup utility derives the combined rating. Weekly schedules,
the matchup strip and home use that order, with owner games pinned on home.
Equal grades use canonical game ID order and unrated games follow a real
zero. Weekly Editions scales official closeness to 0–20 editorial points.
Keep full precision and the team model's upper tail when grading.

Matchup previews measure the expected quality of a game. The preview gives
60% to the mean entering power
percentile, 25% to closeness (100 minus the percentile gap, floored at zero)
and 15% to game importance. The historical replay uses these weights too.
Only the week starting December 28, 2026 retains 55/30/15 because its seven
games were live when the change was published. The new weights
ensure that improving either team raises the preview. In a retrospective
comparison of 2,129 completed games from 2014–15 through Week 13 of 2026–27,
mean absolute error against realized quality fell from 13.87 to 13.77 points.
The same games informed the choice of weights.

The [offline matchup audit](../tools/matchup-audit.mts) replayed 1,921
regular-season games using official scores, rebuilt weekly grades and
entering power. The snapshot lacks dated talent estimates, so the replay
uses the neutral fallback. For 60/25/15, 55/30/15 and 65/20/15 respectively,
mean absolute errors were 13.46, 13.55 and 13.51 across 1,436 games in
seasons ending 2015–2023, then 13.85, 14.04 and 13.80 across 485 games
in 2024–2026. Keep 60/25/15. The alternative's small later gain reversed
in earlier seasons. These seasons overlap the original calibration sample.

Realized quality gives 65% to the mean of the two team-week grades and 35%
to closeness based on the official margin divided by the number of distinct
categories. A tied score earns full closeness credit regardless of the
home-ice tiebreak. Until completion the preview stands alone. The final
rating combines 25% of the published preview with 75% of realized quality.

The six rated awards compare regular-season teams within the same season.
Hart weights production at 85% and standings at 15%. Norris averages the
defense corps' percentile in each active skater category. Vezina weights
weekly goalie category shares at 85% and season category percentiles at
15%. Forfeits earn zero weekly credit. Weekly shares retain full precision.

Jack Adams weights lineup coverage at 55%, bench decisions at 20%,
improvement at 15% and production at 10%. Expected production is halfway
between the opening roster percentile and 50. Rank teams by the difference
between actual production percentile and that expectation. An available
goalie slot is not a bench swap. Equal gains
share credit, including moves between tied ranks. The bench error rate
includes ten opportunities at the league rate to temper small samples.
If a correction leaves a team without starts, the race is withdrawn until
the full cohort can be rated again.

GM of the Year weights adjusted acquisition impact at 56%, draft merit
at 17%, team production at 17% and standings at 10%. For each of F, D
and G, divide total signed regular-season impact from players outside
their team's opening roster by their counted starts across the league.
Subtract half that rate times each acquisition's starts from its signed
impact, then sum by team and rank within the season. A position without
starts contributes nothing. Only the acquiring team's split counts.
A team with no draft picks gets 50 for that component. Award ratings and
ranks describe the race and leave awarded trophies intact. Brophy follows
last place in the regular season.

Daily and full-season aggregation share the team publication adapter.
Nightly jobs update award races from the same cohort as season grades.
Standings refreshes replace the standings credit in Hart and GM scores.
Power rebuild and rollover use the same entering-week calculation.
The legacy runtime supplies diagnostics and eligible periods.

### Rating purpose and comparison contract

Every player, team and franchise stat line must have a performance rating on a
**0–100 scale**, with extrapolated team grades allowed above 100. Its purpose
is to express both how much the complete
stat line contributed to the team's results over its recorded time span and
how good that performance was compared with peer stat lines for the same kind
of time span. Team and franchise ratings assess their combined contribution
and results. Ratings describe recorded performance, not predicted ability.

The rating follows the scope of the stat line:

| Stat-line level                                    | What the rating evaluates                                                                                            | Comparison reference                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Player day                                         | The player's complete daily performance and contribution, with lineup eligibility distinguished from bench potential | Player-day performances across dates, teams and seasons            |
| Player week                                        | The player's combined counted weekly stat line and contribution to that team's matchup                               | Player-week performances across weeks, teams and seasons           |
| Player team/season split                           | The player's complete contribution during the recorded stint with one team                                           | Equivalent player-stint performances across teams and seasons      |
| Player season total                                | The player's combined season performance across all team stints                                                      | Player-season performances across teams and seasons                |
| Player career split                                | The player's accumulated contribution to one franchise over the recorded career scope                                | Equivalent player/franchise career performances                    |
| Player career total                                | The player's complete recorded career contribution across franchises                                                 | Player-career performances across franchises and eras              |
| Team day                                           | The team's combined counted contributions for that day                                                               | Team-day performances across dates, teams, franchises and seasons  |
| Team week                                          | The team's combined counted contributions for that week                                                              | Team-week performances across weeks, teams, franchises and seasons |
| Team season                                        | The team's combined performance over the recorded season                                                             | Team-season performances across teams, franchises and seasons      |
| Other stat-line scopes, including NHL season lines | The complete performance and contribution represented by that row                                                    | Peer performances with equivalent scope and scoring meaning        |

Comparisons must remain meaningful across teams, franchises, dates, weeks and
seasons. Each scope has its own versioned historical reference, shared across
owners and seasons. The same contribution under the same scoring rules and
reference version must receive the same rating regardless of who owns the
player or when the row is viewed. Do not refit the scale to the currently
visible teams, current day, current week or selected season. A daily 90 and a
weekly 90 express equivalent standing in their respective references; they do
not represent equal accumulated contribution or interchangeable workloads.

Evaluate the complete native stat line for its period before assigning the
rating. Pool goalie workload before calculating ratios. Never add or average
daily ratings to create a weekly rating, weekly ratings to create a season
rating, or season ratings to create a career rating. Preserve scoring rules,
lineup counting, goalie qualification and period boundaries when evaluating
contribution. Bench potential must be labelled separately from counted team
contribution.

Every valid played stat line is expected to have rating coverage. A missing
rating on a supported performance is a coverage gap to resolve. Unplayed
placeholders, invalid source statistics and unsupported comparisons must carry
an explicit unavailable/unrated state with a reason; never invent a zero or a
neutral rating to disguise missing evidence. This is the product contract for
all rating producers and displays, including future stat-line scopes. It does
not assert that every historical or separate NHL rating path already meets it.

Expose the rating as `/100` with its period, reference/model version and an
explanation of what counts toward contribution. Keep raw category impact,
replacement-relative hockey value, workload and other explanatory statistics
in their own named units. Those values can explain a rating but must not be
presented as the 0–100 performance rating.

### Current fantasy performance scale

NHL player seasons use today's categories for every year (G, A, P, PPP, SOG,
HIT, BLK, W, GAA and SVP). GSHL days, weeks and seasons use the categories
recorded on that GSHL season. The first two seasons exclude P. Plus/minus,
penalty minutes, saves and shutouts contribute only in seasons that scored
them. Career totals combine signed contributions from the applicable seasons.

The market model compares a player with the same workload at the fringe of
the roster pool. It estimates category supply from both the number of capable
replacements and the chance of getting an event in a spot start. Surplus
hits, blocks and shots above a player's third strongest category edge receive
an additional supply-dependent discount in NHL seasons, GSHL splits, totals
and careers, team ratings and keeper forecasts. Player days and weeks skip
it, because one game or week cannot show a specialist's profile. Waiver availability is estimated
from NHL performance and roster depth. Actual free-agent lists are unavailable.

Frozen replacement profiles and matchup samples live in scripts/src/runtime.
NHL seasons before 2022–23 use retrospective matchup samples, excluding the
evaluated year. Later profiles use earlier matchups. Years after 2025–26
reuse its frozen profile until a new calibration is published. Historical
GSHL rules use their own matchup margins through 2019–20.
`fantasy-market-reference-discrepancies.json` binds the shipped reference hash
to the ten pre-2026 matchups whose frozen official margins differ from their
stat-line replay (nine later corrected in official results and one unresolved
2022–23 week 1 matchup); before publishing a new reference version, run
`scripts/src/commands/ratings/check-fantasy-market-reference.ts` (also enforced
by `npm run ranking-engine:check`).

Team stat-line grades measure fantasy production independent of the scheduled
opponent. Estimate how much the production would help across a frozen sample
of weekly matchups. The actual opponent, live category margins, home advantage
in the scheduled game and final matchup result must never change the grade.
Keep actual wins and losses in the matchup and standings records.

Days and weeks score observed workloads against the distribution of matchup
margins. Weeks pool counted starts and goalie workload before scoring. Player
seasons and playoff runs spread production over a 26-week reference schedule.
Team seasons
combine weekly contributions and aggregate production. Unplayed GSHL lines
are unrated. Team grades use the frozen period-specific curves above.
The signed contribution remains separate from the displayed grade.

Team days use the frozen `gshl-team-day-percentile-v1` scale. The reference
contains 29,367 market team days with counted starts across all seasons and
stages through December 27, 2026. Sort signed category impacts numerically.
For percentile p from 0 through 99, take index floor(p × (N − 1) / 100).
The reference hash covers the sorted array serialized with JSON.stringify.
Interpolate between adjacent thresholds, floor at zero and continue above
99 using the slope from 95 to 99. Round only the final grade to two decimals.
The reference median earns 50. Starts affect the underlying category
calculation and earn no separate volume bonus.

New team days use `gshl-category-impact-v3-team-day-v3-<format>`. Version 3
keeps the version 1 goalie weights and version 2 exceptional scoring credit.
For each enabled scoring category, use the mean absolute weekly matchup
margin in the frozen sample as its threshold. When the adjusted surplus
exceeds it, compare the category's isolated value with the straight line
from zero through its value at the threshold. Restore only the positive
shortfall, at 75% for goals, 50% for assists and points, and 25% for
power-play points. Add this credit to the joint skater simulation before
format normalization. Existing version 1 records retain their stored impact.

After simulating the matchup, average each goalie category's marginal contribution
across every ordering of the enabled goalie categories. Count 75% of wins,
60% of GAA and 60% of save percentage impact, including negative impact.
Historical saves and shutouts retain full value. Player lines, team weeks
and team seasons retain their own scoring. Keep the signed team-day result
in `Rating` and expose it as `categoryImpact` when projecting the grade.

The format suffix identifies the first season ending year of each league
format (2015, 2016, 2017, 2021 or 2025). Apply the latest format to future
seasons until a new one is explicitly calibrated. For each format we froze
the mean of the regular-season medians and the mean of the interquartile
ranges, weighting each completed season through 2025–26 equally. These are
the pre-adjustment market baselines used in the goalie experiment. Subtract
the format median, scale by the reference interquartile range divided by
the format interquartile range, then add the reference median. Convert that
adjusted impact through the common percentile scale. Starting in version 3,
scale only up to one format interquartile range above the median. Add any
excess one for one before converting to a grade. The lower side and versions
1 and 2 retain the full adjustment. Original market-v1
team days keep their original impact and skip the format adjustment.

Use these same thresholds for past, current and future seasons. The season's
scoring rules determine what contributes to impact. Equal adjusted impact earns
the same grade. New results never refit the reference. A within-season
percentile describes where the grade stands that season and can move as games
are played. It must never feed back into the grade or rewrite earlier results.

The stored version gshl-category-impact-v3-market-v1 uses hundredths of an
expected matchup win. Public queries expose the grade and preserve raw impact
as categoryImpact. Older v3 rows retain their historical percentile conversion.
NHL hockey value, salaries and team power remain separate.

For market-version regular-season player totals and team-specific player
splits, the [display scale](../src/lib/utils/domain/gshl-performance-rating.ts)
first divides impact by the share of NHL regular-season games through the
last GSHL regular-season date. The calendar uses the season's ending year.
Unknown seasons and compact facts without a year fall back to 70/82.
A [position-specific adjustment](RATINGS-VALIDATION.md#regular-season-workload-normalization)
then uses counted starts to account for lineup constraints. It only raises
positive impact, and the goalie credit holds from 28 starts. A trade, injury
or benching still limits earned value. No NHL player grade or bench stats
enter the calculation. Compact facts without position or workload use only
the calendar adjustment. Replacement stays at 50 and the signed impact used
in career aggregation is unchanged. Other periods retain their existing scales.

Without a position grade, read a regular-season team split as **stint standing among equivalent stints**.
The comparison uses counted starts with that team. A 90 over five starts
describes an exceptional five-start stint. It does not imply the player
earned a full season of value. The [split anchor](RATINGS-VALIDATION.md#regular-season-split-anchor)
increases with starts until it reaches the full-season scale at 36.
The same impact can therefore earn a lower grade over more starts.
Season totals, including seasons in progress, and compact records without
workload keep the full-season scale.

Stored player weeks, splits, totals and careers carry a `gshl-position-v1`
grade in `performanceRating`. When it is present, readers return it instead of
the display scale above. [Period grades](../scripts/src/domains/ranking/period-grades.ts)
compare a contribution with frozen forward, defense and goalie curves, with
separate curves for playoffs and careers. Replacement is 50, the strong
threshold is 75 and the elite threshold is 90. Goalie wins count for a quarter
of their market value and short relief appearances are scaled down. The raw
`Rating` never changes. The curves in
`scripts/src/runtime/player-period-reference.json` were fitted through 2025 to
market contributions, so changing how those are scored requires new curves.
Refit the day pools and week curves with
`scripts/src/commands/ratings/fit-player-grade-references.ts`.

Played goalie weeks use the `gshl-goalie-week-v2` display grade. The scorer pools
counted weekly production and regresses wins as before. It weights the resulting
impact by the root sum of squared appearance durations relative to 55 minutes,
capped at one. Several relief outings contribute evidence without counting as
a full start simply because their minutes add up to 55. One full start earns
full weight even alongside a brief relief outing. Signed contributions and
grades for days, skaters, splits, totals and NHL seasons keep their own models.

The local refit used 24,287 regular-season and 1,927 playoff player weeks from
the seasons ending in 2021–25. The goalie thresholds were unchanged. In the
held-out season ending in 2026, one of 516 goalie weeks moved by at least a
point. The 22 weeks with every outing under 55 minutes averaged a 0.32-point
decrease. The offline
fitter reads a uniform-impact snapshot via `--source`.

Player days and weeks carry `gshl-category-impact-v3-market-v2` contributions
in the same units. A goalie's starts replace that many of his team's starts,
and replacement covers no more starts than the team normally plays. Extra
starts of the same quality therefore hold or raise a week. Under v1 a goalie's
value peaked at three identical starts and then fell. Team days, team weeks,
splits, totals and careers use their own contribution versions.

Daily grades use `gshl-day-v3`. For goalie appearances under 55 minutes,
scale the distance from 50 by minutes divided by 55 for positive outings.
Below 50 use the midpoint between that multiplier and one. Apply the
multiplier after goalie leverage and round once. A 20-minute outing thus
retains 68.2% of the downside and 36.4% of the upside. Raw impact, win
weight and weekly scoring are unchanged. Readers accept v1, v1-retro and
v2 grades. The daily refresh skips version-only writes for matching v2 rows.

The losers' tournament (`LT`) uses the playoff curves.

The `gshl-category-impact-v3-market-playoff-v1` scale is a fallback for playoff
totals and splits without a position grade. It earns a 90 at 29 hundredths of
an expected win and expects [summed weekly contributions](RATINGS-VALIDATION.md#playoff-run-anchor).
Rebuilds do not publish it. Both versions use the same signed units, so careers
can add them together.

NHL season grades use the `nhl` position curves from the same reference file.
A row with no games, or a goalie who faced no shots, has a null grade.
[Sample status](../src/lib/utils/domain/sample-status.ts) decides who is
ranked: a player needs a quarter of the most games anyone at the position has
played. Smaller samples are provisional. They keep their grade and get no
rank or tier.
Grades for 2013, 2020 and 2021 use weekly rates from the shortened
schedule (48, 70 and 56 of 82 games) and then report 26-week-equivalent impact.
Reducing the week count alone would shrink the season total with it. A season in
progress keeps the full 26 weeks: its grade is the value earned so far, labeled
"Season to date" on player profiles, and is not projected to a full year.

### Legacy ranking runtime

The legacy runtime exposes `rankRows`, `rankPerformance`, and
`getPerformanceGrade`. It supports player day, week, split, total, and NHL rows
plus team day, week, and season rows. Player day/week single-row calls return a
blank result because those ratings require a comparison pool.

Player pools are separated into forwards, defense, and goalies, with controlled
widening for small cohorts. Skater profiles blend category efficiency, support,
breadth, volume, and star impact. Goalie profiles blend efficiency, support,
breadth, and workload. Day/week profiles use retained-range handling for short
samples; aggregate profiles use distribution scoring with capped comparison
pools. Tunable weights and lower-is-better categories belong in `config.js`.

Team ratings are percentile comparisons inside season-scoped pools:

- day rows guard against no-activity results;
- week rows normalize counting categories to comparable games played while
  preserving GAA and save percentage; and
- regular-season totals also derive Hart, Norris, Vezina, Calder, Jack Adams,
  and GM of the Year team ratings. Non-regular-season rows clear those awards.

Its legacy output scale is approximately 0-125 rather than a strict percentage;
it does not satisfy the public performance-rating contract above. Grade
labels, from highest to lowest, are Insanity, Super Elite, Elite, Above Average
Starter, Borderline Starter, Rosterable, Waiver Wire, and No Impact.

The engine computes ratings, not every downstream field. For example,
`PlayerNHL` salary and overall-rating derivation remain outside the engine.

## Player-day category impact profile

An explicit `playerDayImpact` option on the operator ranking adapter selects
the separate `RankingEngine/player-day-impact.js` profile for player days.
The default profile and stored ratings do not change automatically.

The main value measures the expected category points a completed appearance
adds over an unfilled roster appearance. Historical paired team weeks supply
the background: remove one skater or goalie appearance, insert the performance
being rated, and compare category outcomes before and after. Each active league
category awards one point for a win and half for a tie. Counting categories use
their historical margin distributions. Goalie categories use joint weekly
workloads, pooled ratios, historical comparison precision and the target
season's goalie minimum. Negative contributions remain negative.

The reference is frozen before the target week starts. Equal stat lines have
equal main values across owners and across forward/defense positions within
the same scoring rules and reference. Season categories, week length and goalie
minimum can change the value. Missing historical support produces an unavailable
result rather than an invented score. An empty roster day is zero; a populated
performance with missing GP is rejected.

The revised optional `schedule-kernel` context uses league-wide NHL games per
team to weight all earlier backgrounds by opportunity similarity. It borrows
support for unusual calendar durations without scaling stats or integer goalie
appearances. The `week-days` context remains available for comparison. Schedule
exposure is global and cannot depend on a player's owner or NHL team. Historical
schedule caches are retrospective metadata; prospective runs should freeze
schedule context before the week starts.

The raw contribution scale is 100 units per expected category point. Per-category
contributions, historical support and qualification effects accompany the raw
value. `ifStarted` describes the performance; `counted` is zero for bench and
injured-reserve rows. `actualImpact` separately compares the completed owner's
matchup with and without the appearance. These marginal values are not additive
across teammates and are not forecasts of player ability. Existing grade labels
are not calibrated to this scale.

Local experiments compare earlier-season references against later completed
matchups, with season-blocked validation and a separately frozen final season.
They compare the legacy same-date profile and a simple category-margin baseline
on identical supported appearances. Production adoption requires a separate
reviewed recomputation.

The original calendar-length model failed its final confirmation. Subsequent
schedule-exposure revisions use that season diagnostically and do not claim a
fresh untouched confirmation. See the [evaluation record](product/gshl-player-day-category-impact.md)
for results, coverage and limitations.

## Independent NHL Season Value

The app no longer shows this value. Owners see the two hockey ratings in
[player ratings](product/player-ratings.md). These stored values remain until
their fields are retired in a separate production change.

NHL season stat lines expose two separate lenses. `playerNhlStatLines.seasonRating`
is the GSHL category-based season score. The multi-season fantasy
`overallRating` and salary retain their existing meanings.

Ranked `hockeyRating` links identify the reviewed `nhlSeasonValues` row by
source ID, hash and timestamp. Legacy links still validate their copied goal
value. The source owns the goal input and model rank.

The dual-rating reconciliation command verifies the category engine and binds
every existing stat line to a hockey source or an explicit unavailable status.
Small samples, zero-game placeholders and unresolved source conflicts retain
null hockey values. Reviewed identity associations require unique official
statistical evidence; they do not repair player or stat identities. See the
[dual-rating rollout](product/nhl-dual-season-ratings.md) for coverage and limits.

The separate [complete season-stat repair](product/nhl-season-stat-cleanup.md)
rebuilds the official positive-GP population, corrects reviewed identities and
statistics, then replays category scores and associates the unchanged hockey
model. Its operator owns explicit backed-up repairs and duplicate deletion;
ordinary dual-rating reconciliation only associates ratings with existing rows.

The [reviewed overall method](product/nhl-overall-rating.md) defines the current
local season-contribution profile and its selected/rejected changes. It provides
one replacement-relative NHL rating across F/D/G while keeping ability separate.

The production model namespace is `nhl-hockey-overall-reviewed-v1`, governed by
the [fixed production policy](product/nhl-hockey-overall-production-policy.md).
Its signed `seasonValue` measures goals above the same-position reference;
`rank` is global across positions. `seasonRating` and `impactPer60` remain null,
so no percentile becomes a second overall metric. `hockeyOverall` retains
replacement-relative components, separate ability, source coverage, qualification
and depth sensitivities. Publication is additive alongside frozen v1/v3 rows.
The builder and publisher in `scripts/README.md` own calculation and rollout;
source or numerical failures prevent that season's publication. Future seasons
have no fabricated ratings, and ongoing seasons are dated snapshots.

The [October 2026 implementation audit](product/nhl-season-value-v3-implementation-audit.md)
assesses the v3 implementation against the goal of comparing hockey contributions
across playing styles and positions. It distinguishes verified code corrections
from statistical changes that still require independent season validation.
The [iterative review](product/nhl-rating-iterative-review.md) records the
replacement-player target, reconstructed sources and subsequent experiments.
The offline overall preview measures season contribution above a same-position
replacement cohort in common goal units. Its playing-time-depth reference is
explicit and includes sensitivity checks; sustainable ability remains separate.
For the user's single overall NHL rating, accumulated season contribution is
the primary target. Positive values estimate goals contributed above the
same-position replacement reference over the player's actual workload; zero
means reference-level contribution. F, D and G share this goal scale and one
ordering. Position percentiles, fantasy categories and sustainable-ability
scores do not enter that ordering. Low coverage or unsupported reference cohorts
remain explicitly unranked.
#### V2 replacement references (research)

`rankNhlReplacementPreview` accepts an opt-in `stability` input holding the
preceding season's exposures and the current games per team. Without it, the
sealed v1 references are reproduced exactly. V2 makes three changes:

- A skater is dropped from a reference cohort if they were a certain regular in
  it last season and still have regular per-game usage over fewer games. This is
  an absence proxy, not injury data. Goalies are not screened, because per-game
  minutes cannot separate an injury from a demotion.
- Each strength family needs 1,000 reference minutes. A thinner family adds
  same-position players nearest the cutoff, and is withheld if that would use
  over half of the family's minutes. Individual and saving references also need
  1,000 minutes, but are withheld rather than deepened.
- A player in a reference pool is compared with that pool excluding themselves.

On 2019–20 through 2025–26, v2 kept the same number of ranked players at default
depth. It fixes empty-net precision (106–294 minutes become about 1,000) but not
goalie dominance: default goalie saving references are identical to v1, 15 of
the 2024–25 top 20 are still goalies, and that season's largest goalie depth
swing is still 20.7 goals. That asymmetry comes from unshrunk goalie saving.
Early-season snapshots generally cannot meet the floors and are withheld. V2 is
not published and does not change the sealed production policy.

The [shot-context](product/nhl-shot-context-experiment.md) and
[shared-cohort impact](product/nhl-impact-cohort-experiment.md) experiments define
candidate changes and evaluation criteria before second-season results are
inspected. They do not alter the default rating or authorize publication.
The [retrospective cross-fit protocol](product/nhl-retrospective-crossfit-proposal.md)
separately estimates same-season chance quality without fitting a game's own
outcomes. Its labels must never enter claimed chronological validation. The
[goalie credit review](product/nhl-goalie-holistic-credit-review.md) documents
remaining limits on measuring rebound control and puck handling.

### Game-level v3 candidate

V3 is a separate game-level model, implemented in `nhl-adjusted-impact.ts`,
`nhl-shot-quality.ts` and `nhl-game-season-value.ts` under `scripts/src/runtime/`.
Use the collect, reconcile and v3 preview commands in `scripts/README.md`.
It has no GSHL categories or salary inputs. The version-aware production publisher
stores it separately from v1, with component coverage, signed ability values,
sampling ranges and warnings. Publication requires verified complete-season
artifacts and passing review gates; production coverage is tracked per season.

Supporting API data is fetched for calculation. Rebuild and rollout commands use
a temporary shared source workspace by default, removed on completion or reported
failure. A reusable source cache requires an explicit `--cache` path. Existing
snapshots are preserved. Production retains the rating and calculated breakdown,
with version/provenance and coverage diagnostics, rather than raw API responses.
New local game audits retain compact publication evidence: game identity, coverage,
issues and minimal penalty-shot identities/results. They omit source player-stat
arrays, reconstructed lineups and full event payloads. This retention policy does
not change score calculations or qualification rules.

The data adapter joins by official game and player IDs. NHL game reports establish
played rosters and exposure; official shifts reconstruct changing lineups.
Official time-on-ice reports provide a fallback when the shift API is empty or
its reconstruction fails verification. An alternative must fully verify or
increase verified process exposure without losing individually attributed shots.
Both sources are retained, and attempted/accepted replacements appear in
`shiftReviews`. A partial replacement does not become fully verified. Report
game/date/side and team/jersey/name joins must agree with the official roster.
Original empty API snapshots are retained, and the report source is identified
on each reconstructed game. Shots must match official event time, shooter,
strength and goalie for lineup attribution. When the lineup conflicts, a shot
can still contribute individual finishing/saving if official shooter, team and
goalie identities verify. Duplicate shifts cannot duplicate exposure.
Full-game model fitting requires at least 98% shot and clock coverage,
every official goal attributed, and each player's reconstructed TOI within the
greater of 30 seconds or 3% of the game report. Unknown shift participants block
full verification. Goalie goals allowed must reconcile exactly. Smaller differences in
shot-on-goal classification/exposure are reported in both game and goalie audits;
official game-report shots supply goalie shrinkage exposure. Source errors remain
visible in `game-audit.json`.

Season ratings include every successfully loaded game. Uncertain shot intervals,
unknown shift participants and intervals involving players with conflicting TOI
are omitted from process credit; verified individual events and other intervals
remain usable. An unresolved shot at a stoppage invalidates the ending interval,
not the following shift. `includedGames`, `verifiedGames` and component coverage
separate participation from full reconstruction. No missing lineup value is
extrapolated or assigned to guessed teammates.

The default probability source is the independent `nhl-event-xg-v1` model fitted
to official unblocked shots. It uses location, angle, shot type, recent shot/rush
indicators, manpower and empty-net state. Missing coordinates or event context
remain missing. This simple model is not MoneyPuck's model; its probabilities
must never be labeled recovered MoneyPuck xG. The optional provider mode requires
matching MoneyPuck shot probabilities and retains MoneyPuck attribution.
Penalty shots are excluded from ordinary xG training. Their own baseline is
`nhl-penalty-shot-v1`: NHL penalty-shot goals/attempts from the preceding five
seasons of the same game type, with Jeffreys smoothing `(goals + 0.5)/(attempts + 1)`.
The bounded paginated source is hash-cached; current-season outcomes do not fit
this baseline. Reports retain its sample size, standard error and source hash.

Official penalty-shot awards and situation codes identify attempts, including
`failed-shot-attempt` events. Shooter finishing receives actual goals minus the
baseline probability; goalie saving receives the opposite. The player drawing
the award receives the expected chance value, and the offender loses it when
those identities are present. Unidentified award participants are not guessed.
These terms use existing finishing/saving/penalty components exactly once, with
no ordinary lineup xG or clock exposure assigned to the attempt. Shootouts remain
excluded. Held-out goal prediction adds the known penalty-shot opportunity's
expected value to both models; it does not use the attempt's result as a predictor.

Adjusted impact fits exposure-weighted ridge regression to chance production
per 60 minutes. Each interval includes attacking players, defending opponents,
exact manpower/goalie state, home ice, score state and faceoff zone. Offensive
and defensive player effects are fitted separately for even strength, power play,
penalty killing and empty-net play. Exact state baselines distinguish 3v3, 4v4,
5v3 and other supported configurations. Ridge reduces unstable individual credit
when players share most of their ice time; it does not eliminate confounding.
Identical design rows are pooled by exposure and expected goals before fitting;
this preserves the ridge solution while reducing repeated numerical work.

The separate `nhl-performance-v3-preview` calculation in
`scripts/src/runtime/nhl-performance-rating.ts` explores a performance-led
ordering without replacing published v3 values or ranks. Its operator entry
point is `preview-nhl-performance.ts`. It consumes saved calculated ratings,
not underlying API metrics. Performance per game is `abilityPer60 * minutes /
(60 * games)`, preserving actual workload and existing component shrinkage.
Within each F/D/G pool, the median and median absolute deviation establish a
robust rate scale; an arctangent maps that scale to a bounded score around 50.
This preserves rate differences that a rank-only percentile would compress.

Sample weight follows `3x² - 2x³`, where x is the smaller of games-based and
minutes-based exposure relative to the full-sample target, capped at one.
Targets are 65 equivalent games for skaters and 45 for goalies, with reference
minutes per game of 15 F / 18 D / 50 G. Exposure scales to actual team season
length relative to 82 games; unequal team schedules require individual lengths.
Both the bounded performance score and actual accumulated `seasonValue`
(independently normalized with its position median/MAD and bounded transform)
receive this sample moderation. A separate smooth curve controls their blend:
for skaters, performance receives 20% through 55 equivalent games, rising to 90%
at 68 games; accumulated contribution receives the remainder. Between those
endpoints use `t = clamp((effectiveGames - 55) / 13, 0, 1)` and
`performanceWeight = 0.20 + 0.70 * (3t² - 2t³)`. Effective games are limited by
the same workload evidence as sample weight. Goalies use a separate 35-to-45
equivalent-game transition. There is no additional attendance bonus: the
accumulated contribution component rewards positive volume and penalizes
negative contribution. Availability remains a diagnostic column only.
These are explicit preview policy choices, not fitted reliability probabilities.
At sufficient ice time, skater sample weight is 93.63% at 55 games, 98.32% at 60,
and 100% from 65 onward. This reliability adjustment is separate from the
overall-to-performance blend, which finishes transitioning at 68. A ten-game
skater cannot exceed 55 even with extreme
rate and volume scores. Provisional and
incomplete inputs receive no official performance rating/rank. Production
adoption requires separate review; this preview is not a new validated model.

The published v3 outputs have distinct interpretations:

- `seasonValue`: adjusted chance impact over verified TOI, plus actual goals
  above expected and event penalty value. Goalies receive expected goals minus
  goals allowed, their own finishing and penalty value. Actual finishing/saving
  is not shrunk in this season contribution measure; adjusted process effects
  are regularized.
- `observedValue`: equal-share, context-adjusted on-ice accounting, plus actual
  finishing and penalties. It is retained as a descriptive comparison, not an
  isolated individual effect.
- `abilityPer60`: adjusted process plus independently shrunk finishing, penalties
  and goalie saving, divided by verified minutes. Initial shrinkage comes from
  prior-season v2 calibration and is not newly validated predictive talent.

Penalty events match reciprocal participants before other coincidental
minors/majors, ignore misconduct, distinguish
two-minute/double-minor/major duration, and avoid blaming bench-penalty servers.
Their expected cost uses the change in manpower scoring rates; minor exposure
allows for early termination by a goal, while majors keep their full duration.
Missing manpower is not assumed to be 5-on-5. An extra attacker is removed when
restoring normal goalie deployment for the penalty calculation. Same-whistle
assessments start from the first recorded manpower state so later updated event
codes do not count a penalty twice. Regular-season overtime penalties can add an
opposing skater at 3-on-3 or 3-on-4. Their expected duration is capped at the
scheduled remaining overtime clock, with either team's goal ending exposure;
the actual eventual game-ending goal time is not used to price the event.
Assessments after a decisive final horn or an already-recorded overtime winner
receive no future ice-time cost. A tied regulation horn is not treated as final.
Queued penalties, multiple residual assessments to one player, missing context
and unsupported strength states remain explicitly unpriced.
This is an expected event cost, not a full penalty-clock counterfactual.

Missing official season exposure still makes a season incomplete. With official
exposure present, partial component values remain visible rather than null.
Qualification requires 95% to 103% exposure coverage, at least 95% individual
shot coverage, no missing individual goals, and 200 skater or 300 goalie minutes.
Revision `2026-10-18-reviewed-process-and-penalties` also requires fitted offensive and
defensive coefficients for each credited skater/situation family. An absent
coefficient is unknown rather than a measured zero: those minutes receive no
process value or coverage, while verified finishing and penalty events remain.
An explicitly fitted zero is supported. Duplicate game inputs and non-finite or
negative shrinkage priors are rejected. Older stored revisions remain readable;
new calculations carry the new revision and require fresh publication evidence.
Skaters also need at least 95% usable process minutes; goalies' saving values do
not require unrelated skater lineups. Estimates below these thresholds are
provisional. Official played minutes supply ability-rate denominators so omitted
intervals cannot inflate per-minute ability. Zero-shot goalies have unknown saving
ability. Only qualified players receive ranks and 0-100 percentiles within F/D/G.
`componentCoverage` reports official minutes, process minutes, individual shots
and missing goals separately. Missing minutes are not extrapolated.
Two hundred whole-game bootstrap draws over all included games produce conditional value/rank sampling
ranges. Equal resampled values use the same competition rank, matching the
published ranking convention. These hold fitted coefficients fixed and omit model uncertainty; they
are not calibrated total confidence intervals.

Validation groups games by date. Shot-model tuning uses the first 40% of dates
for training and the next 20% for selection, then freezes before the impact
model's validation/test blocks. Impact regularization is selected on the next
20%, with the final 20% untouched until evaluation. Only afterward is the impact
model refitted to the season. Held-out goal and xG differential error are compared
with a situation-only baseline. Score/zone predictors are neutralized during
that evaluation; actual lineups and manpower remain known, so this is not a
pregame forecasting test. Shot Brier error and calibration bins are also saved.

The review gate requires a complete download, matching official season
appearances/minutes and player identities, at least 98% verified process ice time
and 98% verified individual shot attempts,
converged fits, at least 100 supported test games covering 95% of the eligible
test block, improvements in both held-out goal and xG errors, and a shot model
better than a constant-rate baseline with total test expected goals within 10%
of actual goals. These are explicit minimum review policies, not statistical
significance or production
approval. Short playoff seasons may fail the sample threshold by design.
The `verified-components-v1` admission policy measures retained evidence rather
than counting every partially verified game as entirely missing. Full-game
verification remains required for fitting and held-out evaluation, and player
coverage/qualification rules remain unchanged. Frozen reports using the earlier
95%-of-games gate retain their original evidence and values. The publisher
recomputes component coverage from each new report's game audit.

An explicitly reviewed single-season publication can retain calculated values
as provisional when process coverage is at least 95% and individual shot
coverage is at least 98%, but process coverage or held-out impact improvement
fails the normal admission policy. Complete downloads, official exposure and
identity reconciliation, provenance, convergence, shot-model validation and
held-out sample requirements still apply. The publisher records the review
reason, failed checks and coverage in every player's warnings and includes the
review in the source hash. Every result is provisional; official season ranks,
ability ranks, percentiles and sampling rank intervals are withheld. Original
calculation artifacts and failed gate results remain unchanged. This path does
not represent a passed season validation or change normal publication defaults.

The public game cache is hash-verified, and reports record canonical input,
prior, shot-file and per-game source hashes for deterministic offline replay.
Reconciliation separately identifies missing/extra appearances and per-game TOI
conflicts. Removing a confirmed false appearance repairs derived provider totals;
missing advanced events still require reconstruction. Neither NHL play-by-play
nor these models measure all passing, positioning, screening, leadership or
causal team value. Shootouts are excluded from the event model. Do not call the
output WAR or a complete measure of hockey value.

#### 2024-25 local evaluation, September 30, 2026

The completed regular-season run covers all 1,312 games and reconciles official
season appearances and minutes for all 1,023 players. The report fallback
recovers 57 games missing from the shift API; 1,277 games pass reconstruction
checks. The other 35 remain quarantined. There are 682 qualified ratings,
211 provisional estimates and 130 incomplete player seasons. Forty-one penalty
events remain unpriced rather than receiving guessed values.

The untouched test block contains 265 games beginning March 13, 2025:

| Test measure                              | Adjusted model | Situation-only baseline |
| ----------------------------------------- | -------------: | ----------------------: |
| Expected-goal differential MSE            |         1.3727 |                  1.6274 |
| Actual-goal differential MSE              |         7.0529 |                  7.3125 |
| Non-shootout decision accuracy, 243 games |          67.9% |                   69.5% |

Differential errors improve by 15.6% and 3.5%; winner classification does not
improve. These comparisons condition on observed deployment. The NHL shot model
has test Brier error 0.0610 versus 0.0669 for a constant, with 1,649 expected goals
versus 1,685 actual goals across 23,356 shots. All fitted models converge and the
minimum local review gate passes. This is one season's evidence, not a claim of
universal superiority or comprehensive individual causality.
An offline replay using the saved models reconstructs all 1,312 games and
reproduces all 1,023 player outputs and source hashes exactly. That check does
not refit the models.

The separate historical reconciliation examines 177 flagged player seasons.
Official boxscores confirm 116 false provider appearance records, removed from
derived totals. A second official report resolves five omitted zero-time clocks.
There are still 215 missing player-game records and 99 TOI conflicts queued for
advanced reconstruction; one provider file, David Ayres in 2019-20, is unavailable.
Appearance repair does not mean those historical expected-goal values have been
recovered. The available 176 ledgers replay identically offline.

Local evidence is under `.local-data/nhl-rating/value-v3-2024-final-20260930/`
and `.local-data/nhl-rating/v3-game-reconciliation-final.json`. Credit NHL public
data and **MoneyPuck.com**: the latter supplies the historical v2 shrinkage
calibration used by the ability estimate. Production remains on v1; a complete
historical v3 rebuild and broader season validation have not been performed.

#### Subsequent correctness and source review

The next audit passes correct overtime penalty deployment and remaining time,
missing manpower, pulled-goalie normalization, same-whistle double counting,
reciprocal penalty attribution, sequential assessments and tied bootstrap ranks.
These are rules/data corrections, not weights chosen to make familiar players
rank higher. Overtime treatment follows [NHL Rule 84](https://media.nhl.com/site/asset/public/ext/2023-24/2023-24Rulebook.pdf).
The collector obtained alternate official reports for all 35 quarantined games;
20 pass the unchanged reconstruction gates using those reports. Verified games
increase to 1,297 of 1,312. The other 15 remain excluded.
Qualified player seasons increase from 682 to 783, provisional estimates from
211 to 222, and incomplete seasons fall from 130 to 18. All 1,023 canonical
player-season appearances and minutes still reconcile.

The repaired evaluation block contains 272 games (249 non-shootout decisions).
Adjusted xG differential MSE is 1.3651 versus 1.5988 for the situation baseline;
goal differential MSE is 6.9411 versus 7.1742. These are 14.6% and 3.2% reductions.
Decision accuracy remains lower, 67.9% versus 70.3%. The block now includes seven
more verified games, so its aggregate errors are not a paired comparison against
the previous 265-game result. The local review gates pass and the selected ridge
penalty remains 4. Updated artifacts are under
`.local-data/nhl-rating/value-v3-2024-reviewed-20260930/`; the final penalty/rank
pass reuses the repaired fitted models and checks every selected game-source hash.
The final offline pass verifies those hashes and season exposure, then reproduces
all 1,023 current player outputs identically on repeated calculation. Forty
penalty events remain explicitly unpriced, including sequential assessments that
the previous implementation could mistake for concurrent manpower losses.
Verification passed 26 focused NHL tests, the 25 shared ranking-engine checks,
scoped TypeScript checks, formatting and `git diff --check`. No full application
build or frontend architecture check was run; this change does not touch the
frontend. Production and historical v3 recomputation remain unchanged.

The remaining failures include penalty-shot attribution and conflicts between
official event and shift records. A score-summary cross-check on game 2024020181
agrees with the event's strength and does not independently resolve its shift
conflict. Do not resolve these by relaxing TOI/goal checks or selecting the source
that produces a preferred ranking. A dedicated penalty-shot model and complete
penalty-clock counterfactual remain research work. Public event data still do not
measure all passing, off-puck positioning, screening or leadership.

Further statistical changes require evidence beyond this already inspected
season: fresh season validation, calibration of the ability estimate and model
uncertainty. Reusing the existing date partitions checks regressions after
correctness repairs; it is not new independent evidence of superiority. The audit
stops at this boundary rather than asserting that no future improvement is possible.

#### Inclusive games and penalty shots

Historical NHL event feeds can omit `homeTeamDefendingSide`. The source adapter
recovers rink direction from official team-relative offensive/defensive zones
and coordinates separately for each period, requiring at least three observations
and 90% agreement for period-wide orientation. Without that consensus, only
unambiguous offensive/defensive-zone coordinates are usable; neutral-zone
direction is not guessed. Explicit NHL defending-side fields take precedence.
Reports record the number of shot inputs using each orientation source. A full
2024-25 comparison found all 112,207 shot-model inputs unchanged across all 1,312
games, so this historical compatibility repair preserves the published inputs.
The collector also compares penalty-shot classifications against official
per-game totals. When API flags are missing, an explicit NHL play-by-play report
label must match a unique existing event by period, clock, shot result and
verified roster identity. Supplements retain both source hashes and never add
a second shot. Confirmed GP=1 rows with zero ice time remain appearances;
unplayed backup goalies in ordinary boxscores do not become appearances.
Penalty-shot classification requires an explicit award or a verified official
report label. A manpower code alone is insufficient: some ordinary shots at the
end of overtime carry `1010`. Those events remain ordinary shots, with the same
lineup/individual verification rules as other events. Per-game and season-level
penalty-shot totals still must reconcile before publication.
An explicitly zero-duration shift row with a blank end clock contributes no ice
time. Missing clocks on positive or unknown durations still fail parsing;
official player exposure and game coverage checks remain mandatory.
Individual time-on-ice reconciliation uses the union of each player's observed
shift clocks, before excluding impossible combined lineups. Otherwise, removing
one bad lineup interval can falsely make a goalie's otherwise correct game-long
shift disagree with official minutes and discard sound intervals elsewhere.
Impossible lineups and genuine individual clock conflicts remain excluded;
coverage and predictive admission thresholds are unchanged.

Historical official TOI reports can reset or misprint the elapsed end clock at
the period horn. The adapter repairs that endpoint only when the start clock,
duration and both remaining-clock fields agree exactly. It also recovers an
omitted full-period goalie interval when the official period TOI and strength
totals each account for every second. An omitted final skater shift requires
one explicit open API shift, no overlap with the reported shifts, and an exact
reconciliation to the official period and strength totals. A corrupt interval
elsewhere in the report does not discard an independently verified full-period
goalie total: that fallback retains the API shifts and adds only entirely
absent goalie periods. Ambiguous gaps stay excluded. Derived report caches are
versioned and keyed by the API shift input
hash so these repairs cannot silently reuse an older projection.

The subsequent inclusive revision replaces the whole-game exclusions described
in the historical snapshots above. In 2024-25 all 1,312 games contribute usable
components; 1,302 meet full-game model-fitting checks. The remaining games retain
verified individual shots and unaffected lineup intervals, with explicit coverage.
No minimum coverage threshold is waived to label uncertain components complete.

The penalty-shot baseline uses 59 goals in 208 prior-season attempts from 2019-20
through 2023-24, giving a smoothed scoring probability of 0.284689. The current
season includes `failed-shot-attempt` events as unsuccessful attempts, not shots
on goal. Those events are absent from ordinary xG training and consume no modeled
ice time. Shooter, goalie, offender and award-recipient attribution stays separate;
an unidentified award recipient leaves that expected chance unassigned.

The new output distinguishes a missing season from a partial estimate. A player
whose official season is covered receives the sum of usable components even if
one interval is unresolved; insufficient component coverage prevents a qualified
rank and is shown as provisional. Low playing time also remains provisional.
The subsequent production rollout adds this revision as a separate v3 record for
each player-season; it preserves v1 and the GSHL stat-line ratings. Historical
seasons must complete reconstruction and verification before they are published.

The final 2024-25 recalculation produces 793 qualified and 230 provisional player
seasons, with no incomplete season values, recovering the 18 previously incomplete
players. All 32 penalty-shot attempts and seven goals match the official NHL
season report for every shooter; one award recipient remains unidentified. The
audit preserves 789 seconds without trusted process attribution across the season
instead of inventing lineup value. Individual shot attribution is complete.
The final refit reproduces the ordinary shot and impact models and selected source
hashes from the preceding inclusive run. The local verification artifact is
`.local-data/nhl-rating/value-v3-2024-inclusive-final-20260930/verification.json`.
Validation passed 33 focused NHL tests, 25 shared ranking tests, scoped strict
TypeScript checking and formatting checks. No application build was run.

### Season-level v2 and frozen v1

The season-level local model is `scripts/src/runtime/nhl-season-value-v2.ts`.
Use the v2 preview command in `scripts/README.md` for NHL plus MoneyPuck expected-goal
inputs, explicit penalty counts, situational contributions, historical shrinkage
calibration, and source coverage checks. See the
[v2 methodology and historical evaluation](product/nhl-season-value-v2.md).
V2 is a conservative contribution estimate above average, not GAR/WAR or isolated
causal impact. It exports both observed and shrunk values, a literal per-60 rate,
positional percentiles, and context sensitivity. Its units and report contract
differ from v1; the v1 publisher deliberately cannot import it. Production still
holds v1 until a separately authorized migration.

The following describes the frozen v1 baseline:

`scripts/src/runtime/nhl-season-rating.ts` owns a separate, pure NHL model and
its versioned configuration. It accepts full NHL season populations identified
by NHL player id, with regular season and playoffs evaluated independently.
It has no GSHL category, roster, salary, draft, or power dependencies. The operator
preview saves local results only. The separate publisher persists verified results
in `nhlSeasonValues`, linked to the database season and, where available, the
canonical player via NHL ID. It preserves the existing GSHL fields. Each record
retains the model version, core/EDGE profile, source timestamp and snapshot hash.
See `scripts/README.md` for the command.

Version `nhl-season-value-v1` is a transparent statistical index with provisional
policy weights, not a fitted GAR/WAR model or a claim of causal player impact.
The [13-season quality audit](product/nhl-season-value-quality-audit.md) found
material shortcomings in defensive attribution, special-team influence, goalie
shot-quality adjustment and the workload reference. Reproducibility and import
verification do not establish validity as holistic player value. Treat stored
v1 results as a descriptive baseline pending a validated successor.
Compare forwards, defensemen and goalies within their own pools; equal displayed
percentiles across positions do not establish equal hockey value.

Core skater inputs and weights:

| Component                   | Forwards | Defense | Measurement                                                                |
| --------------------------- | -------: | ------: | -------------------------------------------------------------------------- |
| 5-on-5 scoring              |      40% |     25% | `(goals + 0.8 × primary assists + 0.3 × secondary assists) / minutes × 60` |
| 5-on-5 territory            |      35% |     45% | On-ice minus off-ice shot-attempt share                                    |
| Even-strength defense proxy |      10% |     20% | Negative on-ice goals against per 60                                       |
| Discipline                  |      15% |     10% | Net minor penalties drawn per 60                                           |

Power-play scoring uses the same goal/assist formula. Penalty killing uses
negative on-ice goals against per 60. Each special-team component has a 0.2
coefficient and accumulates through its actual deployment minutes; players do
not earn a bonus merely for being assigned a role. Scoring, territory, and the
defense proxy accumulate through 5-on-5 minutes; discipline uses total minutes.

Each metric is standardized against qualified players at the same position,
capped at ±3 standard deviations, and shrunk toward average by
`exposure / (exposure + prior)`. Priors are 300 minutes for ordinary skater
components, 100 minutes for special teams, and 600 shots for goalies. Core
goalie performance is save percentage; wins and goal support are not inputs.

Component value is `weight × adjustedZ × componentMinutes / 1000`.
Season Value is the sum plus `0.5 × totalMinutes / 1000`. That offset defines an
explicit below-average reference, not a measured replacement-player baseline.
Below-reference performance can produce negative season value. Impact per 60
is a 0–100 display index: `50 + 15 × componentValueSum / (totalMinutes / 1000)`,
clamped to the display range. It measures effectiveness per minute, not literal
goals per 60. Season Rating is the within-position percentile of Season Value;
ties share a midpoint percentile and competition rank.

Qualified players have at least 200 minutes (skaters) or 300 minutes (goalies).
Metric baselines require at least five qualified peers, plus 30 deployment
minutes for special teams or 300 shots for goalie metrics. Smaller player samples
get provisional estimates without official ranks or percentiles. Insufficient
peer pools or missing required data produce incomplete results with named
missing components. Zero special-team deployment contributes zero; it is not
treated as missing. Rates with no league variance contribute zero standardized
impact. Players with zero games or minutes are excluded.

The optional `edge` profile reserves 10% of skater base weights for high-danger
shots per 60, reducing the other base weights proportionally. Goalies use saves
above the season's pooled save-rate baseline for each shot-location group,
divided by shots faced. High, mid, long, and remaining locations partition the
shots without double counting. This is coarse location adjustment, not xG or
goals saved above expected. Profile and source timestamp accompany every report;
missing tracking data never silently falls back to core.

NHL Stats reports supply seconds, which the adapter converts to minutes. Reports
are joined by NHL id; traded-player season totals stay one row. Input snapshots
and the full configuration allow deterministic offline replay. API requests are
season/game-type bounded, paginated, throttled and retried; malformed pages,
duplicate identities and mixed seasons fail rather than generate partial ranks.

Limitations: even-strength defense is not strictly 5-on-5; team system, deployment,
teammates and goaltending still influence on-ice results. Relative shot share is
not a full teammate/opponent adjustment. The model uses neither age nor previous
seasons, and makes no claim to measure leadership or off-puck skill completely.
EDGE has shorter historical coverage. Before promotion beyond preview, evaluate
multiple seasons, missingness, weight sensitivity and stability; do not calibrate
weights solely to make a familiar leaderboard.

## Draft player projections

The available-player table uses a local calibration of the keeper grade. The
grade already reflects category production, age, workload and eligibility.
Only the prior grade and position enter a forecast. No current injury feed or
explicit future contract premium is included.

For each five-point grade from 30 through 90, historical open picks receive
linearly decreasing weight out to ten grade points. Forecasts interpolate
between nondecreasing estimates and clamp at the endpoints. Fewer than ten
weighted positional observations at the interpolated grade usually suppress
the result. Above the last supported goalie grade, the pooled impact and OVR
remain available with at least ten weighted league observations. Goalie starts
stay at the interpolated point where positional support drops to ten. The
replay reports these sparse goalie forecasts separately from paired results.
A missing season total contributes zero. The player report compares the same
held-out picks by year, position and contract era.

- Projected impact uses the league-wide mean at each grade. Draft OVR
  interpolates its percentile among historical signed regular-season outcomes.
- Projected starts use separate forward, defence and goalie means.
- Draft Value subtracts final-round impact by position, stabilized with 16
  observations at the league final-round mean. This is a draft-depth proxy.
- Rank and auto-draft keep the existing composite. Reconstructed grades cannot
  establish the accuracy of a new external blend without frozen rankings.

## Individual pick grades

Each open selection earns a grade from the full regular-season cohort.
The four inputs use tie-aware percentiles. Draft day gets 20%, realized
surplus 40%, total signed impact 25% and signed impact retained by the drafting
team 15%. Missing totals and splits count as zero. Signings stay outside the
pool. Team scoring uses the same historical expectations and frozen board.

The first pre-draft reminder in the final 15 minutes freezes active, uncontracted
players and excludes reserved players. A ranking snapshot keyed by season and
scheduled start stores composite rank, projected impact and a class multiplier.
A changed start invalidates the old key. The day component averages the
percentile of open slot minus board rank and the percentile of projected impact
minus expected impact. Each signal needs two observations. If neither is
available, divide the remaining weighted sum by 0.8. Never reconstruct a
draft-day board from results or current player ratings.

Expected impact uses remaining open picks divided by draft size. The benchmark
fits only earlier completed seasons. Starting with two prior contract-era
drafts, it averages the pooled and contract-era power curves. Future drafts
reuse the most recent fit until recalibration. The frozen class multiplier
takes half the relative difference between projected and historical production
at rated ranks in the opening decile. It requires at least two projections and
coverage of half the decile. Without a board it defaults to one. This adjustment
and the draft-day weights have no historical frozen-board validation.

The local replay records components per selection and summarizes coverage and
movement. The first season has no earlier benchmark. A version 2 team snapshot
stores individual and draft-day grades alongside the original score. The team
history view validates that version against the original mean. Version 3 adds
the team breakdown described below. Older snapshots retain their original
display until republished.

## Pick outcomes and class strength

The player-independent impact forecast fits a power curve to remaining open
draft share, including the current slot. It uses 2,643 regular-season outcomes
through 2026. The table reports empirical 10th and 90th percentiles and the rate
of league-wide top-decile outcomes within each tenth of open draft depth.
These are historical frequencies. They do not incorporate the current class.
In 11 chronological folds the band covered 78.1% of 2,367 picks. RMSE fell
from 29.56 to 29.05 versus the linear benchmark. In the contract era RMSE
changed from 30.21 to 30.19 and mean absolute error rose from 21.83 to 21.99.

Class strength divides total simulated trade points by historical points for an
equal-sized draft and multiplies by 100. It includes completed slots. The
largest remaining drop compares adjacent open slots only. Keeper odds average
the chance of a subsequent signing across simulated choices at an open slot,
conditional on a rated selection. Missing pool depth suppresses these estimates.
The historical impact curve does not change trade currency or Calder scoring.
Class strength and signing assumptions have no frozen historical pool backtest.

## Offline draft replay

The [local replay](../scripts/README.md#offline-draft-replay) evaluates
completed drafts only. The dataset retains the official slot and the ordinal
among open picks. Archived Calder scores and ranks are comparison values.
Replayed merit uses the shared regular-season calculator. Signings are excluded.
An absent total or team split contributes zero under that calculator and is
flagged separately. Duplicate observations, unresolved slots, incompatible
impact versions and empty outcome tables stop the run.

Each validation fold fits a linear relationship between remaining open draft
share and signed impact using only drafts whose seasons ended before the target
draft, falling back to season start when the draft date is unknown. The first
eligible season supplies training data only. This benchmark conditions on the
observed open draft order. It measures outcomes in impact units, not trade points.
Team expected capital sums those predictions. Surplus subtracts that sum from
total impact. The report separates production, retained impact, draft size,
rank changes and prior-season grade correlations without introducing new weights.

Bias is predicted minus actual. Error summaries pool eligible selections and
include a separate result excluding missing totals. Workload and retention
are retrospective diagnostics and cannot establish injuries or trades.
Reconstructed prior NHL grades are proxies. Only timestamped forecasts enter
the matched prediction comparison. No replay publishes scores or recipients.

## Draft history and comparisons

A version 4 snapshot adds a compact review to each team's existing publication.
Opening capital sums expected impact for the team's open slots. Capital rating
is its percentile among drafting teams, and the draft-day grade averages
available frozen day grades. Immediately after the last pick and before season
start, the completed draft board can show these two grades using one indexed
lookup of the pre-draft snapshot. The live class-strength index remains in the
pick value chart. No realized scores enter the pre-season recap.

The redraft rank orders all open selections by signed regular-season impact,
with equal production sharing a rank. Open slot excludes signings. Above slot
subtracts expected impact. A steal requires positive surplus and a surplus
percentile over 50. A bust requires the reverse. The score is twice the distance
from the median percentile. An 80 therefore marks the outer tenth of the
distribution. Forecast difference subtracts frozen projected impact from
actual impact. The difference can reflect injuries, usage or model error.

Keeper yield counts unambiguous drafted contracts for the same owner and player
starting in the calendar year the draft season ends. The display sums committed
contract years and annual salary times term. Renewals, duplicate records and
missing terms are excluded. This measures contractual commitments only.

The owner's career capital efficiency averages completed, verified efficiency
scores with three neutral drafts at 50, matching the existing career prior.
The original owner standings and Calder methodology are unchanged. The
comparison table reports available capital by draft year. Legacy reviews omit
unavailable fields until a new snapshot is published.

## Draft expectations and Calder

Draft history reports surplus in regular-season performance grade points.
Picks use graded selections from the same season, ordered by draft slot.
The monotone window fit below requires three grades and two teams, and
its radius is capped at half the remaining sample. Signings use the
historical salary curve calibrated to position grades at the opening salary.
Raw impact never enters either comparison. Surplus does not affect Calder publication.

Legacy draft slot expectations use the historical regular-season quality curve in
`RankingEngine/config.js` (`draftSlot`). The browser calibration JSON is generated
by `node tools/sync-draft-slot.mjs`; `--check` verifies it without writing.
Browser/runtime parity is exercised by the draft-slot-curve tests.

Expected rating is `41.73092969231692 + 45.19453675621042 × remaining slot share`,
where remaining slot share is `(last non-signing slot - slot + 1) / last non-signing slot`.
It is a fixed retrospective benchmark fitted to eight recorded drafts, rather
than a scale stretched between each season's strongest and weakest selections.
See [the research](product/draft-slot-quality-curve.md) for coverage and validation.

### Partial-season draft ratings

Every publication uses one progress fraction for the league. Divide the lowest
published regular-season team day count by scheduled regular-season game days.
Cap that fraction at the share of the schedule elapsed before today's league day,
prorating the current week by calendar days. Weeks without game-day counts use
their calendar length. Playoff weeks do not contribute. An ended season uses the
full scale. Without a usable active schedule or any signed impact from drafted
players, keep the outcome grades pending.

Before 25% progress, publish only capital and available draft-day grades.
Calder is unranked and the GM draft component receives 50. From 25% onward,
multiply full-season slot expectations, projected impact and pick variance by
progress for outcome comparisons. Keep original expectations for draft capital
and frozen board decisions. Move pick scores and the four Calder components
from 50 toward their observed values in proportion to progress. For example,
a raw 80 at half-season publishes as 65. The threshold and linear adjustment
are policy choices pending validation on archived partial seasons.

Version 5 snapshots store progress alongside the review. They withhold steal
and bust labels until the final regular-season publication, which uses the
existing full-season formula and snapshot format. Changes to GM credit use
only the difference from the previously published draft contribution.

### Team draft rating

Compute all eligible teams together using open regular-season selections.
A team without selections is unranked and receives neutral draft credit in the
GM race. With no preceding draft to fit, the original mean remains in effect.
Otherwise the Calder score uses four components.

- **Capital efficiency (40%)** compares total impact above slot expectations
  divided by the square root of summed historical pick variances plus two
  average pick variances. Estimate variance by tenth of open draft depth
  using only earlier completed seasons.
- **Production (30%)** sums all signed regular-season impact from the class,
  including production after a trade.
- **Decisions (20%)** uses the frozen draft-day grade. When position and
  projections exist, average it with the league percentile of projected impact
  above the best remaining alternative at the chosen position (F, D or G).
  The position is a proxy for roster need. A reverse pass restores selected
  players to the pool. Missing decisions and two prior picks contribute 50
  each to the team mean. If the entire draft lacks decision data, the other
  weights become 50%, 37.5% and 12.5%.
- **Depth (10%)** measures the fraction of picks above expectation, adding
  one hit and one miss to stabilize small drafts.

Efficiency, production and depth use midrank percentiles among drafting
teams. The two-pick adjustment is a modeling choice. The historical replay
compares formula changes separately from archived rankings. Calder ranks use
unrounded scores, then higher capital efficiency, production and depth in
order. Exact ties use ascending team ID. Teams
without a score stay unranked. Signings are excluded. Known unused
players have zero production. Contested picks need a unique opening match.

Regular-season publication stores the four components and pick results in the
draft merit snapshot (version 3 or newer). The review checks pick identities
and recomputes the published team score from the components. Earlier snapshots
use their original mean check. Seasons without snapshots retain the legacy replay.
Commissioner corrections that affect merit refresh the season's Calder race,
the 17% draft credit in an existing GM race and both rankings together.
Publication checks the regular-season rows against the season's team IDs.
It requires unique, consistently versioned totals and splits and one resolved
player per open slot. Missing individual production still counts as zero.
The draft-only backfill checks the reviewed source and outputs inside each
season transaction. Recorded trophy recipients remain independent.

**Draft release order.** Ship the Convex schema, indexes and functions before
the frontend. The new client requires `draftContracts`, `draftReport` and the
`detailOnly` option on `ownerDraftHistory`. Older clients omit that option
and still receive the season list and default selection. If a rollback is
needed, revert the frontend first and keep the compatible backend available
while newer clients are open. Check a default owner review and an explicit
season review across the transition. Historical regrading is a separate
[operator workflow](../scripts/README.md#ratingsrebuild-team).

For legacy scores, average total impact over the pick and up to one
league round of eligible selections on either side. Pool adjacent increases
using isotonic regression so later picks never face a higher expectation.
The benchmark describes a draft after observing its outcomes. In a replay
of the 12 completed seasons ending in 2015–2026, omitting each selection's
impact from all windows when predicting it, mean season RMSE fell from
28.98 to 28.84 impact units. The same drafts informed model selection.

Career rankings use the unrounded adjusted score. The table rounds scores
for display. Duplicate team results invalidate that draft for comparisons.

Recalculating Calder scores/ranks does not rewrite recorded award recipients.
When award reassignment is requested, the focused
`scripts/src/commands/awards/reconcile-calder-winners.ts` operator reconciles
Calder winners and nominees to those rankings and verifies all award records.

## Entering-week power

`TeamWeekStatLine.powerRating` and `powerRk` describe a team entering the week.
Week N results may affect Week N+1 but must never rewrite Week N's snapshot.
Only active and completed weeks receive power rows.

Before opening week, a daily refresh caches the active fantasy season's
projection from current team assignments. A cold read can compute it until
the first refresh. During opening week a saved forecast can bridge the gap
until the first entering ranks are published. No fictional week is created.
Power publication updates a compact season snapshot in the same transaction.
Older seasons can still read existing team-week rows until seeded. Dated NHL
grade observations are stored separately on new writes and rejoined only for
authenticated replay. Existing embedded observations remain readable.

Historical replay uses opening-day roster snapshots,
falling back to completed draft selections; it never uses today's player team
assignments to reconstruct an old season.

The pure preseason model lives in `scripts/src/runtime/preseason-projection.ts`.
It projects category rates from the preceding three NHL seasons, regresses small
samples toward position-group rates, and models availability and eligible daily
lineups using the target season's roster slots. Goalie ratios use total shots
and minutes; goalie category strength includes the risk of missing the weekly
appearance minimum. Unproven players receive conservative position priors rather
than disappearing from the roster average. Only the selected season's configured
categories count, including plus/minus when configured.

Through 2026-27 the opening projection receives half a week of prior weight. After N played weeks its share is `0.5 / (N + 0.5)`. Byes add no observations. The preseason preview and entering-week scores share the fixed percentile display curve.

See [the preseason evaluation](product/preseason-power-projections.md) for
historical comparison, current coverage, assumptions, and limitations.

The preseason standings prior now blends roster strength and a shrunk owner
regular-season record. Owner history covers the prior four seasons and follows
the person across franchises. See [objectives and evaluation](product/power-ranking-objectives.md)
for the opening forecast's formula, retrospective evidence and ownership-data
limits. That report describes the earlier in-season policy.

Completed-week form carries 95% of the in-season composite. Projected roster
category strength carries the remaining 5%. The legacy engine still computes
Elo and GM diagnostics internally. Weekly publications omit those inputs.
The owner ladder is independent of weekly power. Owner history already informs
the opening forecast.

The Current Roster badge shows the selected season's NHL overall, falling back to
the preceding season for players without a grade. Badge colours use overall rank
across the combined NHL player pool, counting each player once. Tied grades share
a rank and missing grades show a dash.

### Weekly roster talent

The draft board, newsroom and weekly power use a shared talent scale.
The league mean is 50 and each population standard deviation is worth
25 points, bounded to 0-100. Live rosters weight overall grades by lineup
slot before comparing teams league-wide. Weekly projections weight those
grades by simulated appearances. Only the displayed score is bounded.

`weekly-roster-overall-v1` uses published NHL player-season overall ratings. The
latest full player-day roster snapshot on or before the week's start supplies
membership, positional eligibility and IR status; completed draft picks are
the fallback before snapshots exist. Departed players are never unioned into a
new snapshot. Every rostered player remains represented, with conservative
position priors and explicit coverage counts for unproven players.

The shared preseason player projection supplies rates and availability from the
preceding three NHL seasons, with small-sample shrinkage and stale-history
workload reduction. Finalized current-season player-day appearances strictly
before the week starts update those rates, including bench appearances. Owner history and actual matchup results do not enter this calculation. Traded
player appearances are deduplicated by player/date. Current evidence has a
28-day half-life and 20 prior appearances of rate shrinkage. Availability uses
ten prior NHL opportunities; only a played appearance or verified missed-game
flag counts as an opportunity, never an off day. Current IR/IR+ slots contribute
no projected appearances; this is an availability assumption, not a medical forecast.

A deterministic 512-sample daily lineup allocation enforces the season's active
slots and multi-position eligibility on a typical 3.2-game NHL week. Player-keyed
stratified draws keep existing player opportunities unchanged when depth is added.
Players with higher NHL overalls have first claim on eligible lineup slots.
Each projected active appearance contributes the player's overall to team talent.
Use the newest current-season grade observed by the power calculation before the week,
falling back to the preceding season's overall. Weekly snapshots retain the league-wide pool of dated
opening grades and the latest observations during the week so a later nightly NHL refresh can replay the opening and seed the next week. Historical weeks
without a surviving current-season observation use the preceding season.
A missing grade contributes zero. A roster with no grades receives no talent score. Goalie ratios pool projected saves/shots and goals/minutes;
the seven-day appearance distribution supplies goalie-minimum qualification risk.

Projected categories are compared with neutral team weeks from the preceding
three seasons, with counting categories normalized to seven days. A smoothed
empirical comparison supplies category-point estimates; goalie estimates are
discounted by qualification probability. The smoothing width is 0.35 historical
standard deviations, with floors of one count, 0.1 GAA and 0.005 save percentage.
When a category lacks history, its comparison uses the projected current league,
explicitly marked as a fallback. Category points are diagnostics. Total appearance-weighted overall is standardized
across teams with at least one rated player; `powerTalent = 50 + 25 * Z`, with a bounded 0–100 UI display. Older
unversioned snapshots retain their original display conversion, and changes across
talent model versions are hidden.

A missing roster snapshot with no draft fallback is unrated (`talentRating: null`)
and supplies no talent adjustment. Such teams are excluded from the talent
standardization pool; missing membership is never treated as a known weak roster.

`powerTalentModel` and `powerTalentDetails` retain category forecasts and point
estimates, roster size, unproven/IR counts, snapshot date, comparison source,
appearance projections and goalie qualification. The displayed overall and the category projection are distinct.
The weekly 5% adjustment uses standardized expected category points. A team
without membership evidence is excluded from that comparison and receives a
neutral adjustment. A standalone replay fills missing whole weeks from the
same checksum-verified local archive used by aggregation, when available.
The operator warns when both roster and draft evidence are missing.

These are explicit modeling policies, not fitted reliability estimates or
calibrated win probabilities. Tests cover prospective cutoffs, bench depth,
positions, IR, goalie pooling, missing evidence, trades and deterministic replay.
No new held-out historical predictive validation is claimed. Daily independence,
imperfect historical roster coverage, unobserved free-agent appearances and the
additive lineup objective remain limitations. Actual upcoming schedule volume is
deliberately excluded. No production recomputation accompanies this change;
previously published entering-week snapshots remain unchanged.

### Adaptive early weeks

In every season, regular-season Weeks 2 through 15 use a linear taper.
Set fade = (16 - week) / 14. Opening evidence contributes 0.5 + 0.5 × fade
weeks, starting at one week and reaching the standard half-week in Week 16.
For n completed team weeks, multiply the distance of the grade from 50 by
1 + fade × (sqrt(n / (n + 4)) - 1). Teams without a completed
week keep the opening grade. Rank and matchup strength use the adjusted
grade and percentile. The underlying composite retains the pre-confidence
index. Week 1, Week 16 onward and playoffs use the original calculation.
See the [adaptive replay](product/power-replay.md#adaptive-early-season-experiment).

### Published model and offline evaluation

The shared team-power utility owns the profile, the grade curve and tie-aware ranks. The operator publishes these before advancing the GM ladder. The old composite and matchup scorer run only in diagnostic fixtures. Preseason and weekly roster projections share slot matching and goalie qualification.

The [chronological replay](product/power-replay.md) compares the current profile with alternatives using the same calculation and cached entering evidence.

### Completed-week form

The operator averages unrounded weekly impact with a four-week half-life. The current week never contributes to its own entering forecast. A dated opening roster takes precedence over an older projection. Published historical projections preserve their original observation cutoff.

## Offensive and defensive NHL value

The game-level NHL model credits an estimated goal prevented equally to an
estimated goal created. Each player's process contribution is
`(offensive xG/60 - defensive xGA/60) * verified minutes / 60`, calculated
separately for even strength, power plays, penalty killing, and empty-net play.
Both player coefficient families use the same ridge penalty. Positive defensive
value means fewer expected goals conceded. This applies to forwards as well as
defensemen; position is not a proxy for playing style.

New calculations retain `offensiveProcess` and `defensiveProcess` alongside
`adjustedProcess`. The two signed components must reconcile with the aggregate
within four-decimal rounding. Historical records may omit both. Finishing,
penalties and goalie saving remain separate; defensive skaters do not receive
credit for their goalie's saves. There is no extra multiplier for hits, blocks,
defensive reputation, or a low offensive score. Position-relative display ranks
are not interchangeable with absolute goal contributions.

The local `audit-nhl-defense.ts` command reconstructs these components from saved
fitted coefficients and each player's strength-state exposure. It exports CSV
and JSON without API or database access. The October 2026 review reconciled
11,885 skater-seasons across all 13 saved seasons. This is a mathematical audit,
not proof that the model has captured every defensive skill.

Held-out impact evaluation now also reports mean squared error for each team's
xG and goals, averaged over both teams. Differential errors alone can hide equal
errors on both sides. Fixed-model ablations remove offensive or defensive player
coefficients independently, showing whether each family helps prediction. These
diagnostics do not change parameter selection or publication gates. They are
conditional on observed deployment, not causal experiments or prospective game
forecasts. Check them before adopting a recalibration.

The 2024-25 review reconstructed cached official games with the saved, frozen
shot model, retained the previously selected ridge penalty of 4, fit 1,029
verified games before March 13, and evaluated 273 later games. Mean team xG
squared error was 0.66730 with the full model, 0.69447 without defensive player
effects, and 0.76681 without offensive effects. Removing defense increased
error; retaining it reduced error by 3.9% against that ablation. Mean team goal
squared error improved from 3.34265 to 3.31387 (0.9%). These are descriptive
results for one season, without a significance claim. They support retaining
defensive impact, not inflating it until its distribution matches offense.
The full model's winner accuracy was 68%, versus 70% for the situation-only
baseline; improvements in squared error did not improve every diagnostic.
The refreshed reconstruction is not a byte-for-byte replay of the older report.

Unit fixtures verify matched offensive and defensive signals receive equal
fitted credit and equal season/ability value. Remaining measurement limitations
include correlated teammates, incomplete off-puck tracking, and deployment
context such as penalty-expiry carryover. Equal goal units do not imply equal
estimation uncertainty or equal score distributions. The existing 55-to-68-game
performance blend is unchanged. Breakdown/schema changes require deployment
before publishing new reports; this review does not modify production scores.

## Category-based fantasy forecast experiment

`scripts/src/runtime/fantasy-category-forecast.ts` is an isolated, pure prototype;
it does not feed the production ranking engine or salary curve. Separate F/D/G
models forecast each of the next three seasons. Ridge models estimate games
played and exposure-weighted production per appearance, then combine them into
category totals. Features use up to four calendar years of category rates,
workload, power-play minutes, history coverage and target-year age. Standardized
features and coefficients use training rows only; ridge regularization is fixed
at 0.02 on mean weighted loss. No tuning selects weights from test outcomes.

Points are derived from goals plus assists. Goalie GAA uses goals against/minutes;
save percentage uses independently recorded saves/shots. Official GA need not
equal shots minus saves. Term rates pool denominators. Forecasts
enforce nonnegative totals, games no greater than 82, goals no greater than shots,
PPP no greater than points, wins no greater than appearances and saves no greater
than shots faced. The appearance/rate decomposition is an approximation, not a
joint distribution over health, role and production.

At each historical origin, train only on targets already complete, requiring
three distinct target seasons and at least 100 training examples. Compare with
last-season categories and a four-year recency-weighted category baseline
(1, 0.78, 0.59, 0.43); these are not the exact production overall-rating formula.
Every player who appeared at origin is retained. Absence from a verified complete
future NHL population becomes zero production, including retirement; it is not
silently dropped. Incoming prospects without NHL history are outside this model.

Normalize counting totals to 82-game team schedules using the independently
verified historical team-exposure audit, weighting traded players' schedules by
appearances. Exclude 2019-20 and 2020-21 target seasons from primary fitting and
evaluation, while permitting their normalized historical inputs once completed.
Evaluate individual horizons and average annual production over complete two/
three-year terms. No-appearance goalie outcomes count for wins/GP; GAA/SVP are
undefined and excluded from rate errors. Each metric uses an identical paired
cohort across methods; undefined predictions/outcomes are excluded jointly and
counted explicitly. Workload errors still include these players. Publish all-player and established-player
results (40 skater or 15 goalie equivalent appearances at origin), by category,
position, horizon and origin fold, with RMSE, MAE, bias and correlations.

Sources are retrospective corrected snapshots, not archives captured at signing.
Birthdate is the only feature taken from the newly fetched aggregate bios report;
future aggregate statistics/current teams never enter features. NHL API result
ceilings require split season ranges, with exact identity/GP/population checks.
Temporary fresh API inputs are removed after preparation; existing snapshots are
preserved and production receives no source metrics or predictions.

This experiment does not yet add NHL impact-model components, explicit injury or
future roster information, calibrated uncertainty, weekly matchup simulation,
replacement value or a scalar salary rating. Overlapping contracts and repeated
players make observations dependent. Chronological testing measures incremental
category accuracy, not independent significance or validated salary improvements.

The October 2026 run verified 13,159 player-seasons, evaluated 17,550 player/
origin/horizon forecasts and 7,406 complete player/origin/term windows (each with
three methods), and generated 3,114 projections for 1,038 players over 2026-27,
2027-28 and 2028-29. Complete-term tests cover four signing origins (2020 through 2023) for two-year terms and three origins (2020 through 2022) for three-year
terms; the longer history supplies training, not thirteen independent test years.

For established players, reductions in RMSE versus weighted category history are:

| Category               | Two-year annual average | Three-year annual average |
| ---------------------- | ----------------------: | ------------------------: |
| Forward points         |                   16.1% |                     17.6% |
| Defense points         |                   14.6% |                     17.3% |
| Forward shots          |                   17.8% |                     19.9% |
| Defense shots          |                   20.8% |                     25.6% |
| Goalie wins            |                   18.8% |                     23.9% |
| Goalie GAA             |                    4.2% |                      5.8% |
| Goalie save percentage |               **-2.6%** |                 **-2.7%** |

All seven skater categories improve in aggregate for both terms, with improvements
in every origin/category combination except one two-year defense hits fold.
Goalie save percentage worsens in all four two-year folds and two of three
three-year folds. Do not promote the whole goalie model on wins improvement.
That initial experiment did not compare the production talent formula or NHL
impact features; the subsequent comparison below addresses those questions.

### Contract-rating comparison and chronological calibration

The second experiment replays the current `PlayerNHL` RankingEngine on original
official season totals, then calls the unchanged production talent-history and
age-adjustment functions. Those three pure functions are now exported from
`player-rating-backfill.ts`; their bodies and production behavior are unchanged.
These are formula replays, not historical database salary quotes. Compare the
result with the average of future NHL fantasy season ratings over the contract;
NHL departures receive zero future value. This target measures available fantasy
production, not actual owner lineups or matchup category wins.

Three predefined variants were evaluated: the original category forecast, direct
future skater totals/direct goalie rate fitting, and that direct model with NHL
offense, defense, finishing, saving, penalty and shrunk ability inputs. The direct
skater model generally worsened category accuracy and ranking; the tested NHL
enrichment recovered some accuracy but did not beat the original category model.
They remain experimental options, not production changes. This does not rule out
other ways of incorporating NHL information. Goalie starts in projected engine
scores hold the origin's starts/appearance ratio constant.

`contract-rating-calibration.ts` corrects score levels using only forecasts whose
target season is complete by the prediction origin. It fits position/horizon/
method-specific positive linear corrections, requiring 100 observations and two
prior origin years. A fixed 50-observation identity prior limits early changes;
without enough history the original score is used. All baselines receive the
same calibration opportunity. No future outcome can change an earlier correction.
Two- and three-year candidate ratings equally average all calibrated annual
forecasts, requiring all three years to produce both term options.

Established-player contract-average rating RMSE:

| Position / term | Current talent formula | Calibrated current formula | Calibrated category forecast |
| --------------- | ---------------------: | -------------------------: | ---------------------------: |
| F / 2 years     |                  18.48 |                      18.00 |                        16.10 |
| F / 3 years     |                  19.47 |                      18.85 |                        16.83 |
| D / 2 years     |                  17.54 |                      16.88 |                        15.22 |
| D / 3 years     |                  18.47 |                      17.71 |                        15.46 |
| G / 2 years     |                  22.06 |                      20.75 |                        20.31 |
| G / 3 years     |                  21.77 |                      20.50 |                        19.34 |

Against the equally calibrated current formula, the candidate improves RMSE by
10.5–10.7% F, 9.8–12.7% D and 2.1–5.7% G. It improves every tested skater
contract-origin fold, two of four two-year goalie folds and all three three-year
goalie folds. Three-year rank correlations versus the uncalibrated current talent
formula are 0.712→0.775 F, 0.754→0.809 D and 0.420→0.570 G. Calibration itself
slightly reduces pooled rank correlations versus the uncalibrated category model
while improving score errors; do not describe it as improving every metric.

The local preview covers 1,038 current players, with annual estimates for 2026-27
through 2028-29, two/three-year scores and separate position ranks. It does not
set a new salary curve or establish cross-position replacement value. Retrospective
corrected sources, forecast/actual cohort differences, prior examination of the
test seasons, overlapping contracts and modest goalie samples limit the claims.
These are research candidates, not production salary replacements or untouched
prospective validation. No database source metrics, salaries or ratings are written.

### Isolated NHL inputs and goalie save-rate follow-up

A follow-up held the stronger appearance-times-rate model fixed and tested NHL
impact inputs and historical goalie save percentage separately and together.
It reused the same 13,159 player-seasons, chronological cutoffs, zero-value
departures and equally calibrated baselines. The original candidate reproduced
exactly. These seasons have already informed research; this is additional
development evidence, not an untouched test or proof of a globally optimal model.

Established-player contract-average rating RMSE versus the preceding calibrated
category candidate (lower is better):

| Position / term | Previous candidate | Follow-up candidate | Error reduction | Better origin folds |
| --------------- | -----------------: | ------------------: | --------------: | ------------------: |
| F / 2 years     |              16.10 |               15.93 |            1.1% |                 4/4 |
| F / 3 years     |              16.83 |               16.55 |            1.7% |                 3/3 |
| D / 2 years     |              15.22 |               14.93 |            1.9% |                 3/4 |
| D / 3 years     |              15.46 |               15.06 |            2.6% |                 2/3 |
| G / 2 years     |              20.31 |               19.61 |            3.5% |                 4/4 |
| G / 3 years     |              19.34 |               18.53 |            4.2% |                 3/3 |

Skater rows use `rate-impact+calibrated`; goalie rows use
`historical-save-rate+calibrated`. These are position-specific recommendations
from separate tested variants, not a new deployed combined salary formula.
Three-year rank correlations also improve: F 0.775 to 0.782, D 0.809 to 0.823,
G 0.570 to 0.587. Defenseman point forecasts improve 1.0–1.6%, blocks about 2.7%,
and hits about 1.5%. Thus NHL impact is useful as an input to fantasy-category
forecasts; this does not award salary points directly for non-fantasy defense.

The goalie variant replaces predicted SV/SA with four-calendar-season recency-
and shot-weighted history, retaining learned GP, wins, minutes, shots and goals
against. It improves save-percentage RMSE by 2.6–2.7% on the identical comparison
cohort. Goalie NHL impact inputs worsen both overall calibrated error and rank
correlation; combining them with historical save percentage is weaker than the
save-rate change alone. Keep their workload model free of those added inputs.

The isolated experiment exports all alternatives, chronological training and
calibration audits, per-origin results, an interactive report and optional
method-specific player previews. Four two-year and three three-year origin
folds, especially the modest goalie sample, do not establish prospective
reliability. Replacement value, cross-position salary allocation, actual weekly
category wins and players without NHL history remain separate validation needs.
No production salary or rating changes are made by these research commands.

### Regular-season-end cutoff and workload calibration research

Signing salaries forecast the upcoming two or three seasons immediately after
the final NHL regular-season game. Inputs stop at that completed regular season:
no playoff results, later transactions, or realized future teammates/ice time.
Future age is known from birthdate; future usage is a forecast. Historical
calculation cutoffs include only target seasons completed by the origin. Existing
retrospectively corrected inputs are not archived signing-day API snapshots, so
these tests do not establish exact publication-time data availability. A live
publication workflow still needs final-game completeness and a frozen version.

Further offline experiments compare the strongest position-specific candidate
with a monotone calibration curve, a chronological blend with current talent,
and separate calibration for origin-season workload groups. The existing groups
are 40 schedule-adjusted appearances for skaters and 15 for goalies; the lower
group includes injured veterans and late call-ups, not only rookies. Group fits
require 100 matured examples from two origin years; otherwise the whole-position
calibration is retained. Group choice never uses future appearances.

The useful signal is in lower-workload forwards: two-year rating RMSE falls
12.04 to 11.57 (870 observations), and three-year RMSE 12.55 to 12.08 (667).
Mean overprediction falls from 1.72 to 0.21 rating points over two years and from
1.62 to 0.53 over three years. Across all forwards, rating error improves about
1%, with rank correlation improving from 0.773 to 0.781 over two years and
0.761 to 0.768 over three. Established-forward score changes are small.

This is a candidate for improving limited-workload forward pricing, not a
universal workload penalty. Defensemen show no consistent error improvement;
goalie results are mixed and the split increases underprediction in the smaller
workload group. Hard group boundaries and injured-veteran versus newcomer
differences need validation before adoption. The curved correction generally
worsens rating error. Blending current talent slightly reduces error but weakens
forward/goalie rank correlation, so it is not selected as a general replacement.
These experiments do not change the recommended production formula or prices.

### Development and usage feature experiment

The next experiment tests two fixed feature additions against the position-specific
best: reliability-weighted changes from the preceding season, then interactions
between category rates, origin workload and age. Trend reliability uses
GP/(GP+20) from both observed seasons and is zero without a preceding season.
Age interactions distinguish under-25 and over-30 target-season ages, known from
birthdate, rather than presuming any future roster or deployment. All forecasts
retain chronological fitting and the regular-season-end information boundary.

Simple trend features do not reliably improve the final rating. Age/usage
interactions help lower-workload forwards substantially after applying the same
workload calibration to both alternatives:

| Contract | Lower-workload F observations | Previous best RMSE | Age/usage RMSE | Reduction |
| -------- | ----------------------------: | -----------------: | -------------: | --------: |
| 2 years  |                           870 |              11.57 |          10.90 |      5.8% |
| 3 years  |                           667 |              12.08 |          11.08 |      8.3% |

The lower-workload group is fewer than 40 schedule-adjusted origin-season games.
The improvement holds in all four two-year and all three three-year starting
seasons. Mean bias moves from +0.21 to -0.30 over two years and +0.53 to -0.16
over three. However, established-forward RMSE worsens about 0.7%; adding these
features universally is not recommended. The targeted recommendation is a
post-evaluation subgroup finding, not an independently validated model-selection
rule. It still mixes injured veterans, newcomers and marginal NHL players.

Defenseman improvements are small/mixed: established three-year RMSE improves
0.4%, but the complete two-year defenseman pool worsens 0.3%. Goalie rating RMSE
worsens about 2–3%. Preserve the preceding goalie model. The reports retain all
alternatives, with and without forward workload calibration; the unchanged raw
baseline reproduces the earlier experiment exactly. Historical reconstruction,
repeated players and previously examined seasons limit prospective claims.
No production formula or salary publication changes are made.

### Positional salary value and historical matchup validation

The positional research layer uses modeled **matchup wins above a replacement
at the same position**, instead of comparing independently calibrated F/D/G
rating scales directly. It is experimental and does not feed salary publication.
No fixed positional salary allocation has passed the validation in this study.

The October 1, 2026 audit read 73,951 retained player-week rows across twelve
seasons (2014–15 through 2025–26), reconciling 1,914 regular-season matchups.
2013–14 has NHL history but no retained GSHL weekly history. Seven completed
2025–26 matchups lack matching weekly data and are excluded from simulation
contexts; their recorded outcomes remain usable for prediction evaluation.
Team/player totals reconcile on the remaining data. Goalie totals blanked by
the appearance minimum are intentional forfeits, not missing NHL production:
the audit reconstructs their underlying saves, shots, goals and minutes from
player rows. The audit reports exclusions rather than silently filling them.

Current-format contexts use all ten scoring categories, pooled goalie ratios,
the two-active-appearance minimum and neutral half-credit for tied category
totals. Goals and assists also affect points. A deterministic rotating player
donor is removed from each historical lineup; candidate and replacement
projections are substituted into the same contexts. A Poisson appearance model
integrates qualification risk instead of treating two expected appearances as
guaranteed qualification. Historical opponent category combinations remain
intact. Within-game scoring/save variance and future lineup optimization are
not modeled, so estimated win gains are not causal estimates.

Replacement depth uses non-IR ownership exposure normalized to fifteen roster
spots (7F/3D/1G plus four bench spots; UTIL treated as F), with 9F/4D/2G and
8F/4D/3G alternatives. Baseline replacement is a band just beyond the owned
depth in each positional ranking. Salary premium shares are measured **above
the $1m floor**, not as shares of the keeper cap or total salary pool. The
prototype applies the existing rank-to-dollar curve and floors nonpositive
replacement value at $1m; that is an experimental pricing assumption.

| Latest forecast scenario      | F premium share | D premium share | G premium share |
| ----------------------------- | --------------: | --------------: | --------------: |
| Observed ownership depth      |           67.8% |           21.5% |           10.8% |
| Two-goalie roster benchmark   |           55.0% |           25.1% |           19.9% |
| Three-goalie roster benchmark |           51.5% |           29.5% |           19.0% |

These are sensitivity results, not recommended weights. Changing replacement
depth has a large effect on goalie prices. A separate exact three-position
Shapley decomposition equalizes each excluded position group between opponents
and averages marginal outcome changes across all six position orderings.
Across 769 decisive current-rule matchups in 2021–22 through 2025–26, that
descriptive decomposition attributes 44.6% to F, 26.5% to D and 28.8% to G.
It measures realized results under a specified counterfactual, not predictable
contract value. Older seasons are re-scored under today's rules for sensitivity;
their original category and roster formats must not be treated as equivalent.

Historical prediction tests freeze individual inputs to preceding NHL seasons
and fit probability calibration only on earlier GSHL seasons. Evaluation uses
either opening draft rosters or the preceding week's largest non-IR ownership
exposures, capped at fifteen players. The latter is a proxy for known roster
membership, not exact end-of-week ownership. Neither enters the individual
season-end forecast as a future feature. Unknown prospects have zero excess
value in both candidate and raw-rating baseline. Historical NHL totals and
ratings are retrospective reconstructions, not archived signing-day quotes.

Later evaluation covers 485 matchups from 2023–24 through 2025–26. With opening
rosters, the existing rating's Brier error is 0.24913 versus 0.25539 for the
observed-depth simulation. With prior-week rosters, these are 0.25004 and
0.24889 respectively; winner accuracy falls from 56.9% to 56.3%. The modest
probability improvement reverses in 2024–25. Positive, regularized positional
scarcity weights also fail to improve the later evaluation (0.25258 Brier with
prior-week rosters). The home-only probability benchmark scores 0.24771, better
than both rating approaches on this later block. That further argues against
promoting the positional candidate from these results.

No candidate is promoted on this evidence. Three repeatedly examined later
seasons with dependent teams and weeks are not an untouched test set. Historical
validation uses the existing three-year category projection as a common input,
not a full replay of the latest development/usage forecasting candidate.
Latest salary scenarios use that newer candidate, so transferring validation
between them remains unproven. Two-/three-year contract-level matchup value,
schedule/lineup effects and uncertainty must be validated before publication.
Research outputs retain all scenarios, exclusions and failed alternatives.

### Single annual salary: next-season priority

Signing policy clarification: calculate one annual salary immediately after the
regular season; owners may use that price for any one-, two- or three-year term.
Separate two-/three-year prices from the earlier research are superseded.
Contract-length averages remain diagnostic measures, not alternative quotes.

The current research pricing step weights projected replacement-relative value
70% next season, 20% year two and 10% year three, then ranks all positions together
and applies the existing salary anchors and $50k rounding. Nonpositive blended
value retains the experimental $1m floor. Term length changes total commitment,
not annual salary. All three forecast years are required; a missing horizon is
an error, not permission to redistribute its weight. No extra age multiplier is
applied after forecasting.

70/20/10 is a transparent policy choice reflecting the league's stated emphasis,
not an empirically unique optimum. On the same 3,192 complete three-year player
windows, next-season rank correlation improves from 0.7837 with equal weights
to 0.7965, while three-year correlation remains 0.8004 versus 0.8001. An 80/15/5
blend yields 0.7982 and 0.7989; next-season-only yields 0.7996 and 0.7952. These
small tradeoffs and repeated historical observations do not establish precise
optimal percentages. The output retains every tested blend by position.

Changing weights does not fix the identified older-forward forecast weakness:
the revised local snapshot prices Crosby at $4m and Ovechkin at $1m using the
unchanged category forecasts. The veteran correction below addresses part of
that weakness. This
workflow writes local previews only; production publication is unchanged.

### Sustained-production veteran forecast candidate

`veteran-forecast.ts` learns counting-stat retention from comparable older
forwards, using only outcomes completed by each forecast origin. Eligibility
requires at least 40 games in each of the last two seasons. Correction strength
ramps from age 32 to 35 and from sustained 0.6 to 1.0 points per game, using the
lower of the two seasons' scoring rates. There are no named-player exceptions.
Comparables are weighted by age, workload and sustained production; each
historical player's combined influence is capped at one observation. Sparse
samples retain the baseline. Shrinkage limits the correction, and departures
remain zero-production outcomes rather than disappearing from training.

The local evaluator applies the preferred retention variant to year one only.
Years two and three retain the original forecast because longer-horizon
category results were mixed. Defensemen and goalies are unchanged. Salary
weights remain 70/20/10, including the existing experimental pricing floor.

Across 34 stronger-eligibility next-season observations from 11 players in five
origin seasons, points RMSE falls from 17.24 to 15.75 (8.7%) and games-played
RMSE improves 1.8%. All seven skater-category errors improve in this cohort.
Points error also improves when Crosby and Ovechkin are excluded from evaluation
rows; this is not a leave-player-out training test. Repeated players, a small
cohort and candidate selection on these years limit the strength of the result.
On 485 later GSHL matchups, selected-model Brier slightly worsens: opening
0.241595 to 0.242053 and prior-week 0.237626 to 0.237691. This supports a targeted
veteran production correction, not a claim of improved overall matchup accuracy.

In the local 2025–26 season-end snapshot, Crosby's next-season points forecast
rises from 54.2 to 59.2 and his annual salary from $4m to $4.15m. Ovechkin rises
from 39.2 to 42.1 points and rank 252 to 238, but remains $1m because his blended
replacement-relative value remains negative. These are research previews,
not published production salaries.

The subsequent `retention-supported` candidate reduces the shrinkage prior
from 12 to 3 player-equivalents while preserving the original production gate,
minimum sample requirements and per-player influence cap. The exported forecast
metadata now prefers this stronger year-one correction. It interpolates toward
the empirical retention estimate, never beyond it. An alternative that also
increased eligibility strength (`retention-strong`) worsened every reported
error measure in the broader eligible cohort relative to conservative retention
and was not selected.

Supported retention reduces points RMSE to 15.37 in the 34-observation cohort
(10.9% below the unadjusted model, versus 8.7% for conservative retention), and
from 17.61 to 17.49 across all 72 eligible observations. Goals, assists, shots
and blocks also improve in the stronger-production cohort versus conservative
retention; games, power-play points and hits slightly worsen. Later-origin
points error improves only marginally and other categories are mixed. These
are exploratory comparisons on previously examined seasons, not an untouched
validation set. Years two and three and the dollar pricing floor remain fixed.
The next-season points estimates become 61.2 for Crosby and 43.4 for Ovechkin.
The full valuation replay moves Crosby to rank 161 and $4.75m (from 179 and
$4.15m after conservative retention), and Ovechkin to rank 231 (from 238), still
at the $1m pricing floor. Selected-model later-matchup Brier improves relative
to conservative retention to 0.241963 opening and 0.237511 prior-week. Relative
to the original unadjusted candidate, opening Brier remains worse and prior-week
Brier improves. Classification accuracy is 56.9% and 59.6%, respectively.

### Unified cross-position salary candidate

The relaunch evaluator now defaults to a shared skater opportunity model.
The proposal specifies one overall skater allowance with positional ceilings,
not guaranteed defensive slots. The earlier positional replacement model
implicitly reserved those slots and also gave defensemen their higher historical
utilization rate. For the new candidate, F/D use the same weighted donor context,
the same utilization and one real-player replacement band at combined skater
ownership depth. Goalie valuation is unchanged. There is no defensive discount
or forced position quota; identical F/D projections receive identical value.
`--skater-pool positional` retains the older comparison. The forecast itself,
including the veteran correction and 70/20/10 horizon weights, is unchanged.

This is an approximation of shared skater opportunity, not a complete relaunch
simulation: contexts remain historical, and the model does not select whole
best-ball games under C/LW/RW/D ceilings. Full relaunch lineup effects remain
unvalidated. The salary preview command now defaults to the owner proposal's
PCHIP base-salary curve with anchors at ranks 1, 20, 160, 325 and 400. The former
nonpositive-value dollar floor is not part of that curve. `--curve legacy`
retains the previous pricing for explicit comparisons.

In the October 2 shared-skater replay, defensemen fall from six of the top nine
to three; Seider moves 3 to 8, Werenski 4 to 6, Schaefer 5 to 9 and Makar 7 to 17. The top 20 contains 14 forwards and six defensemen. The retained
`matchup-empirical` objective was selected on the same earlier evaluation years.
On 485 later historical matchups, opening Brier worsens from 0.241963 to
0.244250 and prior-week Brier from 0.237511 to 0.240767; accuracy falls from
56.9% to 56.1% and 59.6% to 58.1%, respectively. Therefore this is a proposed-rule
structural correction and preview, not evidence of improved prediction under
the historical rules. It must not be described as a validated overall upgrade
or published to production on the strength of a more familiar rank distribution.

The subsequent owner-directed curve revision pays ranks 1–3 exactly $10m,
then interpolates from rank 3 through the remaining proposal anchors. Rank 4
receives $9.95m. Top-210 rank-pool payroll is $1,481.55m; this price change does
not modify player values. Brady Tkachuk's fourth-place rank remains provisional:
replacing only his projected hit rate in all three horizons with Kucherov's,
holding other projections and replacement benchmarks fixed, moves him to 38th.
That is a sensitivity diagnostic, not evidence for reducing hits or penalizing
an individual player. A full proposed-rule replay remains outstanding.

`unified-salary-value.ts` compares F, D and G in a single contribution unit:
expected category victories (ties count one half), or expected matchup wins,
above real same-position replacements. Unlike the first positional experiment,
replacement players are ranked by the same contribution objective and the
benchmark averages their individual values. Averaging their raw stat lines
first would distort nonlinear goalie qualification and ratio effects.

Each future season is valued separately. Two-/three-year ratings average those
yearly values, then rank the complete F/D/G pool together. The displayed 0–100
number is a pooled percentile, not the previous talent scale, an independent
within-position percentile, a probability or an absolute talent grade. Negative
replacement values remain visible. No F/D/G salary quota is imposed, and this
candidate does not change the existing dollar curve or production publisher.

The updated chronological replay uses the newer appearance/rate forecasts with
skater NHL impact, historical goalie save rate and age/usage for forwards below
40 origin-season games. It reconstructs these features from regular-season data;
later rosters, playoffs and realized future ice time remain unavailable to the
individual forecast. Retaining historical projections in the category backtest
does not change training or its excluded-target policy. It makes predictions
available for weekly evaluation even when the annual category backtest excludes
a shortened pandemic target.

Three predefined variants compare category value with observed ownership depth,
category value with a two-goalie roster benchmark, and matchup value with
observed depth. The research selector minimizes mean opening/prior-week Brier
error in evaluation seasons ending through 2023. Later seasons ending 2024–26
are reported separately. Each probability fit uses only earlier completed years,
a fixed ridge penalty and a nonnegative slope. A failed talent relationship
therefore cannot silently reverse the meaning of a higher player rating.

Complete-contract validation applies actual future NHL production to the
origin-frozen contexts and replacement benchmark. It is a measure of future
fantasy opportunity, not actual owner deployment or a causal player effect on
team wins. Known departures receive zero production. Unlinked identities and
contracts spanning NHL start years 2019/2020 are excluded. The report includes
all-player and established cohorts, individual origins and each position, with
the raw origin-season talent rating as a common baseline. Overlapping contracts,
repeated players, retrospective corrections and previously examined seasons
limit prospective claims. Candidate selection and deployment are separate.

The completed October 2 follow-up selects `matchup-empirical` from the earlier
evaluation block. Across the 485 later matchups, it improves Brier error from
0.24893 to 0.24159 with opening rosters and from 0.24980 to 0.23763 with prior-week
rosters (3.0% and 4.9% reductions). Winner accuracy changes from 55.1% to 57.1%
and 56.7% to 60.2%, respectively. It also beats the 0.24771 home-only benchmark
in aggregate. The 2024–25 season remains worse in probability error; improvement
is not uniform across seasons. Category-win candidates are close competitors,
so the evidence does not establish a uniquely optimal objective.

Complete-contract correlations with modeled future fantasy opportunity improve
over both raw talent and the preceding calibrated category forecast. On paired
established-player cohorts, the preceding forecast versus unified candidate is:

| Term    | Player contracts | Previous category forecast | Unified candidate |
| ------- | ---------------: | -------------------------: | ----------------: |
| 2 years |            2,702 |                     0.7042 |            0.7446 |
| 3 years |            2,021 |                     0.7049 |            0.7412 |

All F/D/G cohorts improve against that preceding forecast in both terms. The
full cohorts contain 4,214 two-year and 3,192 three-year windows. These target
values are computed from actual future production using the valuation model;
they are not observed causal matchup wins. The independent weekly matchup test
therefore remains an important separate check. The optional preceding-forecast
comparison in the report matches origin, player and term and applies the same
origin-known low-workload forward model selection.

The latest combined rankings contain 1,038 players for each term. The two-year
top 100 has 61F/26D/13G; the three-year top 100 has 63F/26D/11G. This is an outcome
of the candidate, not a mandated balance or salary-pool split. The candidate is
implemented in the offline calculation/report workflow; production rating and
salary publication remain unchanged.

## NHL rating and real contract salary comparison

The salary audit joins production v3 regular-season ratings to historical NHL
contract seasons by canonical player ID and season start year. It does not use
GSHL contracts or current player-profile salary as a historical fallback. Missing,
ambiguous, invalid and unlinked contracts remain explicit. Cap hit and cash salary
are separate; the comparison uses cap hit divided by the historical ceiling in
`nhl-salary-caps.ts`, not cash pay or retained team cap charges.

Compare accumulated season value and shrunk ability per 60 separately. The latter
is not the proposed performance/volume blend, which remains a separate preview.
Pay and rating percentiles use identical matched, rated player pools within each
season and position (F/D/G). A positive percentile difference indicates stronger
rating standing than salary standing; it is not a dollar surplus calculation.
Correlations/percentiles require 30 matches, at least 80% contract coverage among
qualified players and no recorded season-level limitations. That reporting guard
does not establish that the remaining missing contracts are unbiased.

Observed peer cap-hit ranges use the same season, position and exact recorded
signing status, within 10 rating-percentile points, excluding the target player.
At least 15 peers are required. Reverse comparisons use a 10-point pay-percentile
window to summarize peers' season values. Medians and interquartile ranges are
descriptive, not confidence intervals or fair-market salary estimates. Unknown
signing status gets no dollar benchmark. Entry-level status is not reliably
identified; all-player percentile gaps must not be interpreted as unrestricted
market bargains. Signing age and term are exposed but not adjusted. Existing
contracts reflect different signing dates and expectations; this is not an
out-of-sample prediction of a new contract.

The October 2026 snapshot matched 6,472 of 13,159 tracked player-seasons. Only ten
season/position cohorts passed the reporting guard: 2022-23 forwards and all
three positions in 2023-24 through 2025-26. In 2025-26, qualified-player contract
coverage was 96.9% F, 96.4% D and 95.9% G. Cap-hit versus accumulated-value rank
correlations were 0.261, 0.166 and -0.064 respectively. These descriptive results
do not justify changing the hockey rating to reproduce salary rankings.

## NHL team-success validation

The October 2026 audit covered all 404 team-seasons from 2013-14 through 2025-26,
with 14,240 player/team allocations covering 13,159 saved player-seasons. It fetched official NHL team summaries,
team-filtered skater time-on-ice and goalie summaries, and postseason brackets.
Team membership comes from the historical `teamId` query, not the player's
current team or the report's multi-team abbreviation string. All player-minute
allocations reconciled to the saved season totals. Two emergency goalies with
8 seconds and 70 seconds of exposure retain their recorded zero contribution;
their unknown ability is not replaced with a made-up rate. The two affected
team-seasons are omitted only from ability-rate comparisons.

Team contribution is the sum of each player's season goal value multiplied by
their fraction of ice time for that team, divided by the team's games played.
Goalies are included. This conserves each traded player's season value, but is
an allocation of a season estimate, not an independently measured contribution
for each trade stint. The ability comparison sums shrunk ability rates times
actual team ice time. The performance-display comparison takes a TOI-weighted
mean of the existing 0-100 player scores, using neutral 50 for unrated players;
it is a diagnostic display average, not additive goal value. Unequal schedules
and failed-gate seasons do not receive this display comparison.

Primary analysis excludes provisional 2019-20: 373 team-seasons across 12 years.
Pearson correlations remove each season's mean; rank comparisons use ranks
within season. Whole-season bootstrap intervals use 1,000 deterministic
resamples, accounting for teams within a season moving together.

| Comparison                                                   | Within-season Pearson correlation |
| ------------------------------------------------------------ | --------------------------------: |
| Accumulated team value vs points percentage                  |                             0.945 |
| Accumulated team value vs win percentage                     |                             0.932 |
| Accumulated team value vs goal difference/game               |                             0.981 |
| Performance-display team score vs points percentage          |                             0.875 |
| Skater-only value vs points percentage                       |                             0.858 |
| Offensive process plus finishing vs goals scored             |                             0.974 |
| Defensive process plus goalie saving vs fewer goals conceded |                             0.970 |
| Accumulated value vs playoff wins, among postseason entrants |                             0.179 |

The points correlation's season-bootstrap interval is 0.930-0.957. Each individual
qualified season's points correlation is between 0.905 and 0.967. Including
2019-20 produces 0.944; excluding both pandemic seasons produces 0.950. These
are retrospective associations, not forecasting accuracy: the player scores
already contain the same regular-season goal and shot outcomes.

Regular-season ratings were frozen for postseason comparison. Higher accumulated
team value won 101/180 series (56.1%); higher points percentage scored 55.6%,
with tied values receiving half credit. The performance-display team score
also scored 55.6%. Playoff wins correlate weakly with team value: the
season-bootstrap interval is 0.057-0.304. Conditioning on playoff participation
avoids inflating this relationship with nonqualifiers' zero playoff wins.

For probability evaluation, symmetric ridge-logistic calibrations train on
earlier seasons only, requiring three training seasons. On 135 subsequent
series, accumulated-value Brier error was 0.2480, compared with 0.2437 for points
percentage and 0.2500 for a constant 50% forecast. Adding accumulated value to
points percentage yielded 0.2471. Neither comparison establishes an improvement
over points percentage: paired season-bootstrap differences include zero.
Ability and display-score alternatives are also exported, with points baselines
re-evaluated on matching series when ability is missing.

Interpretation: the model distributes regular-season team success coherently,
and including goalies matters. This does not prove that credit is allocated
correctly among correlated teammates, or that the annual total is a strong
playoff predictor. Full-season roster exposure differs from a healthy playoff
lineup; trade timing, injuries, opponent matchups and later deployment remain
unmodeled. Prior historical model development also means these are not untouched
prospective trials. Persistent franchise dependence across years is not modeled
by the bootstrap. The test does not change weights, production ratings, or the
55-to-68-game performance curve.

## Finalized 2019-20 review

The 2019-20 regular-season calculation is finalized with documented limitations,
not reclassified as having passed its original validation gates. All 970 player
scores and played-game inclusions are retained. The 679 players meeting the
existing individual evidence thresholds receive their original position ranks,
percentiles and ability ranks; 291 retain individual provisional flags for
sample size or coverage. Those flags do not mean the season remains unfinished.

The final review rechecked the 20 largest lineup-exposure gaps against official
alternate reports without recovering additional trustworthy process time.
Verified process coverage remains 97.1531%, and individual shot coverage 99.9732%.
Held-out xG/goal differential MSE was respectively about 0.23%/0.35% worse than
the situation-only baseline. These failed checks remain recorded. Team-success
correlation is supporting retrospective evidence, not grounds to mark those
predictive checks passed.

Each production row's `gameValue.finalization` records the reviewed state,
timestamp, reason, failed checks, coverage and report/backup/review hashes.
The original calculation provenance and numerical components are preserved.
The targeted finalization mutation checks the exact 970-player source snapshot,
preserves scores, validates individual qualification, recomputes tied ranks,
and applies atomically. A second application is unchanged. Routine imports
cannot change finalized records. A future scientific revision requires a
separate explicitly reviewed version/migration; it cannot silently overwrite
the accepted historical season.

Team-audit artifacts produced before this final review retain their historical
"provisional 2019-20" labels and strict-gate exclusion. They are immutable
evaluation snapshots, not the current publication state.

## Uniform GSHL category contribution

The `gshl-category-impact-v3` profile stores signed expected category points,
multiplied by 100, in `Rating`. `averageRating` divides contribution by
`ratingAppearances`, with five-decimal publication precision; empty periods
have zero total, average and appearances. The app exposes the signed contribution
as `categoryImpact` and the display grade as `Rating`. The average stays internal
for aggregate validation. Each player line stores its contribution once.
These units apply to GSHL stat lines, preserving NHL value, talent, salaries,
awards and team power scores.

Daily ratings retain owner-independent if-started performance, including bench
potential. Player weekly ratings measure actually counted contribution, using
starter player-days and unrounded counts. Bench-only weeks contribute zero.
Aggregate GP includes bench appearances and never determines block size.
Skater ice time is excluded from goalie denominators; goalie offense is excluded
from team skater categories.

Weekly player blocks replace up to their appearance count in neutral historical
side-weeks. Exact subset distributions preserve category margins and joint
goalie workload and qualification. A whole team week is compared with neutral
opponent weeks relative to an empty team. Team days replace their counted
appearances in a neutral weekly background. Actual opponents and matchup scores
never enter these main ratings; actual-matchup diagnostics remain separate.

Splits, seasons and careers sum contributions across independent fantasy weeks,
not daily marginal scores or pooled season goalie ratios. Losers tournament
weeks follow the existing playoff aggregation contract. Within-week trades are
recombined across owners for player totals, while ownership splits score their
own blocks. Nonlinear category utility means those splits may not sum exactly
to the player's total. Careers sum the published five-decimal season values,
using integer units at that precision. This preserves exact rebuild idempotency
and lets routine career updates read season contributions instead of replaying
every historical player-day.

Career rebuilds and keeper snapshots reuse local completed-season rows only
when an authenticated Convex read confirms the current content digest. Warm
reads return a digest instead of the stat lines. Convex can reuse the same
conditional result until its source changes. A corrected row refreshes the
cached season. The active NHL season is read live. These local files are
disposable read caches, and running without them causes a fresh read.

Historical publication excludes the target season from the reviewed comparison
corpus, except unique historical categories with no other-season observations
(SV and SO in 2014-15), which use their recorded within-season margins.
This retrospective reference can use later seasons and is not a
historical forecast. Owner-independent NHL schedule exposure retains the 0.15
bandwidth. Provide the local reference configuration through
`GSHL_IMPACT_REFERENCE_CONFIG` on another operator computer. Migrated rows cannot
fall back to legacy scores when their reference configuration is missing.

The uniform operator writes only Rating and three metadata fields with full-row
compare-and-swap and transactional player-day index maintenance. Application
requires an independently verified source and plan backup. Rollback restores
exact prior field values and presence. Raw stats and matchup results are unchanged.

## NHL goalie deployment in projected lineup GAR

Player and team projected GAR share one 14F/8D/2G allocation. In the projected
view, goalie deployment uses the latest observed starts conditional on dressing,
with ten neutral pseudo-games and Jeffreys smoothing. The square root of start
odds supplies relative weights for the selected tandem's shared 60-minute budget.
Normal backup duty describes deployment; games absent never become poor-play
observations. Dressed status is not a medical diagnosis. The standard comparison
view retains its explicitly hypothetical 65/35 split.

The goalie workload artifact uses all 18 complete cached seasons through
2025–26, including unused dressed backups. Its historical paired-minute error is
19.3% lower than a 65/35 baseline ordered by prior role (not by talent), over
1,434 pair-seasons and 37,405 co-dressed games. Recent-five-season error is 12.7%
lower. Tuning recency and shrinkage did not improve on the simpler latest-role
comparator, which was retained. Historical tests condition on the observed pair;
they do not forecast transactions, medical availability, or future coaching changes.

The displayed goalie workload is full-game equivalents, allocated minutes / 60,
not predicted appearances. Missing role evidence keeps marked standard shares
and prevents a complete team rank. Player ability and historical recorded GAR
remain separate. “Forecast uncertainty” means weak historical predictive support,
not missing player statistics. The common goalie replacement reference still
compresses projected ability; workload validation does not establish that the
cross-position top-50 distribution is correctly calibrated.

## Projected NHL ordinal replacement reference

The projected player and team lineup views use the same explicit replacement
policy: forward #350, defenseman #175 and goalie #55, ordered by predicted
playing ability within position across all current NHL organizations. These
are user-defined reference ranks, not fitted quotas for the leaderboard.

The position-centered conditional model supplies goal-contribution differences
including offense, defensive prevention and saving. For each position, subtract
the forecast ability of its reference player before applying the individual's
allocated minutes. Thus `GAR = (player rate - replacement rate) * minutes / 60`.
The reference player has zero GAR at any workload; weaker players retain
negative contributions. Common positional offsets cancel. No average-player
offset is added back, and playing time never determines replacement ability.

The full organization snapshot is calibrated before team/player filtering.
Current organization members with finite NHL forecasts remain eligible even
after absences; historical-only retired/unsigned profiles outside the current
snapshot do not enter. Unmeasured prospects stay unknown. Coverage counts are
retained, and insufficient rated players or missing clubs stop the projected
view with a recoverable error rather than substituting another rank. A fitted
reference cannot be reused with a filtered or refreshed organization snapshot.

Existing centered-model historical validation supports relative ability. A
separate origin-only paired-reference test improves average error modestly
against the preceding raw forecast, but historical full organization snapshots
are unavailable; historical appearance cohorts are only a proxy. Sparse and
returning-player forecasts and uncertain reference membership remain limitations.
The specified ranks define replacement policy, not an empirically proven best
population or a guarantee of future results.

Recorded historical GAR and the separate participation-adjusted annual forecast
retain their original references. The UI identifies the latter as prior-model
season GAR; it is not directly calibrated to this new lineup reference. This
change does not rewrite stored historical NHL statistics or ratings.

## Change checklist

Before changing behavior, account for every affected table, position, season
type, comparison pool, and small-sample path. Report expected score/rank movement
and affected cohorts. Keep tuning within the responsible profile and preserve
the entering-week invariant. Run `npm run ranking-engine:check` after focused
tests.

## Player Overall

`scripts/src/runtime/player-overall.ts` answers what a player gives a GSHL team
right now. It is the rating the app shows as a player's overall, stored in
`players.currentRating` with its league-wide rank in `currentRk`. It never
enters a salary, a draft projection or trade points.

It estimates present per-game rates and values a healthy NHL season at those
rates with the same market, replacement level, positional scarcity, flexibility
and 0–100 curve as the keeper model below. Nothing is forecast: age, later
seasons and expected workload do not enter. The gap between Overall and
Contract Value is what the keeper forecast expects to change.

- **Rates.** A skater's game counts 1, 0.35, 0.14 and 0.06 for this season and
  the three before it, plus eight games at a newcomer's usual rates. Goalies use
  1, 0.5, 0.275 and 0.15 with 800 league-average shots and 20 average games.
  [How they were fitted](RATINGS-VALIDATION.md#player-overall-rates).
- **Goalie starts.** Value depends on the share of club games started, blended
  with 15 games at last season's share. The 55% goalie share applies.
- **Not playing.** A skater with a game this season is assumed healthy,
  and injuries are shown separately. A player without a game this season fades
  as the season goes on, as on the keeper board. Starts below 60% of club games
  and that faded time count as a newcomer's forward line, so an idle player
  never passes one who helps.
- **Small samples.** Three hot games stay close to a newcomer's line. Nobody
  without an NHL game in five seasons is rated.

Publication travels with the keeper batch below. The optional pair leaves
older nightly copies valid, and they leave Overall unchanged.

## Keeper overall and annual base salary

This is the salary rating, called Contract Value elsewhere in these documents.
It is stored in `overallRating` and `overallRk` and the app never shows it.

`scripts/src/runtime/keeper-talent.ts` estimates player value from up to five
calendar years of NHL production. Expected wins
above replacement, scored from each historical NHL line, supply the training
outcomes. Published season grades never enter, because they are scaled within
each position. Goalie outcomes count at 55%, the share of NHL value GSHL
teams [actually realize](RATINGS-VALIDATION.md#keeper-training-target). No individual fantasy appearances, contracts or current
overall grades enter the forecast. Rates pool counts with declining weights
and small-sample shrinkage. Games played relative to the schedule and ice
time provide availability evidence without assigning a reason for absences.
Workload uses season-equivalent games, while rates use actual sample sizes.
Multi-club lines use league-average elapsed games because stint dates are unavailable.

Separate forward, defense and goalie models forecast three seasons. Only
completed outcomes enter training. Departures contribute zero and the two
pandemic-shortened seasons are excluded as targets. The annual price uses
75%, 18% and 7% of those forecasts with a floor of 90% of first-year value
before ranking. This protects immediate production in the common price for
all contract terms. It does not guarantee a dollar floor relative to a
previous quote.

Forward scarcity compares the next 14 eligible options at C, LW and RW
after the top 126 forwards, capped at ±3%. A paired lineup simulation
measures additional starts over the best single position, including utility.
The bonus caps are 5% for center and wing, 3% for both wings and 7% for all
three. Future seasons retain 75% and 55% of the bonus. A position can become
more or less scarce with each new pool.

Players share ranks at equal published grades. The relaunch salary curve
prices those ranks in $50,000 increments from $1M to $10M. Profiles without
recent appearances retain no grade or rank and receive the minimum.

## Contract-era draft and trade points

The Draft Hub and trade evaluator share the forecast curve in
`scripts/src/runtime/draft-pick-values.ts`. The December 2026 calibration uses
879 open picks in the five completed drafts from 2021-22 through 2025-26.
Twenty-five points represent one NHL season grade above the replacement
cutoff, the first NHL player outside that season's total GSHL roster depth.
An absent player earns zero surplus. Season grades measure outcomes. Prior
keeper grades and exact ages supply the forecasts. For each forecast horizon
and eight-point grade band, ages within two years share evidence with
triangular weights. Sparse cells shrink toward the band's all-age mean scaled by
the value-weighted age factor pooled across bands, with a prior of 20 observations.
Weighted isotonic regression then requires each band's value to stay flat or
fall with every added year of age. Ages are clamped to 18-40, and an unknown age uses 28. With 2025-26 outcomes held out, exact
ages matched the earlier under-27, 27-31 and 32+ groups overall (root mean
squared error 105.7 vs 106.4 points one season out). For players 32 and
older, error fell from 100.2 to 94.9 one season out and from 79.2 to 62.5
three seasons out. Prior strengths of 10 or 40 and age windows of one or three
years gave similar results. Only a handful of held-out players were both 32+ and
rated 75 or higher.

The historical curve averages realized returns and estimated signing upside
in ten groups by open pick depth. Adjacent groups are pooled when their
average returns reverse. The projected class moves the endpoints according
to its opening and closing deciles relative to historical classes. The near
draft absorbs half the estimated change, the following draft one third.
These weights are modeling choices. Existing playing rights exclude players,
mandatory returns count fully and potential renewals reduce expected
availability. Nearer-draft entrants can sign with their drafting franchise before the following draft. In any year, mandatory returners at or above the 99th percentile of prior grades among contract-era open selections qualify as elite. The current threshold is 83.14 across 858 grades. Their 95% signing probability remains an assumption. At each slot a simulated elite selection delivers its full drafted-season and signing value. Each star uses the historical one-, two- and three-year mix conditional on signing, the published drafted-player salary, a late keeper slot and a 20% annual discount. Across all draft classes, 512 repeatable simulated drafts draw uncertain entrants and select without replacement. Keeper-grade differences determine relative odds. Conditional maximum likelihood on 1,016 rated selections from the 2021 through 2026 drafts gives a five-grade advantage 3.70 times the odds against an individual rival at picks 1-3 (trained on picks 1-5), 3.17 times for the rest of round one and 1.89 times in later rounds. For the first three slots of each draft, the portion of an elite returner's grade above the best eligible non-elite player's grade uses the steeper sensitivity fitted to historical picks 1-3. A tied or lower-rated returner gets no extra weight. The chart reports both the favorite's probability and the chance of any elite returner at each slot. Scouts, injuries and owner preferences are not separate predictors. Completed choices remove the actual player before pricing later slots. Ordinary players contribute a blend of their projected production and the historical slot value, weighted toward the player as their selection becomes more certain. A recorded contract overrides the estimate. A stale signing reservation cannot exclude a mandatory returner from the projected talent pool. The evaluator separately discounts assets 20% per season.

Playing forecasts group NHL histories by exact age and keeper grade and
track one, two and three subsequent seasons. Signing-term frequencies are
stored by exact age and pool ages within two years using the same weights. The third-season estimate is held constant
beyond that horizon. The current season grade can contribute up to half of
the current playing estimate as the season progresses. Signing values use the
published annual salary and a 15% RFA premium. Cap dollars are priced at the
median expected value per million of each historical team's marginal keeper
after the forfeited late pick. Recorded obligations can have negative net
value. Optional 1-3 year deals are weighted by historical signing frequencies
and can be declined when the projected net value is negative. RFA frequencies
come from matured first contracts. Neither future cap room nor an owner's
preferences are known.

To reproduce the fit, pass a local JSON snapshot to
`scripts/src/domains/ranking/fit-draft-values.mjs`. Supply chronological
completed-season samples containing the public season, draft picks and NHL
stat lines, the preceding season's NHL rows, and contract history. Store only
the aggregate output in `scripts/src/runtime/contract-era-draft-fit.json`.
Under the earlier tenfold odds assumption, holding out 2025-26 (158 open picks), the pre-draft first-season projection had a mean absolute error of 142 points per selection and 52 points across ten depth groups (previous curve: 140 and 50). This check measures realized production; it does not validate the selection probabilities or multi-year signing returns.

Reproduce the selection fit with `scripts/src/domains/ranking/fit-draft-choice-odds.mjs` against the same snapshot format, including the completed 2026 draft. Only picks are required from the final season. Use the prior NHL season's reconstructed keeper ratings, remove signing slots, and remove players as they are selected. These ratings are retrospective reconstructions from prior-season production. Of 1,042 open selections, 24 had no matching eligible prior grade and two shared an ambiguous pick number. The simulator loads the fitted coefficients from `scripts/src/runtime/contract-era-choice-fit.json`.

With the 2026 draft held out, train on 2021-2025, then score the actual choice against the rated pool remaining at each pick using natural-log loss (lower is better). On 14 first-round picks the fitted model scored 4.47 versus 5.84 under the tenfold assumption. On 146 later picks it scored 5.25 versus 9.54. The published coefficients are refitted on all six drafts. Only five of the six first-overall selections have matching prior grades.

For picks 1-3, compare three training windows on identical opening selections, leaving one complete draft out at a time. Mean log loss across 17 usable opening choices was 2.841 using the first five picks, 2.870 using the first three, and 2.876 using the entire first round. Use the five-pick fit for those three slots and the existing round coefficients thereafter. On first overall alone the whole-round fit had the lowest loss (3.326 vs 3.361 and 3.490 for the five- and three-pick fits). Selection of the window and its comparison use the same six drafts; the small differences do not establish a first-overall accuracy gain.

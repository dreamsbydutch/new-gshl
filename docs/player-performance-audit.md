# Player performance audit

December 26, 2026. Local replay of four regular seasons ending in 2023–26.
No published grades, salaries, or source records changed.

## What a grade should mean

For comparing performances, I recommend that a 90 mean roughly the 90th
percentile for that position and period against a frozen historical reference.
A 90 goalie day and a 90 forward day would be equally unusual. They can still
have different effects on winning. Keep the existing signed contribution for
that question and for historical accounting. The current 50 means replacement.
Under a percentile interpretation 50 would mean median, so version and label
the new grade separately. Never add or average percentiles to build a season.

## What runs today

The [market engine](../scripts/src/runtime/fantasy-market.ts) uses different
forward, defense and goalie replacements. C, LW and RW share one group.
[Matchup simulation](../scripts/src/runtime/nhl-fantasy-impact.ts) blends
changes in win probability and leverage-weighted category results equally.
Skaters get credit relative to the same workload, with supply adjustments and
extra discounts for concentrated shots, hits or blocks. Goalies affect wins
and pooled ratios with a simulated partner and appearance minimum. A large
swing in scarce goalie categories can be real fantasy value. That alone
doesn't make it an equally rare individual performance.

The [period aggregator](../scripts/src/domains/ranking/uniform-impact.ts)
stores signed hundredths of an expected win. The [display conversion](../src/lib/utils/domain/gshl-performance-rating.ts)
maps zero to 50 and the following positive anchors to 90 using a logistic
curve. The anchors are common across roles. They do not equalize distributions.

| Record       | What counts                                                                  |            Anchor |
| ------------ | ---------------------------------------------------------------------------- | ----------------: |
| Day          | One played game, including a bench game                                      |                 8 |
| Week         | Counted starts for one fantasy team, scored together                         |                13 |
| Split        | Counted games for one fantasy team and season type                           |            183.82 |
| Total        | Recomputed across teams for the player and season type                       |            183.82 |
| Career split | Sum of published split contributions for a team and season type              |               500 |
| Career total | Sum of published totals by season type                                       |             1,000 |
| NHL season   | Full NHL line under current categories, including games outside GSHL lineups | 183.82 equivalent |

Regular-season splits and totals also receive [calendar and workload adjustments](RATINGS-VALIDATION.md#regular-season-workload-normalization).
The goalie bonus peaks at 32 starts and can add 70 units. For example, 50
raw units in 2026 at 32 starts give about 82.3 with the bonus versus 66.8
with calendar scaling alone. This can amplify differences, but cannot explain
the day or week results. Playoffs lack that correction and still use the
season anchor. Evaluate them separately before treating a short playoff run
as a full-season comparison. [Careers](../scripts/src/domains/ranking/career-impact.ts)
reward longevity. A trade can make the sum of split grades differ from a
total because the model is nonlinear.

GSHL lines without an appearance display null. The NHL scorer returns 0 for
zero games. Exclude both from rankings and show an unrated state. NHL
seasonRating measures accumulated fantasy value. Keep [keeper overall and
salary](RATINGS-HANDOFF.md), hockey analytics, draft evaluations and award
scores outside this calibration.

## Replay results

Each cell gives the 10th, 50th and 90th percentiles of current grades.
The last column counts F / D / G at or above the pooled 99th percentile,
including ties. Each row is a separate population. The same players recur.

| Period     | Rated rows | F                     | D                     | G                     | Top 1% counts  |
| ---------- | ---------: | --------------------- | --------------------- | --------------------- | -------------- |
| Day        |     60,064 | 38.72 / 50.21 / 71.85 | 39.42 / 49.48 / 69.36 | 11.26 / 58.40 / 91.31 | 113 / 20 / 470 |
| Week       |     20,234 | 38.80 / 53.28 / 75.66 | 40.12 / 52.54 / 72.87 | 21.02 / 55.80 / 84.73 | 119 / 22 / 62  |
| Split      |      2,678 | 47.88 / 50.09 / 68.83 | 48.37 / 50.13 / 65.67 | 46.59 / 50.41 / 75.62 | 17 / 0 / 10    |
| Total      |      1,646 | 46.45 / 51.43 / 74.27 | 47.62 / 51.01 / 73.60 | 45.04 / 50.92 / 82.89 | 9 / 0 / 8      |
| NHL subset |      2,241 | 34.87 / 47.55 / 71.29 | 39.29 / 49.73 / 71.81 | 41.04 / 51.41 / 79.63 | 10 / 0 / 13    |

The October 19 NHL snapshot lacked PPP on 1,910 played skater lines.
Excluding them preferentially removes skaters and likely many low scorers.
Do not use the NHL subset to set thresholds. Verify source coverage before
assuming blanks mean zero. The GSHL replay uses independent daily records.

**Small samples.** The 372 totals and 1,125 splits with at most five starts
peaked at 55.76 and 59.97 respectively. None of 2,965 one-start weeks reached
the pooled 90.23 cutoff, though one goalie reached 89.15. The larger issue
is position spread. A day intentionally describes one game. Preserve a great
single game. For weeks and longer periods, retain accumulated contribution
as the input and test relief appearances separately by shots faced and
minutes. Do not convert one start to a full workload. If adding a rate view,
estimate reliability from repeat samples within role, using shots for save
percentage and minutes for goals against. Shrink rates toward role baselines
before scoring. Keep that estimate separate from observed production.

## Does position calibration work?

Use 2023–25 as the reference. For each 2026 grade, count lower grades plus
half of ties within position and period, then divide by reference size.
The fixed experiment rescores the reference with the same 2026 market as
the evaluation year. Its matchup reference includes earlier seasons, so
this is a retrospective calibration test. It does not forecast performance.

| 2026 result                                         |     F |     D |     G |
| --------------------------------------------------- | ----: | ----: | ----: |
| Played days                                         | 9,253 | 3,668 | 1,040 |
| Current pooled top 1%                               |    24 |     5 |   118 |
| Historical position percentile ≥99, varying markets |    62 |    25 |     0 |
| Historical position percentile ≥99, fixed market    |    87 |    31 |     8 |
| Rated weeks                                         | 2,902 | 1,167 |   447 |
| Current weekly pooled top 1%                        |    26 |     6 |    14 |
| Weekly position percentile ≥99, fixed market        |    34 |    14 |     1 |

The fixed daily result is promising. Weekly goalie tails are still uncertain.
Only 56 goalies had rated totals in 2026. Historical thresholds admitted
three forwards and no defensemen or goalies for fixed-market season totals.
Do not infer a precise 99th percentile from so few seasons or force quotas.

**Recommendation.** Trial daily grades alongside current impact first.
Freeze the market and reference together, version by scoring rules, and
keep the comparison set independent of the selected date or owner. Before
adoption, repeat with several rolling holdouts, checking both tails and the
median, clustering uncertainty by player and week. Compare starters with
all played days, short relief with full games, ordinary with extended weeks,
and early-season with completed totals. For incomplete seasons compare
through the same schedule share while keeping missed games in the result.
Require complete NHL inputs, separate playoff and career samples, monotonic
grades within role, and identical grades across scheduled writes, profiles
and leaderboards. Check category-win fidelity separately on signed impact.

## Reproduce locally

From the repository root, run the [offline audit](../tools/player-audit.mts)
with a GSHL source directory containing inventory and per-week day and
per-season aggregate JSON files, plus a dual-rating snapshot with seasons
and stats. The original private inputs are gitignored.

```powershell
$source = ".local-data/gshl-uniform-impact-20261020/source"
$nhl = ".local-data/nhl-rating/dual-rating-audit-20261019/before.json"
scripts/node_modules/.bin/tsx.cmd tools/player-audit.mts $source $nhl
scripts/node_modules/.bin/tsx.cmd tools/player-audit.mts $source $nhl fixed
```

The period header prints pooled and 2026 cutoffs. Short means one start for
weeks and at most five appearances for longer periods. The script recomputes
grades from inputs and does not verify deployed data. Careers, playoffs,
older category sets and partial 2026–27 lines were outside this replay.

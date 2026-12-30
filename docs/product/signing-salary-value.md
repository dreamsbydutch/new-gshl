# Historical signing value by salary

The draft page compares each signing's actual regular-season overall rating with
the historical performance expected at their contracted salary. This is a
display-only benchmark; it contributes nothing to Calder ratings or winners.

```text
expectedRating = 38.65006039126577
               + 12.555709803173167 * sqrt(contractSalary / 1,000,000)
valueOverSalary = actualRegularSeasonOverallRating - expectedRating
teamSigningValue = mean(valueOverSalary for graded signings)
```

Only salaries between **$1,000,000 and $12,500,000**, inclusive, receive an
expectation. Missing, invalid, ambiguous, or unsupported salaries keep their
expectation and value blank. Missing outcomes are not zero outcomes. Keep the
recorded salary visible even when it cannot be graded. The pure display
implementation is [signing-value.ts](../../src/lib/utils/features/signing-value.ts).

## Primary sources and salary linkage

The [league rulebook](../../src/content/rulebook.ts) establishes that contract
salaries stay fixed during the contract, while RFA and UFA premiums can increase
the signing price above the base salary list. Therefore the benchmark uses
`Contract.contractSalary`, not the current NHL-derived salary estimate and not
the buyout cap charge. The underlying stored contract and rating fields are
defined by [schema.ts](../../convex/schema.ts).

Join the signing's player and team's franchise owner to the contract covering
season opening: `startDate <= seasonStart <= expiryDate`, with signing date no
later than opening. If multiple records qualify, prefer latest start date, then
latest signing date. Conflicting salaries at that same latest date are unknown.
This follows the existing opening-season coverage semantics in
[draft-signings.ts](../../scripts/src/domains/maintenance/draft-signings.ts);
`capHitEndDate` is not playing coverage. Salaries missing from old records must
not be reconstructed from today's prices.

The analysis uses cached first-party league records, collected during the prior
read-only draft research and signing reconciliation. No external NHL salary
comparison is appropriate because GSHL prices and ratings are league-specific.
The rating target is `PlayerTotalStatLine.Rating` for `RS`, the same overall
outcome displayed in the table. Position-normalized rating behavior is described
in [RANKING.md](../RANKING.md). Usage and roster status can cover playoffs without
changing this rating target.

## Coverage and reproducibility

[research-signing-value.mjs](../../tools/research-signing-value.mjs) reads one
cached JSON snapshot, prints aggregate results, and performs no database access
or writes. Run `npx tsx tools/research-signing-value.mjs <source.json>`. It
reproduces every number below and fails if the refit disagrees with the display
curve. The snapshot is `.local-data/signing-value-20261230/source.json`, read
from production on December 30, 2026, with SHA-256
`40eb1cc3ad93ebab670136c277ac1651078a1ede94c8fb9e6d12fd425aa47d49`.
Refit whenever the season grade scale changes.

The cohort has **256 player-seasons, 112 distinct players and five completed
seasons**. Two signings never started a counted game and have no grade.

| Season  | Signing selections | Graded pairs | Missing salary | No grade |
| ------- | -----------------: | -----------: | -------------: | -------: |
| 2021-22 |                 48 |           48 |              0 |        0 |
| 2022-23 |                 49 |           46 |              3 |        0 |
| 2023-24 |                 62 |           61 |              0 |        1 |
| 2024-25 |                 50 |           49 |              0 |        1 |
| 2025-26 |                 52 |           52 |              0 |        0 |

## Model comparison

Fit ordinary least squares with nonnegative slope to salary in millions, its
square root, or its natural logarithm, against a constant mean. Every held-out
season or player refits on the remaining rows. The latest-seasons check trains
on 2021-22 through 2023-24 and predicts the 101 later observations. Final
coefficients refit all 256 rows.

| Model                  | Held-out season RMSE | Held-out season MAE | Held-out player RMSE | Latest two seasons RMSE |
| ---------------------- | -------------------: | ------------------: | -------------------: | ----------------------: |
| Constant mean          |               14.891 |              12.661 |               14.772 |                  15.592 |
| Linear salary          |               11.756 |               9.552 |               11.491 |                  11.985 |
| **Square-root salary** |           **11.692** |           **9.422** |           **11.444** |              **11.964** |
| Log salary             |               11.822 |               9.510 |               11.594 |                  12.220 |

The margin over linear is small. One curve serves every position. Its mean
residual is -0.6 for 191 forwards, +0.6 for 46 defensemen and +4.2 for 19
goalies, so signed goalies look slightly better than their price here. This is
retrospective benchmarking, not a forecast available on signing day.

| Salary | Expected grade |
| ------ | -------------: |
| $1m    |           51.2 |
| $2m    |           56.4 |
| $4m    |           63.8 |
| $6m    |           69.4 |
| $8m    |           74.2 |
| $10m   |           78.4 |
| $12.5m |           83.0 |

## Team display ranking

Rank teams within the selected season by the equal-weight mean surplus of their
graded signings, highest first. A sum would systematically favor teams with more
signings. Keep full precision through per-player differences and averaging; round
the team mean to one decimal for both display and competition ties (1, 1, 3).
Teams without graded observations receive no rank. Show graded/total signing
coverage so missing contracts cannot look like a complete evaluation.

This is realized overall player value relative to salary, not value per game or
team-specific production. It does not measure contract term risk, draft picks
forfeited for keepers, or buyout liabilities. One-signing averages are volatile,
and the roughly 12-point individual prediction error argues against treating
small surplus differences as precise estimates. The existing Calder calculation
and its non-signing selection cohort remain unchanged, as specified by
[RANKING.md](../RANKING.md).

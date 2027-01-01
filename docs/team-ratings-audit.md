# Team rating calibration review

**Keep the 75% weekly impact and 25% aggregate production blend.** Across 12 completed regular seasons, increasing weekly weight to 80% improved mean rank correlation with all-play wins by 0.00025. Two seasons improved, one declined and nine were unchanged. Six of 184 teams moved, each by one place. No published formula, reference or historical rating changed.

## Historical replay

The [offline audit](../tools/team-audit.mts) rebuilt team lines from a local player-day snapshot for seasons ending in 2015 through 2026. It used the existing season aggregation, contribution model, day projection, weekly publication and season grading functions. The historical standings supplied wins, losses and ties. Five player days in 2025–26 had missing GP and populated fields. The matching local source review confirmed no official appearance. Only those five rows were omitted. The snapshot was left untouched.

Each regular-season team faced every other team in its own week. Categories used that season's rules, including one goalie start in 2014–15 and two thereafter. Both teams missing qualification tied goalie categories. The comparison used full-precision rate ratios and gave half credit for ties. All-play win rate counts matchup results, while category share counts categories individually. Standings points percentage uses wins plus half of ties per game.

### Days and weeks

| Period | Rated lines | 10th percentile | Median | 90th percentile | Above 100 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Day | 26,379 | 12.88 | 50.17 | 87.62 | 76 | 105.61 |
| Week | 3,842 | 10.38 | 49.74 | 89.39 | 18 | 106.22 |

- All 2,681 days without counted appearances remained unrated. Days with one to three starts had a median of 37.44 versus 65.61 with nine or more. Days with goalie minutes had a median of 58.67 versus 45.70 without. These groups overlap. The gaps reflect total production and opportunity together and cannot isolate a goalie bonus or schedule bias.
- Weekly grades tracked all-play win rates closely across 251 weeks. Mean within-week Spearman correlation was 0.9368 after giving each season equal weight. 294 team-weeks missed goalie qualification.
- The historical shutout concern did not reproduce. In the only regular-season format scoring shutouts, the summed daily and weekly shutout totals differed by zero.
- Review the 2014–15 day distribution separately before adjusting any daily coefficients. That season had a unique scoring format, 12 teams, one required goalie start and a median of 57.92. Compare like-for-like starter counts and goalie workloads before attributing the difference to calibration.

### Season blends

Each row varies the weekly share of the standardized score. Aggregate production supplies the remainder. Results are mean within-season Spearman correlations with equal season weights. Higher is closer agreement. Movement compares unrounded candidate ranks with published-formula ranks. The 75/25 check reproduced all 184 ranks.

| Weekly / aggregate | All-play wins | Category share | Standings | Teams moved | Max places |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0 / 100 | 0.9617 | 0.9664 | 0.8652 | 60 | 4 |
| 50 / 50 | 0.9755 | 0.9817 | 0.8699 | 16 | 3 |
| 60 / 40 | 0.9757 | 0.9789 | 0.8650 | 11 | 2 |
| 70 / 30 | 0.9788 | 0.9788 | 0.8643 | 4 | 1 |
| 75 / 25 | 0.9787 | 0.9782 | 0.8622 | 0 | 0 |
| 80 / 20 | 0.9789 | 0.9784 | 0.8635 | 6 | 1 |
| 90 / 10 | 0.9768 | 0.9783 | 0.8664 | 21 | 2 |
| 100 / 0 | 0.9762 | 0.9779 | 0.8654 | 26 | 2 |

The 50/50 blend tracked category share and actual standings most closely but moved 16 teams, by up to three places, and tracked all-play wins less closely. The primary criterion is opponent-independent matchup performance. Standings also reflect the actual schedule.

### Season detail

| Season | Weeks | Team days | Day median | Weekly vs all-play | Season vs all-play |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2014–15 | 22 | 1,846 | 57.92 | 0.916 | 0.937 |
| 2015–16 | 22 | 2,468 | 49.61 | 0.912 | 0.985 |
| 2016–17 | 21 | 2,366 | 52.88 | 0.949 | 0.991 |
| 2017–18 | 21 | 2,338 | 48.60 | 0.942 | 0.991 |
| 2018–19 | 21 | 2,334 | 49.41 | 0.955 | 0.993 |
| 2019–20 | 21 | 2,319 | 47.17 | 0.950 | 0.985 |
| 2020–21 | 13 | 1,503 | 49.33 | 0.946 | 0.988 |
| 2021–22 | 22 | 2,407 | 48.68 | 0.941 | 0.985 |
| 2022–23 | 22 | 2,358 | 51.51 | 0.944 | 0.991 |
| 2023–24 | 23 | 2,419 | 48.21 | 0.938 | 0.962 |
| 2024–25 | 22 | 2,068 | 50.78 | 0.910 | 0.960 |
| 2025–26 | 21 | 1,953 | 49.01 | 0.939 | 0.974 |

## Limits and reproduction

The historical sample overlaps the frozen calibration references. This is a retrospective consistency check. It cannot establish predictive accuracy or justify tuning to small differences. Repeat the comparison on the next completed season with the references held fixed.

The regular-season replay includes the shortened 13-week 2020–21 season. Separate tests exercised 184 regular-season and 88 playoff reference lines with controlled weekly impacts, one-to-three-round championship weighting, early-season shrinkage, and a consolation-only exclusion. The snapshot lacks the matchup bracket needed to replay historical championship paths. Playoff weights remain unvalidated against actual bracket results.

Run the audit with the operator TypeScript configuration, supplying the local inventory directory and its reviewed no-appearance classification JSON. It reads local files and prints aggregate JSON. It does not fetch data from Convex, update source rows or publish grades.


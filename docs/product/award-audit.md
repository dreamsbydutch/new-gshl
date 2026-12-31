# Final audit of the six team awards

Keep the Phase 5 formulas. The write paths now protect incomplete races.
Review the historical input differences below before replacing records.
Recalculating ratings and replacing trophy records are separate operations.

## Combined historical replay

Compared with the saved Phase 4 model, 67 of 72 leaders, 204 of 216
podium places and 279 of 288 live finalist places stayed the same.
Counts measure membership, including the winner. The live UI shows four
teams. The recorded podium contains a winner and two nominees.

| Award | Current formula | Leaders changed (season ending) | Podium retained | Live four retained |
| --- | --- | --- | ---: | ---: |
| [Hart](hart-replay.md) | 85% production, 15% standings | None | 36/36 | 48/48 |
| [Norris](norris-replay.md) | Equal category percentiles for defense totals | None | 36/36 | 48/48 |
| [Vezina](vezina-replay.md) | 85% weekly share, 15% season percentiles | 2017, 2019, 2022 | 33/36 | 44/48 |
| [Calder](calder-replay.md) | 40% efficiency, 30% production, 10% depth, 20% decisions when available | None | 36/36 | 48/48 |
| [Jack Adams](jack-adams-replay.md) | 55% coverage, 20% decisions, 15% improvement against halfway expectations, 10% production | 2019, 2022 | 28/36 | 45/48 |
| [GM](gm-of-the-year-replay.md) | 56% adjusted acquisitions, 17% Calder, 17% production, 10% standings | None | 35/36 | 46/48 |

Jack Adams includes the corrected bench opportunities **and** the halfway
adjustment. The earlier three-leader change isolated the halfway adjustment
after fixing opportunities. Comparing both changes with Phase 4 yields two.

The local replay used 184 team-seasons from 2014–15 through 2025–26.
It combined cached season evidence and Calder scores with replayed lineup
decisions and adjusted acquisition splits. It ran teamAwardCandidates,
awardRank and calculateTeamAwards with a distinct synthetic owner per team.
All 72 ordered podiums matched the shared rank and tiebreak ordering.
This checks model output. It does not verify historical ownership, actual
trophy records, or a fresh rebuild from every daily input.

## Publication safeguards

Removing first place from Hart now withholds the podium in all 12 test
seasons. Missing bench evidence can also withhold Jack Adams. The Convex
job preserves the existing record for each withheld race. The full-season
operator checks all computed seasons before its first replacement write.
The shared selector requires complete team membership, distinct owners and
valid competition ranks. An empty saved pick list can establish a Calder
exclusion. The live display still has four places.

## Historical inputs

- [Norris](norris-replay.md) has six dated corrections that account for
  all five differences. Retain the effective archive for future analysis.
- [Calder](calder-replay.md) reproduces all 184 saved scores from saved
  pick details. Retire the older research totals for historical comparison.
  Eight tied scores had distinct saved ranks. The table above applies
  the same tiebreak to both models to isolate formula effects. Comparing
  stored ranks directly instead would also change one 2019 podium place
  and one 2024 live finalist place, with no leader change. Review those
  differences before replacing award records. Decision weights still
  need validation against a genuinely frozen draft board.

## Convex cost and shared logic

- The formula changes operate in memory on existing evidence. No extra
  Convex calls or output fields are required. No production usage or
  billing measurements were taken.
- The operator reads the season list once. Its read-only ranked preview
  uses one authenticated query per selected season, returning only six
  results. Convex reads season teams, regular-season team stats and linked
  franchises. No player totals, matchups, weeks or draft payloads cross
  the wire. The full operator still rebuilds the complete award set.
- Keep the live player query separate from team-only views. It returns
  compact finalist data but still reads season player totals. Profile
  read volume before adding a stored projection or another subscription.

## Source paths

- [Scorer](../../scripts/src/domains/ranking/team-rating-study.ts),
  [publication](../../scripts/src/domains/ranking/team-publication.ts)
  and [shared ranks](../../src/lib/utils/domain/award-rankings.ts)
- [Convex selection](../../convex/awardCalculations.ts),
  [job writes](../../convex/jobRunner.ts) and
  [operator writes](../../scripts/src/commands/awards/backfill-season-awards.ts)

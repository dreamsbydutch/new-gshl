# Player ratings

## What owners see

A **Grade** scores something that already happened. **Overall** is a player's fantasy worth today, and the only fantasy rating shown for a player. **Hockey Talent** is the only rating that ignores fantasy scoring. Labels and one-line explanations live in `src/lib/utils/domain/rating-names.ts`.

| Name                          | What it says                                                                         | Authority                                                    | Earlier names                            |
| ----------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ---------------------------------------- |
| Overall (OVR)                 | What a player gives a GSHL team right now. No forecasting                            | `players.currentRating` from `overallBoard`                  | New on January 1, 2027                   |
| Season Grade                  | The full NHL season in GSHL categories, against the same position                    | `playerNhlStatLines.seasonRating` from `positionalNhlRating` | Fantasy Rating, Season rating            |
| GSHL Grade                    | Only what counted in a GSHL lineup that day, week or season                          | `Rating` on GSHL player stat lines                           | Rating                                   |
| Hockey Talent                 | How good a player is at hockey now, uncapped                                         | The nightly hockey feed. See [hockey talent](hockey-v36.md)  | Talent                                   |
| Team Grade                    | How well a GSHL team performed that day, week or season                              | `performanceRating` on team stat lines                       | Performance rating                       |
| Power Rating                  | How strong a GSHL team looks entering the week, from Recent Form and Roster Strength | Weekly power. See [RANKING](../RANKING.md)                   | Power rating, Form rating, Talent rating |
| GM Rating                     | An owner's career results                                                            | The owner ladder                                             | Rating                                   |
| Draft Percentile, Draft Value | Where a projected season ranks, and its impact above a final-round pick              | Draft projections                                            | Draft OVR                                |

**The salary rating is never shown.** It is the three-season forecast in `players.overallRating`, from `keeperBoard`, and it alone sets base salaries. Roster Strength, draft projections, the blended draft rank and trade points also read it. Older documents call it Contract Value or keeper overall. Stored field names did not change, so `currentRating` means Overall.

Hockey Talent is the only hockey rating. It appears in two places:

- **Best-on-Best projected rosters** pick teams, set lines and rate each player by Hockey Talent. A team's rating is the average over its 23 spots, and open spots count as zero.
- **Player profiles** show it, with its rank, on the NHL tab. Skaters also get the four ratings behind it: Offense, Defense, Power Play and Penalty Kill. A special-teams rating needs a fifth of the club's time in that phase.

The nightly job still works out a season rating for its own files, which the app ignores.

The [fantasy handoff](../RATINGS-HANDOFF.md) covers the category market and the three-year keeper forecast. Each forecast uses the underlying observations. Display rounding never feeds back into a model.

## Read and write boundaries

- The nightly NHL refresh and fantasy backfill publish the category grade. Player profiles read season rows. Draft cards, draft classes, roster sorting and trade calculations still consume the player-level season snapshot. It has no reliable season label on the player record. Do not infer a year from the draft date. Audit snapshot freshness before removing that field.
- Keeper publication pairs player value, rank and base price with a season snapshot of value and price. Historical snapshots support roster and draft analysis. Signed salaries, trade surplus, lineup optimization and simulated picks remain separate decisions.
- The older `seasonTalent` fields are still accepted by the nightly and historical publication mutations. They have no role in the ratings owners see. Preserve them for compatibility until external writers can be retired. The season index is a read projection. Counted GSHL fantasy periods, awards and team power have separate populations.
- `hockeyRating` on older NHL stat lines and the `nhlSeasonValues` rows in production are leftovers from retired hockey ratings. No code reads or writes them. Deleting them is a separate production change.

# GSHL backend cost and reliability review

19 December 2026 · Production observations in Toronto time

## Implementation update

The first five recommendations are implemented. Live and critical games
still refresh every five minutes. The table and measurements below describe the
baseline before these changes.

- The worker saves game-day progress before the season report. Failures retry
  after 5, 15, 30 and then 60 minutes within the nightly window. The third
  failure adds an alert to the worker log. Weekly handoff stays independent.
- Daily sync looks up roster IDs and official participants in batches of up to
  100. Missing participants trigger a paginated search of unlinked players.
  Duplicate IDs still raise investigation flags. The installed worker falls back
  to paginating the directory if the deployed lookup functions are missing.
- A verified nightly import publishes league-wide roster grades. Weekly
  finalization and applied team award changes schedule owner rankings. Both
  views show publication time. Rosters can calculate on demand before first
  publication. The owner ladder reads only published results. Its builder
  reads one season at a time and publishes after all seasons succeed.
  If a refresh fails, the previous snapshot remains visible.
- **Compare records** starts historical matchup reads. The scoreboard shares
  schedule and ranking inputs across three weeks in two subscriptions so
  scores remain available if rankings fail.
- The overview loads one player's stored lines, profile and game log.
  **Compare NHL ranks** loads season peers and one rolling comparison request.
  NHL rejected date filters during the review. If the first report fails,
  the app skips longer windows and the weekly chart, explains the gap and
  keeps game-log totals. Supplemental career splits load on the NHL tab.

### Follow-up optimizations

- The transaction picker reads the selected season only. A compact index
  resolves each player's Yahoo moves, including multi-player trades. A missing
  or stale index falls back to the paginated season lookup. Both paths use
  the same projection for team names and logos.
- League-wide daily sync and aggregation share indexed week pages. Player
  rows are validated and returned to their original week and team order.
- NHL comparisons use position distributions published after nightly refresh.
  Seasons without a snapshot retain the full comparison fallback.
- Activity reads compact daily roster projections and loads player details
  for visible events. Roster changes invalidate the affected projections.
- The dashboard reads only the authenticated owner's pending offer count.
- Lineup Shame combines published totals through the last finalized week,
  remaining team days and the requested day's player rows.

The live scoring interval remains five minutes. These changes affect reads,
publication and scheduling. They preserve scoring rules and historical data.

### Rollout and corrections

Deploy Convex before the browser client. To seed or correct published data,
a commissioner can run `frontend:rebuildRankings` with the canonical season ID
in `seasonId` for roster grades, or with empty arguments for the owner ladder.
Rebuild the ladder after retrospective score, power, ownership or award edits
outside the normal workflows. Correcting roster grades also refreshes the next
season if it has a published snapshot. Check timestamps after publication.

### Production parity checks

The December 10–13 replay covered 32 NHL games and 14 fantasy teams. The full
directory, candidate lookup and deployed lookup produced identical matches,
flags, lineup credit, ratings and totals. All 1,221 official player entries
matched. No stored changes were needed across 907 player-day rows. The deployed
lookup returned 682 distinct players in 10 calls, compared with a directory of
3,606. No unlinked-player fallback was needed during this replay.

The deployed scoreboard matched all 21 matchups and 42 power entries in weeks
9–11. The published roster matched all 1,109 grades and ranks. The previous
owner query timed out twice, so the comparison ran the same ladder formula
locally on 16 seasons of production data, including 2,199 matchups and 4,864
team-week lines. All 20 published owners matched.

One observed roster read fell from 2,169,600 bytes before publication to
96,706 bytes after publication. The published owner query read 16,418 bytes
in about 14 ms. Earlier timeouts read over 5 MB each. These are individual
function measurements. Billing also depends on refreshes, caching and traffic.

## Original decisions for the league

**Start with retries and repeated reads. Keep five-minute scoring during live games.**
The operator can repeat an entire date refresh when a later season report fails.
Seven complete daily logs contain 276 nightly failure messages. This is the
clearest opportunity to reduce avoidable work without making scores older.
The manual repair that preceded this review already fixed two Convex timeouts.

| Priority | Decision | Recommendation | Cost or user tradeoff |
| --- | --- | --- | --- |
| 1 | How quickly should a failed nightly report retry? | Approve a separate checkpoint for successful game-day work. Retry only the failed source after 5, 15, 30, then 60 minutes, resetting on success. Alert after three consecutive failures. | A persistent outage can delay season totals by up to another hour. Keep live scores and weekly finalization independent. |
| 2 | Should routine daily refreshes read the full player directory? | Build a narrow lookup by NHL ID, with a separate fallback for unmatched names and roster metadata. Fetch the players on the selected rosters plus official participants. | More reconciliation code. Require identical player matches, flags and lineup outcomes on historical fixtures before switching. |
| 3 | How fresh must roster ranks and career comparisons be? | Publish a small league-wide grades and ranks table after a successful nightly update. Calculate owner rankings after weekly rollover and relevant corrections. | Rankings follow publication. Add a visible “as of” time and rebuild on corrections. Requires schema and deployment work. |
| 4 | Should historical records load automatically? | Keep current badges for now. If cold comparisons dominate normal traffic, put historical examples behind “Compare records” or precompute per-week maxima and ties. | A click reduces discovery. Precomputation adds storage and invalidation work. |
| 5 | How much NHL detail belongs on a player overview? | Keep the season line and game log. Load rolling rank comparisons on demand after confirming a supported NHL date-range source. | One extra interaction. Until then label unavailable peer ranks explicitly and preserve game-log totals. |
| 6 | Should live scoring slow down? | Defer. If the first five changes still leave a meaningful overage, trial ten-minute intervals outside the last hour of games. | At most half as many scheduled live opportunities in that window. Actual savings depend on skipped and overlapping runs. |

## What was measured

The second read-only sample of 1,000 production function executions ran from
11:24:37 to 12:00:32 on December 19. It overlaps the first sample and is counted
once. It includes manual previews, failures, deployment verification and the
season backfill. There were **no browser frontend queries in this window**.
The website findings below come from tracing active routes, hooks and query
implementations. This sample cannot establish normal daily consumption or savings
on an invoice.

| Production function | Executions | Database read MB | Database write MB | Observed detail |
| --- | ---: | ---: | ---: | --- |
| nightlyNhlStats.refreshBatch | 62 | 67.14 | 1.30 | Both timeouts were prior to the repair. The successful apply wrote 944 rows. |
| nightlyNhlStats.provisionIdentity | 28 | 59.96 | 0.01 | 100,742 document reads to check 11 eventual identity writes, including previews |
| nightlyNhlStats.snapshot | 18 | 43.18 | 0 | 21.80 MB of returned data, four cached results |
| data.listPage | 341 | 5.60 | 0 | 145 cached results, 13.21 MB returned |
| maintenanceScope.listWeekRows | 100 | 3.87 | 0 | 4,692 documents read |
| yahooBackfill.listPlayerDayRows | 92 | 3.36 | 0 | 3,835 documents read |
| data.list | 17 | 2.45 | 0 | Largest read was 2.14 MB |
| data.updateById | 230 | 0.28 | 1.59 | 455 document writes |
| maintenanceScope.upsertAggregateRows | 23 | 0.42 | 0.80 | 457 document writes |
| Other calls | 89 | 1.43 | 0 | Includes date pages, season pages and scheduled scans |
| **Total** | **1,000** | **187.68** | **3.69** | **254,321 documents read, 1,867 written, 174 cached results** |

MB means 1,000,000 bytes. The table sums the Convex execution log fields
`databaseIoReadBytes` and `databaseIoWriteBytes`, with rounding per row.
The three nightly functions accounted for 171.59 of 191.37 MB of combined I/O
in this repair window. The logs recorded 47.10 MB of function results.
Result size is useful for detecting oversized responses. It is a different
measurement from billable egress.

The December 12–18 operator logs contain 1,211 dated stage starts, 719
`datesSynced` summaries and 404 summaries with zero updated rows. A summary
can cover several dates. A zero-change check can still detect a stat correction
or repair a previously interrupted aggregate. Preserve those safeguards.
The 276 nightly failure messages span five of the seven dates. December 18
alone contained 85 such messages. These are retry counts, not distinct outages.

### How to assess actual cost

Use the team billing dashboard for the plan, region, included usage, storage,
egress and paid overages. [Convex pricing](https://www.convex.dev/pricing)
separates calls, database I/O, egress, storage and action compute. For scale,
at the listed US Starter overage rates, 10 GB of excess database I/O costs
$2.20 and one million additional calls costs $2.20. The same reductions can
save $0 on a bill that stays within the included allowance. Team usage is
shared. No plan, region, monthly bill or paid overage was assumed for GSHL.
Check [Convex limits](https://docs.convex.dev/production/state/limits) as well
as spend. A single oversized read can break a page on a low-cost deployment.

## Changes made in this review

| Path | Change | Expected effect and limits |
| --- | --- | --- |
| [Home dashboard](../../src/hooks/features/useHomeDashboard.ts) and [owner overview](../../src/hooks/features/useOwnerCommandCenter.ts) | Derive the signing window from already loaded seasons. Skip draft pick, trade market and UFA catalog subscriptions on home. Linked owners retain the pending-offer count from public state. | Removes the home catalog's active-player, contract, team, franchise and optional NHL reads. Also removes up to four team pick subscriptions for linked owners. The full owner screen keeps its data. |
| [Home cards](../../src/components/home/HomeContent.tsx) | Mount power rankings, NHL schedule, NHL standings and bench stats within 240 px of the viewport. Reserve layout space, load immediately without IntersectionObserver, and keep each card mounted after first view. | Short visits can avoid offscreen requests. Large screens may load all cards. This defers data subscriptions and timers, with no claim of a smaller JavaScript bundle. |
| [Locker room](../../src/components/locker-room/LockerRoomContent.tsx) and [career totals](../../src/hooks/main/usePlayerStats.ts) | Request totals only for relevant award winners in owner seasons. Wait for split and award IDs before loading player profiles. Limit each career query to 20 distinct players. | Avoids fetching totals for every split-only player and repeated profile requests as each season arrives. More small calls are possible. The per-player query still reads all their seasons. |
| [Matchup comparisons](../../src/server/performance-records.ts) | Cache completed weeks with a positive completion timestamp for one hour. Key by season, week and completion timestamp. Open weeks retain five minutes. Pause periodic refreshes in hidden tabs. | At sustained demand, one finalized week has one scheduled cache expiry per hour instead of twelve per cache instance. A correction that leaves the completion marker intact can remain stale until revalidation. A new marker selects a fresh key after the calendar refresh. |
| [Injuries](../../src/hooks/main/useInjuryReport.ts) | Pause background requests and resume stale feeds on visibility. | Saves HTTP and upstream work. No direct Convex savings assumed. |
| [NHL reports](../../src/server/nhl-leaders-data.ts) | Use the accepted NHL regular-season filter order and bounds. | The old season filter returned HTTP 400. The updated loader returned 831 skaters and 81 goalies over 19 public report pages. Rolling date requests still returned HTTP 400. |
| [Nightly operator](../../scripts/src/commands/stats/refresh-nightly-nhl-stats.ts) | Advance the expected player list from each confirmed identity mutation. Run each dry-run batch once. | An 11-identity apply avoids 11 extra full snapshots. A 912-player preview without pending identities drops from 30 to 15 batch checks. Applies still preflight every batch, check the expected population, and verify final readback. |

No production changes were issued during this audit. The existing scheduled
operator uses the local checkout, so its next invocation can use operator edits.
The browser and Next.js changes require normal publication. The prior Convex
deployment and backfill are separate from this review.

## Additional findings and safeguards

### Operator and data integrity

- [Scheduled cycle](../../scripts/src/commands/stats/run-yahoo-roster-cycle.ts)
  runs a final-day refresh before the nightly report. Its shared completion
  marker advances only after both succeed. Record date, scoring week and source
  revision separately so retries can resume safely. Preserve the final-game
  gate, correction runs, locked Yahoo rosters and weekly freeze checks.
- [Daily sync](../../scripts/src/domains/nhl/daily-player-stats-sync.ts)
  loads the player directory and week context. At 3,606 players, a full traversal
  takes 73 requests at 50 rows each. Pagination prevents a single large timeout
  but still transfers the whole directory. The same week is read again for
  aggregation. Only reuse a week snapshot when writes and concurrent roster
  changes are accounted for. Keep neighboring days needed for acquisition flags.
- [Nightly mutations](../../convex/nightlyNhlStats.ts) still read every season
  stat row per batch and every player per identity. With 912 players, 15
  preflights plus 15 writes check roughly 27,000 season rows. Consider a
  versioned cohort or staging table only if every writer can invalidate it.
  Keep the current full comparison until that is proven. New fetch timestamps
  and evidence hashes also cause writes on otherwise identical stats. A
  separate run-level provenance record could reduce writes, subject to approval
  of the audit semantics.
- [Scheduled scans](../../convex/crons.ts) include a one-minute notification
  scan and three 15-minute tasks. The 36 notification scans in the sample
  recorded zero database I/O. The three Weekly scans read 0.09 MB combined.
  Keep notification and deadline timing. Recheck on draft night and around
  publication, when the indexed ranges contain work.

### Browser and API

- [Roster](../../src/hooks/features/useTeamRosterData.ts) reads two seasons
  of NHL statistics for grades. [The rank calculation](../../src/lib/utils/features/team-roster.ts)
  uses league-wide fallback grades and tied ranks. Filtering to the selected
  roster would silently change ranks. A compact precomputed league projection
  should pass parity tests for ties, missing grades and previous-year fallback.
- [Home scoreboard](../../src/hooks/features/useHomeScoreboard.ts) loads three
  schedules and three power previews for the horizontal strip. The previews
  repeat season, team and week work. A single bounded strip query could share
  those reads. Alternatively load neighboring weeks on interaction, with tests
  for scroll positioning and keyboard navigation.
- [Owner rankings](../../convex/frontend.ts) loads all owners, seasons, weeks,
  matchups, teams, team awards and team-week stats before compacting the result.
  Its cost grows with league history. Prefer a published leaderboard with
  an explicit invalidation path for awards and retrospective corrections.
- [UFA state](../../convex/ufa.ts) skips odds calculation when no groups are
  open. Open groups can trigger [league-wide odds inputs](../../convex/ufaOdds.ts).
  An authenticated pending-count query keyed by the viewer would avoid that
  work on home. Resolve owner identity on the server and test cross-owner
  privacy. The full signing screen still needs the catalog.
- [Player overview](../../src/hooks/features/usePlayerProfile.ts) starts
  four period requests and reads a season of peers. Each period can require
  several pages of NHL data. Share validated period results across players
  by season, date range and position. Preserve missing data rather than
  displaying failed comparisons as zero.
- [NHL matchup rosters](../../src/server/nhl-matchup.ts) cache by game.
  Multiple games on one day can repeat the same season, team and roster reads.
  Share a date-scoped roster input inside the existing freshness window.
  Keep historical lineup ownership separate from current rosters.
- [Record comparisons](../../src/server/performance-records-data.ts) still
  need three Convex reads per cold comparable week plus calendar, matchup
  and example names. Six weeks per parallel group bounds concurrency only.
  Precomputed records must preserve starter-lineup eras, playoffs, long
  weeks, ties, exclusions and provisional status.
- [Compatibility reads](../../convex/lib/compatibilityRead.ts) sometimes
  collect all indexed candidates before sorting and slicing. A display limit
  alone cannot bound these reads. Add dedicated indexed endpoints for measured
  hot paths. Keep server authorization and existing legacy matching intact.
  Bound public ID arrays at the server after migrating all callers.
- [Performance explorer](../../src/hooks/features/usePerformanceExplorer.ts)
  already gates searches on submission. [The action](../../convex/performances.ts)
  pages larger results. Measure total pages and action duration by filter
  before reducing historical coverage. The draft hub also loads all active
  players for immediate search. Preserve live selection and conflict checks.

## Verification and next measurement

The focused app suite passed 93 tests and the nightly integration suite passed
three. Changed app files passed ESLint, focused TypeScript diagnostics and
the architecture check. The three changed operator files passed focused
TypeScript diagnostics. The repository ESLint configuration ignores scripts.
The earlier full operator check encountered an unrelated `BS` property error in
`scripts/src/domains/aggregation/season-stat-aggregation.test.ts`. No full build,
browser session, production load test or deployment was performed for this review.

After publication, compare a normal game week with the next similar week.
Separate manual repairs, routine ingestion, browser traffic and scheduled jobs.
Record daily database I/O, calls, billed egress, p95 duration, timeouts, retries
and cache hits by function. Compare a guest home visit, linked-owner home visit,
record book, roster, player profile, and first versus repeat matchup visit.
Check that home has no catalog, market or draft-pick subscription, that a guest
has no offer subscription, and that no record-book totals batch exceeds 20 IDs.
Monitor live-score delay, pending offer counts, saved rank parity and completed
checkpoints alongside usage. Keep only aggregate measurements. Never retain
authenticated payloads, headers, credentials or private account data.

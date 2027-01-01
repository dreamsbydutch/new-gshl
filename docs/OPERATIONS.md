# Operations

This page contains the non-obvious setup and production boundaries that are not
better expressed by code or package scripts. Command names and flags live in
[`scripts/README.md`](../scripts/README.md).

## GSHL Web Analytics

Register only `gshlapp.vercel.app` in [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/get-started/) using manual installation. Disable automatic injection and any tag-manager copy. The production Vercel root layout installs one beacon on that exact hostname. Cloudflare handles SPA navigation. Do not send additional route events.

Set these variables in the GSHL Vercel project for Production only, then redeploy.

- `GSHL_CLOUDFLARE_BEACON_TOKEN` is the public 32-character token from this site's snippet.
- `GSHL_CLOUDFLARE_ACCOUNT_ID` identifies the account containing the site.
- `GSHL_CLOUDFLARE_ANALYTICS_API_TOKEN` is a dedicated API token with Account Analytics Read scoped to that account. Keep it server-only. Never use a global key or a NEXT_PUBLIC prefix.

The Next.js site currently sets no CSP. If adding an upstream policy, [allow the manual beacon](https://developers.cloudflare.com/web-analytics/faq/) at `https://static.cloudflareinsights.com/beacon.min.js` in script-src and `https://cloudflareinsights.com` in connect-src. The separate Convex HTTP policy does not serve app pages.

Check for one beacon script on production and none on preview. Navigate between pages and verify RUM requests. Compare **Admin > Dashboard > Visitors** (`/admin?view=health`) with the same hostname and UTC dates in Cloudflare. The 24h view covers a rolling day with partial hours at the edges. The 7d and 30d views include today. Visits are not unique visitors.

### Reviewing traffic

The commissioner dashboard loads on demand. It compares Cloudflare views and visits with the same elapsed window 24 hours, 7 days or 30 days earlier. Prior-period data is optional. Use the chart controls to select a metric, expand the time table or download UTC counts as CSV. Rankings show shares and can be expanded. Cloudflare may sample results and returns up to 100 groups per dimension.

Audience charts show the share within each returned Cloudflare breakdown. Expand the counts for shares against all views. Behavior groups PostHog document loads by UTC weekday and window width. Select a block for hourly totals or a page to inspect incoming and outgoing moves. The error timeline filters search results by UTC hour or day. Performance rates P75 against [Core Web Vitals thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds). These controls reuse the current report locally. No persistent browser IDs, retention estimates or additional events are required. Range changes and refreshes still authenticate and query the providers. Check provider usage and billing limits separately.

PostHog measurements include a coarse window width and the allowlisted document route. Performance shows median, P75 and P95, with selectable P75 history by width or landing page. Older measurements without context contribute to the overall totals. Errors are searchable by route, request ID, function and stack location.

Behavior records visible spans, capped at 30 minutes each, when the normalized route changes or the tab hides. The browser sends batches of up to ten spans when full or hidden. Aggregates use receipt time and exclude unfinished batches. A span includes idle time and is not a unique person or a session. Routes exclude parameters and dynamic identifiers. No additional Convex data or polling is involved.

### PostHog diagnostics

Use a dedicated GSHL project in [PostHog Cloud](https://posthog.com/). Skip the SDK snippet and session replay. Under project settings copy the numeric project ID and project token. In personal settings create a [personal API key](https://posthog.com/docs/api/queries) restricted to this project with only Query Read. Set the following on the GSHL Vercel project in Production and redeploy.

- `GSHL_POSTHOG_REGION` is `us` or `eu`, matching the PostHog project URL.
- `GSHL_POSTHOG_PROJECT_ID` is the numeric ID.
- `GSHL_POSTHOG_PROJECT_TOKEN` is the project token for capture.
- `GSHL_POSTHOG_READ_KEY` is the private Query Read key. Keep all four settings server-side.

Stay on the free plan without enabling paid usage. If billing is enabled, set [billing limits](https://posthog.com/docs/billing/limits-alerts) for Product Analytics and Error Tracking before enabling collection. Check query usage too. GSHL does not configure billing automatically.

The Next.js production endpoint forwards only validated measurements and sanitized errors. It uses ephemeral random identifiers, disables person processing and GeoIP, and sends no raw messages, account fields, URL parameters or session recordings. No analytics SDK, automatic page views, log stream or Convex diagnostics storage is needed. The browser limits errors to ten per document. A best-effort server limit accepts 120 events per minute per instance. Without all settings the endpoint discards reports and the dashboard shows a setup notice.

Verify `gshl_measurement` in PostHog after loading the production site and `$exception` when a browser failure occurs. The commissioner report uses two bounded [queries](https://posthog.com/docs/api/queries) per refresh. It shows screen and viewport sizes in CSS pixels, 75th percentile load and Web Vitals, and browser errors with stack locations and available Convex request IDs. It flags truncation after 2,000 measurement batches or 500 errors. Search Convex logs manually for server details. Normal GSHL authentication still checks the user account.

Publish Next.js before retiring the old Convex traffic functions and cron. Removing the schema definition does not purge existing documents. Review legacy data separately before any deletion. Do not deploy a backend that drops the live trade block features missing from main.

## Stat worker

`convex/statWorker.ts` refreshes stats inside Convex: NHL stats, Yahoo lineups,
nightly season totals, NHL season stats, open-week corrections and the weekly
rollover. It runs the operator package's own code through
`scripts/src/hosted/`. `scripts/src/domains/yahoo/stat-cycle.ts` decides what
runs and when, for both Convex and `run-yahoo-roster-cycle.ts`.

A cycle runs every five minutes during games, when a game starts, and otherwise
hourly. Each finished stage saves its progress, so a stopped cycle repeats only
its current stage. Failures retry after 5, 10, then 20 minutes. A cron restarts
a broken chain every 15 minutes.

| Mode       | Effect                                                    |
| ---------- | --------------------------------------------------------- |
| `off`      | Nothing runs.                                             |
| `practice` | Every due stage runs, but writes are counted and dropped. |
| `live`     | Stats are written.                                        |

Only one writer may run. Disable the operator PC's scheduled task, and let its
last cycle finish, before choosing `live`. Going live needs that task's
checkpoint file without `scopeKey`, because a practice checkpoint claims work
that was never written.

```bash
npx convex run statWorkerState:report
npx convex run statWorkerState:setMode '{"mode":"off"}'
npx convex run statWorkerState:configure '{"mode":"live","seasonId":"ID","leagueId":"ID","startDate":"DATE","endDate":"DATE","nhlEndDate":"DATE","checkpoint":{}}'
npx convex run statWorker:rehearse '{"stage":"season totals","date":"DATE","season":{},"checkpoint":{}}'
```

`rehearse` runs one stage by hand, in any mode, and writes nothing. Its `season`
takes the same season fields as `configure`.

To return to the PC, set the mode to `off`, copy `state.checkpoint` from the
report into the PC's checkpoint file beside its `scopeKey`, then enable the
scheduled task.

Player days removed after a Yahoo lineup change are saved to Convex file storage
first and read back. `statWorkerBackups` lists the files.

Node actions have 2 GB of memory (`convex.json`), which needs Convex CLI 1.52 or
newer. Deploying bundles the operator package, so run
`npm ci --prefix scripts` first. After changing `player-day-impact.js`,
`period-impact.js` or `PowerRankingsAlgo.js`, run
`npm --prefix scripts run hosted:sources`.

## Admin dashboard

Commissioners open **Admin > Dashboard** to see data problems, stale feeds, cron
jobs, Convex use, site speed, browser errors and visitors. The status tiles cover
the last 24 hours; the reports below them follow the selected period.
`convex/health.ts` owns the stored part and `/api/admin/traffic` reads the rest.
Its crons run only where `GSHL_AUTOMATION_ENABLED` is `true`.

- **Data checks** run five times a day, when the page opens after 20 minutes, and
  from **Check now**. They compare rostered player stats with NHL box scores,
  team days with their starters, and standings with results. A problem stays
  open until a later check no longer finds it.
- **Function monitoring** runs every 10 minutes. It adds Convex's execution log
  into hourly totals by function and caller. Convex keeps about 1,000
  executions, so a busy period can lose some; the page says how much. Billed
  totals come from Convex and are complete.
- **Stat worker reports** come from the stat worker in `live` mode, or from
  `run-yahoo-roster-cycle.ts --apply` when the operator PC runs it.
- **API speed and website transfers** come from visitors' browsers through
  PostHog as `gshl_requests` events with route names only.

Function monitoring needs one secret. In the Convex dashboard, open the
production deployment's settings, generate a deploy key limited to
`deployment:logs:view` and `deployment:usage:view`, and save it in Convex as
`GSHL_CONVEX_METRICS_KEY`. Never use the key that deploys. Without it the page
still runs data checks and notices when crons stop.

A new cron belongs in `WATCHED_CRONS` too; `convex/crons.test.ts` fails
otherwise.

## Runtime configuration

Common local names are listed in `.env.example`; the complete Next.js contract
is `src/env.js`. Scripts also read command-specific settings directly from
`process.env`.

Configuration belongs to its runtime:

- Next.js: Auth.js, Google OAuth, Convex URL/JWT bridge, UploadThing, and any
  server-side Convex secret.
- Convex: server secret, auth issuer, browser-worker secret, web-push keys,
  Newsroom OpenAI key/model, and Yahoo OAuth credentials.
- Operator machine: exact Convex target, browser path,
  Yahoo browser/cookie inputs, and optional archive path.

Production operator scripts require an explicit production identity such as
`CONVEX_PROD_URL`, production deployment metadata, or a deploy key. They do not
silently treat `NEXT_PUBLIC_CONVEX_URL` as production.

Secret values never belong in source, Markdown, reports, command transcripts,
or screenshots. Rotation requires updating every runtime that shares the
credential; rotating Yahoo's client secret also requires reconnecting Yahoo.

## Player-day performance index

Player-day leaderboards require `playerDayPerformanceIndex` and a completed
`playerDayPerformanceCoverage` record for each season/source. Browsing never
builds the index or falls back to scanning source records. Normal operator
writes and archive mutations maintain the derived rows transactionally.

After the schema and functions are deployed, the authenticated operator mutation
`playerDayPerformanceIndex:prepare` accepts `seasonId`, `source`
(`playerDayStatLines` or `playerDayHighlights`), and the server secret supplied
from the operator environment. Omit `apply` for a read-only readiness check;
`apply: true` explicitly starts/resumes the additive, scheduled 100-row batches.
Check readiness again after completion. Repeating an already completed build is
a no-op. Prepare only the relevant source: live rows for live seasons, highlights
for archived seasons. This one-time backfill reads existing rows and writes one
compact numeric projection per source row; it does not change source statistics.

Indexed `Rating` scores are the displayed 0–100 grades. After a change to that
projection, run `prepare` with `apply: true, rebuild: true` for each prepared
season and source. A rebuild regrades every row, then removes index rows whose
source no longer exists. That season's player-day leaderboard is unavailable
until the rebuild finishes. Completing an archive restore starts the same
rebuild for the live rows. Deploy Convex before updating an operator checkout:
the server decides whether a stored calibrated grade survives a write.

Unfiltered leaderboards read at most 100 candidates per position group per
season and hydrate only the final 100 combined winners. Date-filtered searches
read at most 1,001 compact rows per season and refuse ranges exceeding 1,000;
shorten the range or remove the date filter.

## Leaderboard snapshots

Every other leaderboard and record ranks a compact copy of one season's stat
table: `performanceSnapshots` holds its state and `performanceSnapshotColumns`
one JSON column per field. A request reads only the columns it ranks, up to 10
seasons per query, then loads the final 100 source rows. No preparation is
needed. The first request for a season scans the table once and stores the copy.

A write to a source row retires that season's copy in the same transaction. A
new mutation that changes a ranked column of a weekly, split, total, NHL or team
stat table must call `invalidatePerformanceSnapshot`, unless it already calls
`syncPlayerDayPerformanceIndex` with the new row. A changed season calendar or
rating formula also rebuilds the copy. Rows edited in the Convex dashboard or
loaded with `convex import` bypass this: set the season's
`performanceSnapshots.status` to `idle` afterward.

## Published page data

These copies replace large reads. Without one, the page reads its source rows,
so a missing copy is slower but still correct.

- `rosterTenures` holds each team's roster days as date ranges for draft
  history. The nightly ranking job adds finished days for the active season. A
  changed roster day moves `rosterTenureProgress.through` back to the day before.
- `nhlSeasonRatings` holds the grades used by waivers, the trade block and roster
  rankings. `publishPeerRanks` writes it and any NHL stat line write removes it.
- `activityDays` supplies grouped activity. Missed starts are not stored there,
  so ungrouped requests still read player days.

`frontend:prepareDashboard` with a season list also publishes roster tenures.
Rows edited in the Convex dashboard or loaded with `convex import` do not update
these copies: delete the season's `rosterTenureProgress` row, then run it again.

## Browser stat reads

The `frontend` stat lists reject requests without an indexed scope
(`STAT_SCOPES` in `convex/frontend.ts`) and requests that would read more than
4,000 rows. Player days need a week, a season and player, or a season and date.

## Deployment surfaces

The web app and Convex deploy independently.

Local Next.js development can use the production Convex URL; it does not require
a separate Convex dev deployment or a running `convex dev` process. Keep the
unused development deployment paused in Convex deployment settings. Pausing
retains data and skips crons; queued scheduled jobs can run if it is resumed.

Code-defined crons are opt-in: set `GSHL_AUTOMATION_ENABLED=true` **in the
production Convex environment before deploying**. Leave it unset on dev and
preview deployments. Without it, deploying registers no cron jobs (including
notifications, UFA resolution, previews, and Weekly editions).
This gate controls cron registration, not manually invoked functions or work
already queued with the scheduler. Editing local code does not stop deployed
jobs; pause the unused deployment to stop its execution immediately.

For an active dev deployment used only for UI testing, set
`GSHL_SCHEDULED_FUNCTIONS_ENABLED=false` in its Convex environment and deploy the
guarded backend. This also prevents cron registration and rejects attempts to
schedule delayed work, including draft timers and notification delivery. Mutations
that require a timer fail without committing their changes. Leave the flag unset
in production to preserve scheduling. Check and cancel any previously queued
functions separately; changing the flag does not cancel existing work. Keep
`GSHL_AUTOMATION_ENABLED` unset or false in dev as well.

The automatic template Weekly scanner publishes each milestone once. Existing
editions, including hidden and edited editions, are skipped before loading
source data. Use manual regeneration for corrections to an existing issue.

- `npx convex codegen` regenerates local bindings without deploying.
- `npx convex dev` pushes and watches the configured development deployment.
- `npx convex deploy` deploys functions and schema to the selected target and
  removes live functions this checkout lacks. Use `gshl-convex-deploy`.
- A pushed `preview/*` branch triggers Vercel through the GitHub integration;
  use `gshl-preview-pr` for the complete handoff.

The repository does not encode production Vercel project settings, domains,
promotion, or rollback. Confirm targets and hosted environment values in their
own services. Deploying Convex activates code-defined crons, so review
`convex/crons.ts` first.

## Data operations

Matchup previews use the existing Convex Newsroom `OPENAI_API_KEY` and
`OPENAI_NEWSROOM_MODEL`. Two UTC cron slots dispatch once daily at 4 a.m.
Eastern, accounting for daylight saving time. Each missing team preview is
written when its matchup starts in less than 96 hours. Published copy is
preserved; failed or abandoned attempts can retry the following night.
New previews are one shared conversation between both assigned franchise beat
writers (or their legacy reporter-directory assignments). The home writer
opens six alternating turns (three responses per writer), followed by one editorial
prediction. The target is 285–325 words for the complete preview, with a hard
ceiling of 400 including speaker labels and the final prediction. Full names
appear in the article byline; every turn uses only the writer's first name. Replies carry
the previous writer's argument forward, with a warmer tone, sincere concessions
and only occasional light teasing rather than sharp bickering. Turns usually
contain 40–55 words in two or three sentences, with a hard cap of 65 words each.
Stat references use plain wording such as "last week", "last two weeks" or
"two weeks ago", matching the evidence's actual period as of writing. Rolling
seven-day player totals use "over the past week"; the preceding slice is "the
week before". Combined fourteen-day totals can use "over the last two weeks".
Avoid technical sample labels and do not present older data as last week's.
Both writers retain
their stable voices, loyalties and evidence-grounded arguments. No shared
preview is published without both assigned writers or valid copy. Already
published individual articles and queued legacy pairs retain their old format;
new matchups queue only the home-owned shared article.

Preview evidence includes current rosters, recorded player form over the last
14 days, completed results from the last 60 days and the latest ten recorded
franchise head-to-head meetings. History reads all stored franchise team
instances and sorts by matchup date, never database creation/import order.
Older results are explicitly historical context, not current momentum. Evidence
includes the recorded meeting count and earliest meeting date; these describe
stored coverage, not independently verified archive completeness. Exceeding the
history read bounds fails generation instead of silently truncating its source.
Injury-reserve designations are not treated as medical diagnoses. Articles are
kept on the matchup page alongside live games through the first Tuesday night
on or after the matchup's start date, then deleted at midnight Wednesday
Eastern, with nightly cleanup as a fallback. Generation and publication still
stop when the matchup starts; retained predictions are the original pregame
copy. The public query hides expired articles even if cleanup is delayed.
Legacy start-time expiry jobs reschedule retained copy to the new cutoff.
Deploying the Convex schema and functions activates this
workflow. Generating local bindings alone does not activate it.

Use `gshl-data-operations` for any live or potentially destructive command. The
standard sequence is exact target and scope, current `--help`, narrow dry run,
reviewed counts/samples/conflicts, authorized apply, then an idempotency or
parity rerun.

Most scripts default to production Convex selection even though writes normally
require `--apply`. On Windows, use `npm.cmd run <command> -- --flag` for
argument-bearing commands. Commands containing `node --use-system-ca` require a
Node runtime that supports that option; Node 20 does not.

High-risk exceptions:

- `data:clearTables` and `data:splitLegacyAwards` mutate immediately.
- archive source deletion and replacement/conflict flags require independent
  backups and explicit confirmation.
- `stats:aggregate-season --apply` removes stale derived rows unless told to
  preserve them.
- player-bio sync can clear managed fields and deactivate guarded stale players.

The completed-season player-day archive defaults to
`.local-data/gshl-history.sqlite`; deletion first creates a Convex snapshot.
`.local-data` and OneDrive synchronization are transport, not retention. Keep a
separately verified copy before deleting or replacing source data.

## Managed jobs

Browser, operator, schedule, and pipeline entry paths share
[`convex/lib/jobLifecycle.ts`](../convex/lib/jobLifecycle.ts); authorization
remains in each entry path. Active runs block identical scope keys only, not
overlapping season/week scopes. Both retry paths preserve cursor, progress,
arguments, apply mode, and pipeline provenance in a new run; child runs and
external tasks stay with the old run. Repeated cancellation is idempotent, and
late completion or external handoff cannot revive a terminal run.

Managed jobs store runs, events, artifacts, child runs, scope locks, and
external browser tasks. Several processors are still parity/scaffolding paths,
not proven replacements for their local commands. They start only on request;
there is no recurring schedule.

The active-season pipeline runs NHL sync, aggregation, player/team ratings,
power, standings, awards, and weekly-edition generation as child jobs. Inspect
children and artifacts instead of relying only on the parent summary.

External jobs may pause in `waiting_external`. The worker in `scripts/` leases
allowlisted tasks using `CONVEX_URL`, `BROWSER_WORKER_SECRET`, and
`BROWSER_EXECUTABLE_PATH`; it captures bounded source data but does not write
league tables itself.

The admin **Update players from PuckPedia** button starts an applied
`puckpedia-player-bio-sync` job. The browser worker captures complete current
and next-season directories before Convex processes bounded batches. Convex
updates source-backed player bios and current NHL terms, upserts NHL salary
projections, and reconciles `nhlContracts` / `nhlContractSeasons`. It preserves
GSHL ownership, multi-position eligibility, and historical contracts. Identity
conflicts and incomplete contract data are skipped with warning events and
counts in the job list. Retry safely resumes through idempotent writes.

The worker must be online for this button. `BROWSER_USER_DATA_DIR` selects its
persistent browser profile. This workflow needs PuckPedia's search interface;
a verification challenge or incomplete directory fails the job rather than
reporting a successful refresh. It does not enable recurring schedules.

UFA offer groups resolve on their own deadline timers, and finalizing a week
queues its edition. Hourly crons recover missed UFA deadlines and failed writing,
and publish dated milestone editions. Weekly editions wait for the operator's noon Toronto finalization marker; provisional rollover begins at 03:00 and remains correctable until that final handoff.

Commissioner contract creation and UFA finalization share
[`convex/lib/contractSigningTransaction.ts`](../convex/lib/contractSigningTransaction.ts)
inside the originating mutation. It validates all covered teams and signing
picks before writing the contract, player assignment, pick reservations, and
first covered lineup. Authorization, contract terms, and UFA winner and offer
finalization remain in their owning handlers; no separate transaction is added.

## Yahoo OAuth

The Convex Yahoo connection currently supports authorization, encrypted token
storage/refresh, and read-only hockey-league discovery. It does not import
league data and is separate from existing scraper workflows.

1. Set `YAHOO_CLIENT_ID` and `YAHOO_CLIENT_SECRET` in the intended Convex
   deployment. `YAHOO_APP_ID` is optional metadata.
2. Deploy the schema/functions, then run internal action
   `yahoo:connectionStatus` and register its `callbackUrl` exactly in Yahoo. It
   uses `https://<deployment>.convex.site/yahoo/callback`.
3. Run `yahoo:beginConnection`, open its private one-use URL within ten minutes
   in the same browser, and approve Fantasy Sports read access.
4. Run `yahoo:checkConnection`, then repeat with `forceRefresh: true`. Confirm
   the expected hockey league and token renewal before building an importer.

Tokens in `yahooConnections` use AES-256-GCM with a key derived from the client
secret. Public responses omit tokens and provider errors. Development and
production have independent connections. Run internal mutation
`yahooConnectionStore:disconnect` to remove stored state; revoke the grant in
Yahoo separately when required.

## Verification and diagnosis

Use the change-sized policy in `AGENTS.md`: changed-file lint, nearest tests,
and broader gates only for affected contracts. Package-wide command existence
does not make the command necessary.

When diagnosing runtime failures, identify the boundary first: browser,
Next.js, Convex, operator command, external source, or worker. Then
confirm the exact target and configuration names without printing values.
Inspect the smallest relevant run/event/artifact or direct test. Distinguish
source capture from league-table mutation and upload completion from deployed
behavior.

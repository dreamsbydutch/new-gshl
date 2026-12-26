# GSHL

GSHL is the web and operations platform for the Gem Stone Hockey League. It
combines a public league site, authenticated owner and commissioner tools,
Convex data, and local hockey-data workflows.

## Start

Use Node 20 and npm 10 for the root application:

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

`NEXT_PUBLIC_CONVEX_URL` is required for browser data. Google sign-in also
requires the Auth.js and Convex JWT settings declared in `src/env.js`. Keep real
values in local or hosted secret stores, never in Git.

The repository itself is the command index:

- root app and checks: `package.json`
- operator commands and flags: [`scripts/README.md`](scripts/README.md)
- production/runtime setup: [docs/OPERATIONS.md](docs/OPERATIONS.md)
- ranking and power behavior: [docs/RANKING.md](docs/RANKING.md)
- agent working rules: [AGENTS.md](AGENTS.md)

## Architecture

```text
Browser
  -> Next.js route
  -> feature component
  -> feature hook
  -> main Convex hook
  -> Convex query or mutation

Operator machine
  -> scripts command
  -> pure domain reconciliation
  -> Convex, browser, or source integration
```

Convex is the application database and API. Operator commands use Convex for
league records and SQLite for completed-season archives.

The [architecture checker](scripts/check-frontend-architecture.mjs) keeps route
composition free of React state/lifecycle hooks, browser query and navigation
hooks, direct data/cache integrations, and inline fetching. Routes may compose
UI, metadata, redirects, request adapters, and server auth guards. `route.ts`
handlers retain integration access; client error entries may use `useEffect` for
logging. The [route fixtures](tools/tests/frontend-architecture.test.mjs) document
these rules and exceptions. These are targeted static checks, not proof that all
business logic has left `src/app`; indirect calls and computed module access
still require review.

| Area             | Responsibility                                                     |
| ---------------- | ------------------------------------------------------------------ |
| `src/app`        | Routes, layouts, metadata, loading, and API handlers               |
| `src/components` | Feature UI and shared primitives                                   |
| `src/hooks`      | Feature view models and stable Convex/navigation access            |
| `src/lib`        | Pure utilities, shared types, auth, cache, and Convex access       |
| `convex`         | Schema, browser APIs, transactions, authorization, jobs, and crons |
| `scripts`        | Imports, repairs, reconciliation, rebuilds, parity, and archives   |

The primary data contract is `convex/schema.ts`. Browser access normally enters
through `convex/frontend.ts`; atomic workflows such as draft, UFA, and weekly
editions live in focused Convex modules. The official league rules are
`src/content/rulebook.ts` and render at `/rulebook`.

Next.js serves original image URLs directly to avoid Vercel image transformations.
Compress logos and icons before adding them to `public/` because display dimensions
do not reduce download size.

## Development expectations

Production builds run cached runtime-source lint before compilation, keeping
typed ESLint and Next's TypeScript checker out of memory at the same time. Both
use `tsconfig.build.json` for app and backend types; test files are covered by the
broader repository lint/check scripts and root TypeScript config. The build
profiler uses the same pipeline, with elapsed times printed for each stage.
Build stages get a 3 GiB Node heap allowance to give typed validation room beyond
the smaller automatic heap limits on low-memory hosts.

Read [AGENTS.md](AGENTS.md) before changing the repository. In particular:

- preserve unrelated work in a dirty tree;
- enforce sensitive authorization inside Convex handlers;
- edit authoritative ranking files in the operator runtime;
- treat production writes and deployments as separately authorized operations;
  and
- lint changed files and run focused tests instead of routine repository-wide
  gates.

Decision and investigation artifacts are kept separate from the project guide:

- [GSHL relaunch proposal](docs/proposals/gshl-relaunch-owner-proposal.md)
- [Relaunch salary analysis](docs/proposals/gshl-relaunch-salary-analysis.md)
- [Salary-cap upgrade report](docs/product/salary-cap-upgrade-report.md)
- [Draft reliability investigation](docs/operations/draft-reliability.md)

Proposals are discussion material, not implemented behavior or active rules.

## Open Market

Active owners and commissioners with a linked team can list players or eligible
draft picks, browse waivers and compare trade packages. Use Yahoo Fantasy for
waiver claims and trades. The app blocks waiver additions, trade proposals,
responses and commissioner recording while Yahoo handles transactions.

Waivers follow the active season. Offseason signing odds use the same league
rating population and scoring rules for display and resolution. Market reads
reject oversized results instead of silently dropping entries. The limit is
5,000 rows per player pool, listing query or pending trade scan.

## My Team history

History follows the selected owner across teams. Seasons links to league
standings and stacks playoff games by round with the opponent logo and the
selected team's score first. Future seasons are hidden.

Captain estimates the opening choice using the opening-day roster, or the
draft roster when daily history is unavailable. Each skater starts with the
previous NHL season’s overall talent rating (65 if missing). An NHL captain
earns nine points and an alternate five. Current-season games, points and
ratings never affect the ranking.

An eligible captain returning to the same owner the following season keeps
the C unless another opener leads by more than eight points. The advantage
resets after a gap. Draft rounds one through nine earn 12, 10, 8, 6, 5, 4,
3, 2 and 1 points respectively. Later rounds and signing slots earn zero.
Opening-day salary earns one point per $1 million, capped at 12. Only the
higher of salary and draft points counts.

Longevity adds at most four points.
Each of the last two consecutive seasons spent with the owner earns one point
if the player stayed through the last roster and reached half the longest
tenure, or matched the longest tenure. A two-year playing contract in effect
on opening day adds one point and a three-year deal adds two. Overlapping
contracts use only the highest bonus.

The column shows the highest-ranked opener still on the roster. Repeated
regular-season adds and any recorded drop by that team disqualify a player,
even after a return. A trade requires later roster evidence. Only if no
eligible opener remains can another skater with at least half the longest
roster tenure take over. New arrivals without a saved prior rating use 65.
NHL letters come from the first 30 regular-season games per year in the
[NHL roster reports](https://www.nhl.com/scores/htmlreports/20262027/RO020001.HTM)
for 2014–15 through 2026–27. Injuries and rotating letters can leave gaps.

With a verified production `CONVEX_PROD_URL`, run
`node --import tsx tools/season-captains.mjs` to refresh the local snapshot
from public queries. Review the season counts and diff before committing.
Previews use the production snapshot because development history is incomplete.
Production follows active roster updates. Refresh on opening day to capture
the roster, prior NHL ratings, returning captains, draft picks and contract terms. After each season, refresh the
snapshot to archive its final selections and update the NHL letters for the
new season.

Row colors prioritize Cup wins, finals, the Presidents' Trophy and conference
titles in that order. Trophies under the year show each award won. A silver
medal marks a confirmed Cup final loss.
Seasons, Records and Trophies use the recorded award owner, falling back to
the historical team only when the award has no owner. Cup wins include archived
awards. When game results are missing, final standings determine whether a team
qualified (Qualified\*), including the top eight in 2019-20. Completed seasons
without evidence of a berth show DNP. Trophies lists awards by season.
Matchups lists active and former opponents, including owners with no recorded
games. Search by owner or team and select opponents to compare records.
Use More filters for seasons, individual rounds, venues and results.
Games can match any choice in a group and must match every active group.
Counts reflect the other filters. Select head-to-head records to add or
remove opponents while keeping the other filters.

Records opens on All seasons, ranking individual player seasons for the
selected owner by points for skaters and wins for goalies. Choose a year to
narrow the table. Career sums the same season records by player and stage,
recalculating goalie rates from totals. Cup, All-Star and trophy columns sort
by count.

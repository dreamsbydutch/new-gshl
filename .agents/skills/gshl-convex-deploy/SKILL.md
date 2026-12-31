---
name: gshl-convex-deploy
description: >-
  Deploy or prepare GSHL Convex functions, schema, indexes or crons to
  production, decide whether Convex or the web app ships first, or investigate
  live functions that differ from main.
metadata:
  short-description: Deploy Convex without dropping live functions
---

# GSHL Convex deployment

`npx convex deploy` replaces the entire live function set with this checkout. A
function that is live but absent here is deleted. Production has run code that
was never on `main`, so prove parity before every deploy.

The web app deploys separately: merging or pushing to `main` publishes it through
Vercel, with no Convex step. Runtime flags and cron gates are in the
[deployment surfaces](../../../docs/OPERATIONS.md#deployment-surfaces) section.

## 1. Compare with production

Fetch and confirm the checkout is current with `origin/main`, then from the
repository root run this read-only check:

```text
node .agents/skills/gshl-convex-deploy/scripts/compare-live-functions.mjs
```

- **Live but missing here** (exit 1): stop. Port the function, or prove nothing
  calls it. Callers include the published web app, operator scripts, crons and
  the scheduled worker in the sibling `gshl-stat-worker` checkout.
- **Here but not live**: the deploy adds these. Any marked `web` must be live
  before the web app that calls them.

The script compares names only. Review changed arguments, return shapes and
bodies in `git diff` against the last deployed commit.

## 2. Choose the order

- Adding functions or optional fields: Convex first, then the web app.
- Removing or renaming: publish the web app that stopped calling them, then
  remove them from Convex. Keep the old function alive in between.
- Both at once: add, publish web, remove, as separate deploys.
- Narrowing the schema: migrate stored rows first (`gshl-data-operations`),
  because a deploy fails when existing documents do not validate.

## 3. Dry run

`npx convex deploy --dry-run` type-checks and prints schema and index changes
without deploying. Account for every index it deletes. For changes to
`convex/crons.ts`, confirm `GSHL_AUTOMATION_ENABLED` is `true` in production:
without it a deploy unregisters every cron.

## 4. Deploy and verify

Deploy only when the user asked for a production deploy. Report the target,
added and removed functions and index changes, then run `npx convex deploy`.

Done means the comparison rerun shows no differences, one changed function
returns the expected result from production, and the report states which web
commit still has to ship.

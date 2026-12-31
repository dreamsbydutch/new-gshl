---
name: gshl-data-operations
description: >-
  Run or change GSHL operator commands under scripts/: imports, backfills,
  repairs, regrades, publications, archives, Yahoo/NHL/PuckPedia sources. Use
  before any command that may read or write live Convex data.
metadata:
  short-description: Operate GSHL data commands safely
---

# GSHL data operations

**Commands target production unless told otherwise.** They refuse to fall back
to a development URL; only `GSHL_CONVEX_TARGET=development` selects one.

## Find the command

`scripts/README.md` is about 28k tokens. List its headings with
`grep -n '^##' scripts/README.md` and read the one section you need.

Many current operations are not npm scripts. `scripts/package.json` lists the
wrapped ones; the rest are files under `scripts/src/commands/`, run from the
repository root with `node --import tsx <file>`. Trace the entry point through
`domains` to `integrations` until inputs, target selection, writes and dry-run
behavior are accounted for.

## Run protocol

For a write-capable command:

1. State the exact deployment, season/week/date scope, source and proposed
   writes.
2. Read the command's current `--help`. In Windows PowerShell use `npm.cmd run
   <command> -- --help`, because `npm.ps1` can swallow forwarded flags. Commands
   using `--use-system-ca` need Node 22.15 or later.
3. Run the narrowest dry run. Review counts, samples, unmatched identities,
   conflicts, deletions and replacement plans.
4. Apply only when the user authorized this write and the target matches step 1.
5. Repeat the dry run or parity check until it shows zero remaining changes or
   the intended delta.

Check that a scheduled job (the 05:00 Toronto nightly ratings run, the stat
worker, managed Convex jobs) is not writing the same scope at the same time.

If the dry run fails because a Convex function is missing, the code and the
deployment have diverged: use `gshl-convex-deploy`.

## Hard stops

These need explicit authorization for the exact target plus a verified
independent backup. `.local-data/` and OneDrive sync are not backups.

- The Convex mutations `data:clearTables` and `data:splitLegacyAwards` write
  immediately, with no dry run.
- `--delete-source`, `--replace-existing-archive` and `--replace-conflicts`
  destroy or overwrite stored rows.
- `stats:aggregate-season --apply` deletes stale derived rows unless
  `--preserve-stale` is set.
- `player-bios:sync --apply` can clear managed fields and deactivate eligible
  stale players.

`CONVEX_SERVER_SECRET`, cookies, OAuth material, headers and authenticated page
contents stay out of output and artifacts.

## Changing a command

Keep parsing and reconciliation pure, with Convex, browser, filesystem and
network access at integration boundaries. Preserve throttling, retries,
allowlists, dry-run defaults and secret redaction. Run the direct tests that own
the changed behavior; add the scripts type-check or a grouped suite only when
shared types or behavior changed.

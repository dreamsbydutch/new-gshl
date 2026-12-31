---
name: gshl-preview-pr
description: >-
  Publish completed work as an isolated preview/* branch, Vercel preview, and
  GitHub pull request. Use only when the user explicitly requests this complete
  preview-PR handoff.
metadata:
  short-description: Publish completed work as a preview PR
---

# GSHL preview pull request

The outcome is one `preview/<goal-slug>` branch containing only the current
task's completed work, coherent commits, a successful Vercel preview for the
exact pushed HEAD, and a PR that links to it. The request authorizes this flow;
it does not authorize force-push, merge, production promotion, Convex deploys,
settings changes, or branch deletion.

## 1. Prove ownership and base

Record the current branch, `HEAD`, upstream, default branch, status and staged
diff. Classify every dirty path or hunk as task-owned, pre-existing, or mixed. A
dirty path is not proof of ownership.

Stage only explicit reviewed paths or hunks. Keep credentials, environment
files, authenticated captures, `.local-data`, `.vercel`, archives and unrelated
work out. If ownership or dependency closure cannot be proven, stop before
committing and ask for the missing scope.

Fetch `origin`, choose the actual integration base, and verify ancestry. When a
mixed working tree could affect verification, use a temporary worktree holding
the base plus only the owned patch.

## 2. Create the branch and commits

Create a valid, unused `preview/<outcome-slug>` from the recorded base. Resume
an existing branch only when its base, commits and PR prove it is the same task.

Plan commits by reviewable outcome and dependency. Keep implementation with its
tests, and manifests with generated lockfiles. For every commit:

1. stage explicit paths or reviewed hunks;
2. inspect the full staged diff, `git diff --cached --check`, and scan for
   secrets and artifacts;
3. commit with hooks enabled; and
4. confirm remaining changes retain their expected ownership.

The final `BASE...HEAD` diff must contain every intended change and nothing
else.

## 3. Verify and push

Run change-sized checks against the exact committed tree and keep the commands
and results for the PR. Publish a known failure only when the user explicitly
wants a diagnostic draft PR.

```text
git push --set-upstream origin preview/<goal-slug>
```

The GitHub integration creates the Vercel deployment, so the push is the only
deploy step.

If the diff touches `convex/`, run the comparison in `gshl-convex-deploy`. The
preview reads an existing Convex deployment, so pages that call functions not
yet live will fail there. Record the required deploy order for the PR.

## 4. Resolve the preview and create the PR

Run this once, in the background when the harness supports it, instead of
polling by hand:

```text
node .agents/skills/gshl-preview-pr/scripts/wait-for-preview.mjs
```

It confirms `origin` holds this HEAD, waits up to 15 minutes, and prints the
branch, SHA and URL as JSON. Use that URL unmodified. Exit 1 is a failed
deployment, 2 a wrong branch or SHA, 3 a timeout: report it and stop. A
production URL or another commit's preview is never a substitute. If the preview
asks for a Vercel sign-in, deployment protection is on and the URL is still
correct.

Update the branch's existing PR or create one with explicit base and head. Match
recent merged titles: one plain sentence on what changes for the user. The body
contains:

- the problem and outcome;
- the preview link and short commit SHA;
- the change groups, when there is more than one;
- exact verification results and omitted checks;
- Convex deploy order, when `convex/` changed; and
- migrations, risks, limitations and excluded scope.

Inspect the final PR's base, head, title, body and preview link, and link it to
the T3 Code thread when that tool is available. Report the branch, commits, PR,
preview, checks and any unrelated local changes left behind. Merging is a
separate request.

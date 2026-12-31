#!/usr/bin/env node
// Wait for the Vercel preview of one exact pushed commit. Reads GitHub only.
//   node wait-for-preview.mjs [--branch preview/x --sha <full sha>] [--minutes 15]
// Defaults to the current branch and HEAD. Prints one JSON line when ready.
// Exit 0: ready. 1: the deployment failed or is inactive. 2: wrong branch, SHA
// or arguments. 3: timed out.
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const run = (command, ...args) =>
  execFileSync(command, args, { encoding: "utf8", timeout: 30_000 }).trim();
const stop = (code, message) => {
  console.error(message);
  process.exit(code);
};

const options = {};
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 2) {
  if (!["--branch", "--sha", "--minutes"].includes(args[i]) || !args[i + 1])
    stop(2, "Usage: wait-for-preview.mjs [--branch B --sha SHA] [--minutes N]");
  options[args[i].slice(2)] = args[i + 1];
}
const minutes = Number(options.minutes ?? 15);
if (!(minutes > 0)) stop(2, "--minutes must be a positive number.");

let branch, sha, repository;
function remoteSha() {
  return run("git", "ls-remote", "origin", `refs/heads/${branch}`).split(
    /\s/,
  )[0];
}
try {
  branch = options.branch ?? run("git", "branch", "--show-current");
  sha = options.sha ?? run("git", "rev-parse", "HEAD");
  if (!branch.startsWith("preview/"))
    stop(2, `Not a preview branch: ${branch || "(detached HEAD)"}`);
  const remote = remoteSha();
  if (remote !== sha)
    stop(
      2,
      `origin/${branch} is ${remote || "missing"}, not ${sha}. Push first.`,
    );
  repository = run(
    "gh",
    "repo",
    "view",
    "--json",
    "nameWithOwner",
    "--jq",
    ".nameWithOwner",
  );
} catch (error) {
  stop(2, `Preflight failed: ${error.message}`);
}

const api = (path) =>
  JSON.parse(run("gh", "api", `repos/${repository}/${path}`));
const newest = (rows) =>
  rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];

const deadline = Date.now() + minutes * 60_000;
let errors = 0;
let state = "not registered yet";
let lastReport = 0;
while (true) {
  try {
    const deployment = newest(
      api(`deployments?sha=${sha}&environment=Preview&per_page=100`).filter(
        (row) => row.creator?.login === "vercel[bot]" && row.sha === sha,
      ),
    );
    const status =
      deployment &&
      newest(api(`deployments/${deployment.id}/statuses?per_page=100`));
    errors = 0;
    if (status) state = status.state;
    if (state === "success") {
      const url = status.environment_url;
      if (!/^https:\/\//.test(url ?? ""))
        stop(1, `Deployment ${deployment.id} succeeded without a preview URL.`);
      if (remoteSha() !== sha)
        stop(
          2,
          `origin/${branch} moved while waiting. Rerun for the new commit.`,
        );
      console.log(
        JSON.stringify({ branch, sha, url, deployment: deployment.id }),
      );
      process.exit(0);
    }
    if (["error", "failure", "inactive"].includes(state))
      stop(
        1,
        `Preview ${state}: ${status.description ?? ""} ${status.log_url ?? ""}`,
      );
  } catch (error) {
    if (++errors >= 5) stop(1, `GitHub kept failing: ${error.message}`);
  }
  if (Date.now() >= deadline)
    stop(3, `Timed out after ${minutes} min: ${state}`);
  if (Date.now() - lastReport >= 60_000) {
    console.error(`Waiting for ${sha.slice(0, 8)}: ${state}`);
    lastReport = Date.now();
  }
  await sleep(10_000);
}

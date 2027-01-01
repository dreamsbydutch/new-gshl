import { createServer } from "node:net";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  appendFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  fetchSeasonGames,
  HockeyDataCache,
} from "../../integrations/nhl/game-value-source";
import {
  nativeStatsBehind,
  assertTeamGames,
} from "../../domains/nhl/nightly-talent";
import { publishKeepers } from "../../integrations/data/keeper-publication";
import type { KeeperSource } from "../../runtime/keeper-talent";

const { values: v } = parseArgs({
  options: {
    help: { type: "boolean" },
    apply: { type: "boolean" },
    "positions-only": { type: "boolean" },
    state: { type: "string" },
  },
});
if (v.help) {
  console.log(
    "2026-27 forward eligibility and keeper refresh. --state PRIVATE_DIRECTORY [--positions-only] [--apply]. Defaults to preview. --positions-only checks NHL forward positions in production.",
  );
  process.exit(0);
}
if (!v.state) throw Error("Private state directory required");
const state = resolve(v.state),
  seasonId = "m9774darbpss4t79nxdbe871318and9f",
  target = "polished-tern-709",
  season = 20262027;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const asOf = new Date().toISOString();
mkdirSync(state, { recursive: true });
// A process-owned socket avoids stale lock files after a terminated worker.
const lock = createServer((socket) => socket.destroy());
const key = "gshl-ratings-" + hash(realpathSync.native(state)).slice(0, 24);
const address =
  process.platform === "win32"
    ? "\\\\.\\pipe\\" + key
    : process.platform === "linux"
      ? "\0" + key
      : join(state, key + ".sock");
await new Promise<void>((ready, reject) => {
  lock.once("error", () =>
    reject(Error("Cannot acquire ratings worker lock. Retry later.")),
  );
  lock.listen(address, ready);
});
lock.unref();
const work = mkdtempSync(join(state, "run-"));
const cache = join(work, "cache", String(season), hash(asOf).slice(0, 12));
const log = (message: string) => {
  const line = asOf + " " + (v.apply ? "live" : "preview") + " " + message;
  appendFileSync(join(state, "status.log"), line + "\n");
  console.log(line);
};
let stage = "schedule";
function run(
  name: "publish-keepers" | "refresh-nightly-nhl-stats",
  ...args: string[]
) {
  stage = args.includes("--mode")
    ? name + " " + args[args.indexOf("--mode") + 1]
    : name;
  execFileSync(
    process.execPath,
    [
      "--use-system-ca",
      "--import",
      "tsx",
      name === "refresh-nightly-nhl-stats"
        ? "scripts/src/commands/stats/refresh-nightly-nhl-stats.ts"
        : "scripts/src/commands/ratings/" + name + ".ts",
      ...args,
    ],
    {
      windowsHide: true,
      stdio: "ignore",
      timeout: 7200000,
    },
  );
}
async function keepers(
  counts: Map<string, number>,
  through: string,
  retry = false,
): Promise<void> {
  const plan = join(work, retry ? "keepers-refreshed.json" : "keepers.json"),
    args = ["--deployment", target, "--year", "2027", "--plan", plan];
  run("publish-keepers", ...args, "--mode", "preview");
  const bytes = readFileSync(plan, "utf8"),
    source = (JSON.parse(bytes) as { source: KeeperSource }).source;
  if (
    source.seasonId !== seasonId ||
    source.year !== 2027 ||
    source.lines.filter((r) => r.year === 2027).length < 921
  )
    throw Error("Incomplete season");
  stage = "keeper team-game reconciliation";
  if (!retry && v.apply && nativeStatsBehind(counts, source.games)) {
    log("native team totals behind schedule, refreshing through " + through);
    run(
      "refresh-nightly-nhl-stats",
      "--target",
      "production",
      "--season-id",
      seasonId,
      "--date",
      through,
      "--output",
      join(state, "native-" + hash(asOf).slice(0, 12)),
      "--apply",
    );
    return keepers(counts, through, true);
  }
  assertTeamGames(counts, source.games);
  stage = "keeper preflight";
  const check = await publishKeepers(source, false);
  log("keepers " + check.total + " players, pending " + check.wouldUpdate);
  if (!v.apply || !check.wouldUpdate) return;
  const dir = join(homedir(), "GSHL-backups", "nightly-keepers");
  mkdirSync(dir, { recursive: true });
  const backup = join(dir, hash(bytes) + ".json");
  if (!existsSync(backup)) copyFileSync(plan, backup, constants.COPYFILE_EXCL);
  run(
    "publish-keepers",
    ...args,
    "--mode",
    "apply",
    "--backup",
    backup,
    "--sha256",
    hash(bytes),
  );
  log("keepers verified");
}

let step = "schedule";
try {
  log("started");
  if (today < "2026-12-29" || today >= "2027-07-01")
    throw Error("Season rollover");
  const counts = new Map<string, number>();
  const games = await fetchSeasonGames(new HockeyDataCache(cache), season, 2, {
    today,
    counts,
  });
  const through = games.at(-1)?.gameDate;
  if (!through || through >= today || counts.size !== 32)
    throw Error("Invalid schedule");
  log(games.length + " final games through " + through);
  for (const [name, execute] of [
    [
      "positions",
      async () => {
        stage = "forward eligibility";
        const { refreshForwardPositions } = await import(
          "../../integrations/data/forward-position-publication"
        );
        await refreshForwardPositions(state, season, games, !!v.apply, log);
      },
    ],
    ["keepers", () => keepers(counts, through)],
  ] as const) {
    if (v["positions-only"] && name !== "positions") continue;
    step = name;
    try {
      await execute();
    } catch {
      log(name + " failed at " + stage + ", retry required");
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) log("complete");
} catch {
  log(step + " failed, retry required");
  process.exitCode = 1;
} finally {
  lock.close();
  rmSync(work, { recursive: true, force: true });
}

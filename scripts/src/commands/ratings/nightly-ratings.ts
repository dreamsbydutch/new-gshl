import { completeNhlSignals } from "../../../../src/lib/utils/domain/nhl-nightly-validation";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  fetchSeasonGames,
  HockeyDataCache,
} from "../../integrations/nhl/game-value-source";
import { loadHockeyOverallPublication } from "../../integrations/nhl/hockey-overall-publication";
import {
  needsHockeyRefresh,
  assertTeamGames,
  publicTalent,
} from "../../domains/nhl/nightly-talent";
import { publishKeepers } from "../../integrations/data/keeper-publication";
import type { KeeperSource } from "../../runtime/keeper-talent";

const { values: v } = parseArgs({
  options: {
    help: { type: "boolean" },
    apply: { type: "boolean" },
    state: { type: "string" },
  },
});
if (v.help) {
  console.log(
    "2026-27 polished-tern-709 keeper and reviewed hockey refresh. --state PRIVATE_DIRECTORY [--apply]. Defaults to preview. Requires authenticated Convex and gh CLIs and Python.",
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
const work = mkdtempSync(join(state, "run-")),
  archive = join(state, "completed");
const cache = join(work, "cache", String(season), hash(asOf).slice(0, 12));
const log = (message: string) => {
  const line = asOf + " " + (v.apply ? "live" : "preview") + " " + message;
  appendFileSync(join(state, "status.log"), line + "\n");
  console.log(line);
};
function run(name: string, ...args: string[]) {
  execFileSync(
    process.execPath,
    [
      "--use-system-ca",
      "--import",
      "tsx",
      "scripts/src/commands/ratings/" + name + ".ts",
      ...args,
    ],
    {
      windowsHide: true,
      stdio: "ignore",
      timeout: 7200000,
      env: {
        ...process.env,
        GSHL_WAR23_OUTPUT:
          name === "rebuild-nhl-hockey-overall"
            ? join(work, "war23.json")
            : undefined,
      },
    },
  );
}
const endpoint =
  "repos/dreamsbydutch/new-gshl/contents/nhl-current-talent.json";
function remote() {
  const response = JSON.parse(
    execFileSync("gh", ["api", endpoint + "?ref=ratings-data"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 60000,
    }),
  );
  return {
    sha: response.sha as string,
    data: JSON.parse(
      Buffer.from(response.content, "base64").toString(),
    ) as ReturnType<typeof publicTalent>,
  };
}
async function keepers(counts: Map<string, number>) {
  const plan = join(work, "keepers.json"),
    args = ["--deployment", target, "--year", "2027", "--plan", plan];
  run("publish-keepers", ...args, "--mode", "preview");
  const bytes = readFileSync(plan, "utf8"),
    source = JSON.parse(bytes).source as KeeperSource;
  if (
    source.seasonId !== seasonId ||
    source.year !== 2027 ||
    source.lines.filter((r) => r.year === 2027).length < 921
  )
    throw Error("Incomplete season");
  assertTeamGames(counts, source.games);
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

// Only reuse final game reports and fixed prior-season history. The reader
// checks the exact URL and decompressed digest before accepting each hit.
function retain(from: string, to: string, stable: Set<number>) {
  mkdirSync(to, { recursive: true });
  for (const file of readdirSync(from)) {
    if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
    const { url } = JSON.parse(readFileSync(join(from, file), "utf8")) as {
      url: string;
    };
    const id =
      url.match(/(?:gamecenter\/|gameId=)(202602\d{4})/)?.[1] ??
      url.match(/htmlreports\/20262027\/[A-Z]{2}(02\d{4})\.HTM/)?.[1];
    if (
      !(id && stable.has(Number(id.length === 6 ? "2026" + id : id))) &&
      !(url.includes("/penaltyShots?") && url.includes("20212022"))
    )
      continue;
    for (const name of [file.replace(".json", ".bin"), file]) {
      if (!existsSync(join(to, name)))
        copyFileSync(join(from, name), join(to, name), constants.COPYFILE_EXCL);
    }
  }
}
async function hockey(through: string, stable: Set<number>, games: number) {
  const previous = remote();
  if (previous.data.through > through || previous.data.seasonStartYear !== 2026)
    throw Error("Schedule regressed");
  if (!needsHockeyRefresh(through, previous.data, today)) {
    log("hockey current through " + through);
    return;
  }
  mkdirSync(archive, { recursive: true });
  retain(archive, cache, stable);
  const inventory = join(work, "inventory.json"),
    output = join(work, "build");
  writeFileSync(
    inventory,
    JSON.stringify({
      version: "nhl-hockey-overall-inventory-v1",
      target,
      asOf,
      seasons: [
        {
          seasonId,
          name: "2026-27",
          nhlSeason: season,
          state: "current",
          asOf,
        },
      ],
    }),
  );
  log("building reviewed hockey through " + through);
  run(
    "rebuild-nhl-hockey-overall",
    "--inventory",
    inventory,
    "--output",
    output,
    "--cache",
    join(work, "cache"),
    "--season",
    String(season),
    "--python",
    "python",
  );
  const { plans } = await loadHockeyOverallPublication(
    join(output, "summary.json"),
    season,
  );
  if (plans.length !== 1 || plans[0].metadata.seasonId !== seasonId)
    throw Error("Wrong season");
  const data = publicTalent(plans[0], through);
  if (games >= 672) {
    const signals = JSON.parse(readFileSync(join(work, "war23.json"), "utf8"));
    if (signals.games !== games || signals.through !== through || games > 1344)
      throw Error("WAR schedule mismatch");
    if (completeNhlSignals(signals, through, data.rows))
      Object.assign(data, { war23: signals });
    else log("Incomplete projection signals, using WAR 2.2 for this snapshot");
  }
  const ids = new Set([
    ...data.rows.map((row) => row.nhlPlayerId),
    ...data.unrankedIds,
  ]);
  if (
    data.rows.length < previous.data.rows.length ||
    previous.data.rows.some((row) => !ids.has(row.nhlPlayerId)) ||
    data.sourceFetchedAt <= previous.data.sourceFetchedAt ||
    data.modelVersion !== previous.data.modelVersion
  )
    throw Error("Hockey coverage regressed");
  retain(cache, archive, stable);
  log("verified hockey " + data.rows.length + " ranked");
  if (!v.apply) return;
  const json = JSON.stringify(data, null, 2) + "\n";
  execFileSync("gh", ["api", endpoint, "--method", "PUT", "--input", "-"], {
    input: JSON.stringify({
      branch: "ratings-data",
      sha: previous.sha,
      message: "Verified hockey through " + through,
      content: Buffer.from(json).toString("base64"),
    }),
    windowsHide: true,
    timeout: 60000,
    stdio: ["pipe", "ignore", "ignore"],
  });
  if (JSON.stringify(remote().data) !== JSON.stringify(data))
    throw Error("Readback failed");
  log("hockey published through " + through);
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
  const stable = new Set(
    games
      .filter((g) => Date.parse(g.gameDate) <= Date.parse(today) - 3 * 86400000)
      .map((g) => g.id),
  );
  for (const [name, execute] of [
    ["keepers", () => keepers(counts)],
    ["hockey", () => hockey(through, stable, games.length)],
  ] as const) {
    step = name;
    try {
      await execute();
    } catch {
      log(name + " failed, retry required");
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) log("complete");
} catch {
  log(step + " failed, retry required");
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}

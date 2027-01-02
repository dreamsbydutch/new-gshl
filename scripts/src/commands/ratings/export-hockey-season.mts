import { createHash } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";

import { extractShotTrainingRows } from "../../domains/nhl/game-value-input";
import { reportGame, settledGames } from "../../domains/nhl/settled-reports";
import { loadVerifiedGame } from "../../domains/nhl/verified-game-source";
import { frozenPredictor } from "../../domains/nhl/shot-model";
import {
  fetchGamePlayByPlay,
  fetchSeasonGames,
  HockeyDataCache,
} from "../../integrations/nhl/game-value-source";

/**
 * Rebuild one season's shifts and shots from NHL reports with the frozen 2017-18
 * shot model. Offline unless --fetch, which first drops the schedule and every
 * game the NHL may still correct from the cache, so they are downloaded again.
 * --before keeps games played before that day. --verify compares every nth game
 * with an audited archive and writes nothing.
 */
const { values } = parseArgs({
  options: {
    cache: { type: "string" },
    year: { type: "string" },
    out: { type: "string" },
    verify: { type: "string" },
    every: { type: "string", default: "1" },
    fetch: { type: "boolean", default: false },
    before: { type: "string" },
  },
});
const { cache: folder, out, verify, before } = values;
const year = Number(values.year),
  every = Number(values.every);
if (
  !folder ||
  Boolean(out) === Boolean(verify) ||
  !Number.isInteger(year) ||
  !(Number.isInteger(every) && every > 0) ||
  (out && every !== 1) ||
  (before !== undefined && !/^\d{4}-\d\d-\d\d$/.test(before)) ||
  (values.fetch && !(out && before))
)
  throw Error(
    "Usage: --cache DIR --year END (--out DIR [--before DATE [--fetch]] | --verify FILE [--every N])",
  );

const digest = (b: Uint8Array | string) =>
  createHash("sha256").update(b).digest("hex");
const cache = new HockeyDataCache(folder, !values.fetch);
const season = (year - 1) * 10000 + year;

/** Finished games from fresh schedules, with every report the NHL may still correct dropped. */
async function refresh(directory: string, today: string) {
  mkdirSync(directory, { recursive: true });
  const reports = readdirSync(directory)
    .filter((file) => /^[a-f0-9]{64}\.json$/.test(file))
    .map((file) => {
      const { url, fetchedAt } = JSON.parse(
        readFileSync(join(directory, file), "utf8"),
      ) as { url: string; fetchedAt: string };
      return { url, fetchedAt, game: reportGame(url), stem: file.slice(0, 64) };
    });
  const drop = (stem: string) => {
    for (const kind of [".json", ".bin"])
      rmSync(join(directory, stem + kind), { force: true });
  };
  // Birth dates do not change, so player pages are kept.
  for (const r of reports)
    if (r.game === undefined && !/\/player\/\d+\/landing$/.test(r.url))
      drop(r.stem);
  const counts = new Map<string, number>();
  const games = await fetchSeasonGames(cache, season, 2, { today, counts });
  if (counts.size !== 32) throw Error("Expected 32 club schedules");
  const settled = settledGames(
    reports,
    new Map(games.map((g) => [g.id, g.gameDate])),
    today,
  );
  for (const r of reports)
    if (r.game !== undefined && !settled.has(r.game)) drop(r.stem);
  for (const file of readdirSync(directory))
    if (file.startsWith("derived-") && !settled.has(reportGame(file)!))
      rmSync(join(directory, file));
  return games;
}
const finished =
  values.fetch && before
    ? await refresh(folder, before)
    : await fetchSeasonGames(cache, season, 2);
const schedule = finished.filter((g) => !before || g.gameDate < before);
if (!schedule.length) throw Error("No finished games");
// The audited 2019-26 archive values every penalty shot at this fixed rate.
const PENALTY_SHOT = 0.25;
const predict = frozenPredictor();

const ids = schedule.map((g) => g.id).filter((_, i) => i % every === 0);
type Game = Awaited<ReturnType<typeof loadVerifiedGame>>["game"];
type Play = {
  typeDescKey?: string;
  periodDescriptor?: { periodType?: string };
  details?: Record<string, unknown>;
};
const games: Game[] = [];
/** Primary and secondary assists by player in eligible games. */
const assists: Record<string, [number, number]> = {};
let next = 0;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      const pbp = await fetchGamePlayByPlay(cache, id);
      const rows = extractShotTrainingRows(pbp);
      const { game } = await loadVerifiedGame(
        cache,
        id,
        [],
        new Map(rows.map((r) => [r.eventId, predict(r)])),
        PENALTY_SHOT,
      );
      games.push(game);
      if (game.eligible)
        for (const play of pbp.plays as readonly Play[])
          if (
            play.typeDescKey === "goal" &&
            play.periodDescriptor?.periodType !== "SO"
          )
            for (const k of [1, 2] as const) {
              const player = Number(play.details?.[`assist${k}PlayerId`]);
              if (player) (assists[player] ??= [0, 0])[k - 1]++;
            }
    }
  }),
);
games.sort((a, b) => a.date.localeCompare(b.date) || a.gameId - b.gameId);

if (verify) {
  const known = new Map(
    (JSON.parse(gunzipSync(readFileSync(verify)).toString()) as Game[]).map(
      (g) => [g.gameId, JSON.stringify(g)],
    ),
  );
  const drift = games.filter((g) => known.get(g.gameId) !== JSON.stringify(g));
  console.log(
    JSON.stringify({
      year,
      checked: games.length,
      drift: drift.map((g) => g.gameId),
    }),
  );
  if (drift.length) process.exitCode = 1;
} else if (out) {
  mkdirSync(out, { recursive: true });
  const body = gzipSync(JSON.stringify(games));
  const births: Record<string, string> = {};
  const goalies = new Set(games.flatMap((g) => g.shots.map((s) => s.goalie)));
  for (const id of goalies) {
    if (!id) continue;
    const url = `https://api-web.nhle.com/v1/player/${id}/landing`;
    const { birthDate } = await cache.json<{ birthDate?: string }>(url);
    if (birthDate) births[id] = birthDate;
  }
  const audit = {
    year,
    expectedGames: schedule.length,
    games: games.length,
    eligible: games.filter((g) => g.eligible).length,
    through: schedule.at(-1)!.gameDate,
    scheduleSha256: digest(JSON.stringify(schedule)),
    outputGzipSha256: digest(body),
    assists,
    births,
    excluded: games
      .filter((g) => !g.eligible)
      .map((g) => ({ gameId: g.gameId, issues: g.issues })),
  };
  writeFileSync(join(out, `stints-${year}.json.gz`), body, { flag: "wx" });
  writeFileSync(
    join(out, `stints-${year}-audit.json`),
    JSON.stringify(audit, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(
    JSON.stringify({
      ...audit,
      excluded: audit.excluded.length,
      assists: Object.keys(assists).length,
      births: Object.keys(births).length,
    }),
  );
}

/** Read-only. Use --prod for the published ladder or --stdin for an anonymous replay. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import type { MatchupType, OwnerRankingBrowserEntry } from "../src/lib/types";
import {
  buildOwnerRankings,
  compactOwnerRankings,
  ownerRecordPoints,
  OWNER_LADDER_BONUSES as bonus,
} from "../src/lib/utils/features/owner-rankings";

/** Owners appear only as their index in the published ladder. */
interface Season {
  year: number;
  closed: boolean;
  teams: number[];
  games: [number, number, MatchupType, number, number][];
  awards: [number, string][];
  /** Week index, owner and power rank. */
  power: [number, number, number][];
}
type Career = Omit<
  OwnerRankingBrowserEntry,
  "owner" | "rank" | "rankChange" | "displayName" | "primaryTeam"
>;
interface Export {
  through: string;
  published: Career[];
  seasons: Season[];
}
const query = `
const seasons = (await ctx.db.query('seasons').collect()).filter(
  (s) => !s.nhlOnly,
);
const snapshot = await ctx.db
  .query('rankingSnapshots')
  .withIndex('by_key', (q) => q.eq('key', 'owners'))
  .unique();
if (!snapshot) throw Error('Publish the ladder before auditing.');
const ids = snapshot.payload.rankings.map((r) => r.owner.id);
const clubs = new Map(
  (await ctx.db.query('franchises').collect()).map((f) => [
    f._id,
    ids.indexOf(f.ownerId),
  ]),
);
const today = Date.now();
const output = [];
for (const s of seasons) {
  const read = (table) =>
    ctx.db
      .query(table)
      .withIndex('by_seasonId', (q) => q.eq('seasonId', s._id))
      .collect();
  const teams = new Map(
    (await read('teams')).map((t) => [t._id, clubs.get(t.franchiseId)]),
  );
  if (!teams.size) continue;
  const weeks = new Map(
    (await read('weeks')).map((w) => [w._id, Number(w.weekNum)]),
  );
  const order = [...weeks.keys()];
  const games = (await read('matchups'))
    .filter(
      (m) =>
        m.homeScore != null && m.awayScore != null && m.isComplete !== false,
    )
    .sort(
      (a, b) =>
        (weeks.get(a.weekId) ?? 0) - (weeks.get(b.weekId) ?? 0) ||
        String(a.createdAt).localeCompare(String(b.createdAt)),
    )
    .map((m) => [
      teams.get(m.homeTeamId),
      teams.get(m.awayTeamId),
      m.gameType,
      Number(m.homeScore),
      Number(m.awayScore),
    ]);
  const awards = (await read('teamAwards')).map((a) => [
    a.ownerId ? ids.indexOf(a.ownerId) : teams.get(a.teamId),
    a.award,
  ]);
  const ranks =
    (await read('powerSnapshots'))[0]?.rankings ??
    (await read('teamWeekStatLines'));
  output.push({
    year: Number(s.year),
    closed: new Date(s.endDate).getTime() < today,
    teams: [...teams.values()],
    games,
    awards,
    power: ranks
      .filter((r) => Number(r.powerRk) > 0)
      .map((r) => [
        order.indexOf(r.weekId),
        teams.get(r.gshlTeamId),
        Number(r.powerRk),
      ]),
  });
}
return {
  through: new Date(snapshot.publishedAt).toISOString(),
  published: snapshot.payload.rankings.map(
    ({ owner, rank, rankChange, displayName, primaryTeam, ...career }) => career,
  ),
  seasons: output.sort((a, b) => a.year - b.year),
};
`;
function inputs(): Export {
  const mode = process.argv[2];
  if (mode === "--stdin") return JSON.parse(readFileSync(0, "utf8")) as Export;
  if (mode !== "--prod") {
    console.log("Usage: npx tsx tools/owner-ladder-audit.mts --prod | --stdin");
    process.exit(mode === "--help" ? 0 : 1);
  }
  const convex = fileURLToPath(
    new URL("../node_modules/convex/bin/main.js", import.meta.url),
  );
  const raw = execFileSync(
    process.execPath,
    [convex, "run", "--prod", "--inline-query", query],
    {
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  return JSON.parse(raw) as Export;
}
const data = inputs();
const ids = data.published.map((_, i) => String(i));
const known = new Set(ids);
for (const season of data.seasons)
  for (const id of [
    ...season.teams,
    ...season.games.flatMap(([home, away]) => [home, away]),
    ...season.awards.map(([id]) => id),
    ...season.power.map(([, id]) => id),
  ])
    assert.ok(known.has(String(id)), `${season.year} has an unpublished owner`);

type Input = Parameters<typeof buildOwnerRankings>[0];
const owners = ids.map((id) => ({
  id,
  nickName: id,
  firstName: id,
  lastName: "",
  isActive: true,
})) as Input["owners"];

/** The released ladder as it stood after these seasons. */
function careers(seasons: Season[], consolation = true) {
  const view = buildOwnerRankings({
    owners,
    seasons: seasons.map(({ year }) => ({
      id: String(year),
      name: String(year),
      year,
    })) as Input["seasons"],
    teams: seasons.flatMap(({ year, teams }) =>
      teams.map((owner) => ({
        id: `${year}|${owner}`,
        seasonId: String(year),
        ownerId: String(owner),
      })),
    ) as Input["teams"],
    // Games arrive in ladder order, so the replay's stable sort keeps them.
    weeks: [],
    matchups: seasons.flatMap(({ year, games }) =>
      games
        .filter(([, , gameType]) => consolation || gameType !== "LT")
        .map(([home, away, gameType, homeScore, awayScore], index) => ({
          id: `${year}|${index}`,
          createdAt: "",
          seasonId: String(year),
          weekId: "",
          gameType,
          homeTeamId: `${year}|${home}`,
          awayTeamId: `${year}|${away}`,
          homeScore,
          awayScore,
          isComplete: true,
        })),
    ) as unknown as Input["matchups"],
    teamAwards: seasons.flatMap(({ year, awards }) =>
      awards.map(([owner, award]) => ({
        seasonId: String(year),
        ownerId: String(owner),
        award,
      })),
    ) as Input["teamAwards"],
    powerRankingStats: seasons.flatMap(({ year, power }) =>
      power.map(([week, owner, powerRk]) => ({
        seasonId: String(year),
        weekId: `${year}|${week}`,
        gshlTeamId: `${year}|${owner}`,
        powerRk,
      })),
    ),
  });
  return new Map(
    compactOwnerRankings(view)
      .rankings.filter((row) => row.seasonsPlayed)
      .map((row) => [row.owner.id, row]),
  );
}

const variants = [
  "published",
  "diminishing",
  "noConference",
  "noConsolation",
  "titleTiers",
  "combined",
] as const;
type Variant = (typeof variants)[number];
const scores = new Map<Variant, Map<number, Map<string, number>>>(
  variants.map((v) => [v, new Map()]),
);
/** Later seasons can already hold forecast power ranks. They are not results. */
const played = data.seasons.filter((s) => s.games.length);
const states = new Map<number, ReturnType<typeof careers>>();
const extra = new Map<string, number>();
let observations = 0;
for (const [index, season] of played.entries()) {
  const history = played.slice(0, index + 1);
  const state = careers(history);
  const withoutLT = careers(history, false);
  states.set(season.year, state);
  for (const [id, key] of season.awards)
    if (["president", "hickory", "sunview"].includes(key))
      extra.set(
        String(id),
        (extra.get(String(id)) ?? 0) +
          (key === "president" ? 12 : 8) -
          bonus.otherAward,
      );
  for (const v of variants) scores.get(v)!.set(season.year, new Map());
  for (const [id, career] of state) {
    observations++;
    const published = career.gmLadderRating;
    const diminishing =
      0.5 *
      (Math.max(0, career.playoffAppearances - 3) * bonus.playoffAppearance +
        Math.max(0, career.otherAwards - 3) * bonus.otherAward);
    const { conference } = ownerRecordPoints({
      overall: career.overallRecord,
      conference: career.conferenceRecord,
      playoffs: career.playoffRecord,
    });
    // Consolation games only move Elo.
    const noConsolation = withoutLT.get(id)!.gmLadderRating;
    const tier = extra.get(id) ?? 0;
    const values = {
      published,
      diminishing: published - diminishing,
      noConference: published - conference,
      noConsolation,
      titleTiers: published + tier,
      combined: noConsolation - diminishing - conference + tier,
    };
    for (const v of variants)
      scores.get(v)!.get(season.year)!.set(id, values[v]);
  }
}
const last = played.at(-1)!;
const baseline = scores.get("published")!.get(last.year)!;
const latest = states.get(last.year)!;
const stale =
  "The published ladder does not match its source data. Rebuild it, then audit.";
// Parity replays every season, exactly as the live ladder does.
for (const [id, career] of careers(data.seasons)) {
  const saved = data.published[Number(id)]!;
  assert.ok(
    Math.abs(career.gmLadderRating - saved.gmLadderRating) < 1e-9,
    stale,
  );
  for (const key of [
    "overallRecord",
    "conferenceRecord",
    "playoffRecord",
    "cups",
    "weeksAtNumberOne",
    "weeksInLastPlace",
  ] as const)
    assert.deepEqual(career[key], saved[key], stale + " " + key);
}
const round = (x: number) => Math.round(x * 100) / 100;
const mean = (xs: number[]) =>
  xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
const rank = (rows: Map<string, number>, id: string) =>
  1 + [...rows.values()].filter((v) => v > rows.get(id)!).length;
const results = variants.map((variant) => {
  const history = scores.get(variant)!;
  let pairs = 0,
    correct = 0;
  const seasons = [];
  for (const [index, next] of played.entries()) {
    const prev = played[index - 1];
    if (!prev || !next.closed || next.year !== prev.year + 1) continue;
    const returning = [...states.get(prev.year)!].flatMap(([id, s]) => {
      const later = states.get(next.year)!.get(id);
      if (!later) return [];
      const w = later.overallRecord.wins - s.overallRecord.wins,
        l = later.overallRecord.losses - s.overallRecord.losses,
        t = later.overallRecord.ties - s.overallRecord.ties;
      return w + l + t > 0
        ? [
            {
              pct: (w + 0.5 * t) / (w + l + t),
              rating: history.get(prev.year)!.get(id)!,
            },
          ]
        : [];
    });
    let count = 0,
      wins = 0;
    returning.forEach((a, i) => {
      for (const b of returning.slice(i + 1)) {
        if (a.pct === b.pct) continue;
        count++;
        wins +=
          a.rating === b.rating
            ? 0.5
            : Number(a.pct > b.pct === a.rating > b.rating);
      }
    });
    if (count) seasons.push(wins / count);
    pairs += count;
    correct += wins;
  }
  const current = history.get(last.year)!;
  const shifts = [...latest].map(([id, s]) => ({
    tenure: s.seasonsPlayed,
    move: rank(baseline, id) - rank(current, id),
    points: current.get(id)! - baseline.get(id)!,
  }));
  const cohorts = [
    shifts.filter((s) => s.tenure < 5),
    shifts.filter((s) => s.tenure >= 5 && s.tenure < 10),
    shifts.filter((s) => s.tenure >= 10),
  ];
  return {
    variant,
    pairs,
    correct,
    years: seasons.length,
    accuracy: round((100 * correct) / pairs),
    changed: shifts.filter((s) => s.move).length,
    maxMove: Math.max(...shifts.map((s) => Math.abs(s.move))),
    cohorts: cohorts.map((c) => [
      c.length,
      mean(c.map((s) => s.move)),
      mean(c.map((s) => s.points)),
    ]),
    top3: [...latest.keys()]
      .filter((id) => rank(current, id) <= 3)
      .map((id) => rank(baseline, id)),
  };
});
const saved = new Map(
  [...latest.keys()].map((id) => [
    id,
    data.published[Number(id)]!.gmLadderRating,
  ]),
);
/** What counting seasons without a final score does to the live ladder. */
const unplayed = {
  seasons: data.seasons.length - played.length,
  powerWeeks: data.seasons
    .filter((s) => !s.games.length)
    .reduce((n, s) => n + new Set(s.power.map(([week]) => week)).size, 0),
  scoresChanged: [...latest.keys()].filter(
    (id) => Math.abs(saved.get(id)! - baseline.get(id)!) > 1e-9,
  ).length,
  maxPoints: round(
    Math.max(
      ...[...latest.keys()].map((id) =>
        Math.abs(saved.get(id)! - baseline.get(id)!),
      ),
    ),
  ),
  ranksChanged: [...latest.keys()].filter(
    (id) => rank(saved, id) !== rank(baseline, id),
  ).length,
};
console.log(
  JSON.stringify(
    { through: data.through, observations, unplayed, results },
    null,
    2,
  ),
);

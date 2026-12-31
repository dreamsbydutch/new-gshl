import { playerDayScores } from "../convex/lib/playerDayPerformanceIndex.ts";
// Run from the root with TSX_TSCONFIG_PATH=scripts/tsconfig.json and node --import tsx.
// Counts handler operations and JSON bytes in memory, not Convex billing units.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  mutationFixture,
  invokeMutation,
} from "./testing/convexMutationFixture.ts";
import {
  listPlayerDayDateRows,
  patchPlayerDays,
} from "../convex/maintenanceScope.ts";
import { playerDayBatches } from "../scripts/src/integrations/data/convex-store.ts";
import { dailyPlayerPatch } from "../scripts/src/domains/nhl/daily-player-stats-sync.ts";
import { changedDayRatings } from "../scripts/src/domains/ranking/rating-output-fields.ts";

const seasonId = "season",
  date = "2026-12-01",
  serverSecret = randomUUID();
const rows = Array.from({ length: 170 }, (_, i) => ({
  id: "day" + i,
  playerId: "player" + i,
  weekId: "week",
  seasonId,
  date,
  gshlTeamId: "team" + Math.floor(i / 17),
  dailyPos: "BN",
  nhlPos: ["C", "LW"],
  nhlTeam: ["TOR"],
  posGroup: "F",
  bestPos: "BN",
  fullPos: "BN",
  GP: 1,
  GS: 0,
  ADD: 0,
  MS: 0,
  BS: 0,
  G: 1,
  A: 0,
  P: 1,
  SOG: 3,
  HIT: 2,
  BLK: 1,
  PPP: 0,
  PM: 1,
  PIM: 0,
  Rating: 5,
  averageRating: 5,
  ratingAppearances: 1,
  opp: "MTL",
  score: "3-1",
  lineupAccountingFinalized: true,
  updatedAt: 100,
}));
const bytes = (v) => Buffer.byteLength(JSON.stringify(v));
function fixture() {
  const f = mutationFixture(),
    db = f.ctx.db;
  f.put("weeks", "week", { seasonId });
  for (const { id, ...data } of rows) {
    f.put("playerDayStatLines", id, data);
    f.put("playerDayPerformanceIndex", "idx" + id, {
      sourceId: id,
      source: "playerDayStatLines",
      seasonId,
      position: "skater",
      date,
      scores: playerDayScores(data),
    });
  }
  const counts = {
    calls: 0,
    reads: 0,
    writes: 0,
    indexQueries: 0,
    requestBytes: 0,
    responseBytes: 0,
  };
  const wrap = (obj, key, after) => {
    const fn = obj[key].bind(obj);
    obj[key] = async (...args) => {
      const result = await fn(...args);
      after(result);
      return result;
    };
  };
  wrap(db, "get", (row) => (counts.reads += Number(!!row)));
  for (const key of ["patch", "insert", "delete", "replace"])
    wrap(db, key, () => counts.writes++);
  const query = db.query.bind(db);
  db.query = (table) => {
    if (table === "playerDayPerformanceIndex") counts.indexQueries++;
    const q = query(table);
    for (const key of ["take", "collect", "paginate", "unique", "first"])
      wrap(q, key, (value) => {
        const result = value?.page ?? value;
        counts.reads += Array.isArray(result)
          ? result.length
          : Number(!!result);
      });
    return q;
  };
  async function call(fn, args) {
    counts.calls++;
    counts.requestBytes += bytes(args);
    const result = await invokeMutation(fn, f.ctx, {
      ...args,
      serverSecret,
      seasonId,
    });
    counts.responseBytes += bytes(result);
    return result;
  }
  return { call, counts, f };
}
async function read(projection) {
  const { call, counts } = fixture();
  let cursor = null;
  do {
    const page = await call(listPlayerDayDateRows, {
      date,
      through: date,
      projection,
      cursor,
    });
    cursor = page.nextCursor;
  } while (cursor);
  return counts;
}
async function write(mode) {
  const { call, counts, f } = fixture();
  const ratings = mode.startsWith("ratings");
  const changes = ratings
    ? mode === "ratings-all"
      ? rows.map((row) => ({ id: row.id, patch: { Rating: row.Rating } }))
      : changedDayRatings(new Map(rows.map((r) => [r.id, r])), rows)
    : rows.map((row) => {
        const {
          id,
          playerId,
          gshlTeamId,
          weekId,
          seasonId,
          date,
          updatedAt,
          dailyPos,
          ...managed
        } = row;
        const next = { ...row, fullPos: "C" };
        return {
          id,
          patch:
            mode === "wide"
              ? { ...managed, fullPos: "C" }
              : dailyPlayerPatch(row, next),
        };
      });
  for (const batch of playerDayBatches(
    changes,
    ratings ? undefined : { source: "daily", originals: rows },
  )) {
    await call(patchPlayerDays, {
      rows: batch.rows.map(({ patch, ...rest }) => ({ ...rest, data: patch })),
      ...(!ratings ? { guard: { source: "daily", groups: batch.groups } } : {}),
    });
  }
  if (!ratings)
    assert.ok(f.rows("playerDayStatLines").every((r) => r.fullPos === "C"));
  return counts;
}
const prior = process.env.CONVEX_SERVER_SECRET;
process.env.CONVEX_SERVER_SECRET = serverSecret;
try {
  const results = {};
  for (const projection of [undefined, "roster", "lineup", "presence"])
    results[projection ?? "full"] = await read(projection);
  for (const mode of [
    "wide",
    "differential",
    "ratings-all",
    "ratings-unchanged",
  ])
    results[mode] = await write(mode);
  console.table(results);
  assert.equal(results.differential.indexQueries, 0);
  assert.equal(results.differential.writes, rows.length);
  assert.equal(results.wide.writes, rows.length);
  assert.equal(results.wide.reads - results.differential.reads, rows.length);
  assert.equal(results["ratings-unchanged"].calls, 0);
  assert.ok(results.roster.responseBytes < results.full.responseBytes);
  assert.ok(results.differential.requestBytes < results.wide.requestBytes);
} finally {
  if (prior === undefined) delete process.env.CONVEX_SERVER_SECRET;
  else process.env.CONVEX_SERVER_SECRET = prior;
}

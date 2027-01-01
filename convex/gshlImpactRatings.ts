import {rankedAwardKeys, rankedTeamPodiums} from "../src/lib/utils/domain/award-rankings";
import { checkMatchupPreview } from "./lib/matchupRating";
import {
  requireRatingVersions,
  NHL_HOCKEY_OVERALL_VERSION,
  RATING_PERIODS,
} from "../src/lib/utils/domain/rating-versions";
import { assertDraftMembership } from "../src/lib/utils/domain/draft-merit";
import { ratingSeason } from "./lib/ratingSeasonYear";
import type { DatabaseReader, DatabaseWriter } from "./_generated/server";
import { requireServerSecret } from "./lib/auth";
import {
  teamDraftInputs,
  previewDraftSeason,
  applyDraftSeason,
} from "./lib/draftRatings";
import { query, mutation } from "./_generated/server";
import {
  LEGACY_IMPACT_VERSION,
  MARKET_APPEARANCE_VERSION,
  MARKET_RATING_VERSION,
  PLAYER_SEASON_MARKET_VERSION,
  marketVersion,
  PLAYOFF_RATING_VERSION,
  PLAYER_PERIOD_GRADE_VERSION,
  GOALIE_WEEK_GRADE_VERSION,
  hasPeriodGrade,
  isPlayoffSeasonType,
} from "../src/lib/utils/domain/gshl-performance-rating";
import { mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
import { invalidatePerformanceSnapshot } from "./lib/performanceSnapshots";
import { syncPlayerDayPerformanceIndex } from "./lib/playerDayPerformanceIndex";
import { powerWrites, withPowerObservations } from "./lib/powerSnapshots";
import { withPlayerGrade } from "./lib/playerGrades";

const VERSION = LEGACY_IMPACT_VERSION;
const TABLES = new Set<string>(RATING_PERIODS);
const FIELDS = [
  "Rating",
  "averageRating",
  "ratingVersion",
  "ratingAppearances",
] as const;
type Row = Record<string, unknown>;
const nextValidator = v.object({
  Rating: v.number(),
  averageRating: v.number(),
  ratingVersion: v.literal(VERSION),
  ratingAppearances: v.number(),
});
const restoreState = v.object({
  present: v.boolean(),
  value: v.optional(v.any()),
});
const restoreValidator = v.object({
  Rating: restoreState,
  averageRating: restoreState,
  ratingVersion: restoreState,
  ratingAppearances: restoreState,
});

function object(value: unknown): value is Row {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
/** Exact recursive equality preserves absent versus null fields and array order. */
function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => equal(x, b[i]))
    );
  if (!object(a) || !object(b)) return false;
  const left = Object.keys(a).sort(),
    right = Object.keys(b).sort();
  return (
    left.length === right.length &&
    left.every((k, i) => k === right[i] && equal(a[k], b[k]))
  );
}
function authorize(secret: string, table: string, ids: string[]) {
  if (!TABLES.has(table)) throw Error("Unsupported GSHL rating table");
  authorizeBatch(secret, ids);
}
function authorizeBatch(secret: string, ids: string[]) {
  requireServerSecret(secret, "Unauthorized rating maintenance");
  if (ids.length > 100 || new Set(ids).size !== ids.length)
    throw Error("Rating batches require unique IDs and at most 100 rows");
}
function validNext(next: Row) {
  if (
    Object.keys(next).length !== FIELDS.length ||
    FIELDS.some((k) => !Object.hasOwn(next, k)) ||
    next.ratingVersion !== VERSION ||
    typeof next.Rating !== "number" ||
    !Number.isFinite(next.Rating) ||
    typeof next.averageRating !== "number" ||
    !Number.isFinite(next.averageRating) ||
    typeof next.ratingAppearances !== "number" ||
    !Number.isSafeInteger(next.ratingAppearances) ||
    next.ratingAppearances < 0
  )
    throw Error("Invalid GSHL impact rating fields");
}
function expectedIdentity(expected: Row, id: string) {
  if (
    expected._id !== id ||
    typeof expected._creationTime !== "number" ||
    !Number.isFinite(expected._creationTime)
  )
    throw Error("Full canonical rating preimage required");
}

/** Population checks complement row CAS: new or removed source identities fail the operator. */
export const readScopeIds = queryGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    field: v.optional(v.union(v.literal("seasonId"), v.literal("weekId"))),
    id: v.optional(v.string()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    authorize(args.serverSecret, args.table, []);
    const career = args.table.startsWith("playerCareer");
    const field = args.table === "playerDayStatLines" ? "weekId" : "seasonId";
    if (
      career
        ? args.field !== undefined || args.id !== undefined
        : args.field !== field || !args.id
    )
      throw Error("Exact bounded rating population scope required");
    const query = ctx.db.query(args.table as never);
    const scoped = career
      ? query
      : query.withIndex(`by_${field}` as never, (q) =>
          q.eq(field as never, args.id as never),
        );
    const page = await scoped.paginate({
      numItems: 2000,
      cursor: args.cursor ?? null,
    });
    const rows = page.page;
    if (rows.length > 2000) throw Error("Rating population page exceeds bound");
    return {
      continueCursor: page.continueCursor,
      isDone: page.isDone,
      ids: rows
        .map((row: unknown) => {
          if (!object(row) || typeof row._id !== "string")
            throw Error("Invalid rating population identity");
          return row._id;
        })
        .sort(),
    };
  },
});

export const readInventory = queryGeneric({
  args: { serverSecret: v.string() },
  handler: async (ctx, args) => {
    authorize(args.serverSecret, "playerDayStatLines", []);
    const [seasonRows, weeks, teams] = await Promise.all([
      ctx.db.query("seasons").take(101),
      ctx.db.query("weeks").take(336),
      ctx.db.query("teams").take(213),
    ]);
    const seasons = selectSeasonScope(seasonRows);
    if (
      seasonRows.length > 100 ||
      seasons.length > 16 ||
      weeks.length > 335 ||
      teams.length > 212
    )
      throw Error("Rating metadata inventory exceeds reviewed bounds");
    return { seasons, weeks, teams };
  },
});

export const applyBatch = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    apply: v.optional(v.boolean()),
    rows: v.array(
      v.object({
        id: v.string(),
        expected: v.record(v.string(), v.any()),
        next: nextValidator,
      }),
    ),
  },
  handler: async (ctx, args) => {
    authorize(
      args.serverSecret,
      args.table,
      args.rows.map((r) => r.id),
    );
    const changes: Array<{ id: string; patch: Row; postimage: Row }> = [];
    let already = 0;
    for (const entry of args.rows) {
      expectedIdentity(entry.expected, entry.id);
      if (
        args.table === "teamWeekStatLines" ||
        args.table === "teamSeasonStatLines"
      )
        throw Error(
          "Use team performance publication for team weeks and seasons. A positional rating is player-only.",
        );
      validNext(entry.next);
      const normalized: unknown = ctx.db.normalizeId(
        args.table as never,
        entry.id,
      );
      const current: unknown =
        typeof normalized === "string"
          ? await ctx.db.get(normalized as never)
          : null;
      if (!object(current))
        throw Error("Rating source row missing or wrong table");
      const postimage = { ...entry.expected, ...entry.next };
      if (equal(current, postimage)) {
        already++;
        continue;
      }
      if (!equal(current, entry.expected))
        throw Error("Rating source preimage changed");
      changes.push({ id: entry.id, patch: { ...entry.next }, postimage });
    }
    if (args.apply === true)
      for (const change of changes) {
        await ctx.db.patch(change.id as never, change.patch);
        await syncPlayerDayPerformanceIndex(
          ctx.db as never,
          args.table,
          change.id,
          change.postimage,
        );
      }
    return {
      table: args.table,
      apply: args.apply === true,
      total: args.rows.length,
      updated: args.apply === true ? changes.length : 0,
      wouldUpdate: args.apply === true ? 0 : changes.length,
      already,
    };
  },
});

export const rollbackBatch = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    apply: v.optional(v.boolean()),
    rows: v.array(
      v.object({
        id: v.string(),
        expected: v.record(v.string(), v.any()),
        restore: restoreValidator,
      }),
    ),
  },
  handler: async (ctx, args) => {
    authorize(
      args.serverSecret,
      args.table,
      args.rows.map((r) => r.id),
    );
    const changes: Array<{ id: string; patch: Row; postimage: Row }> = [];
    let already = 0;
    for (const entry of args.rows) {
      expectedIdentity(entry.expected, entry.id);
      validNext(Object.fromEntries(FIELDS.map((k) => [k, entry.expected[k]])));
      const postimage = { ...entry.expected },
        patch: Row = {};
      if (Object.keys(entry.restore).length !== FIELDS.length)
        throw Error("Exact rollback rating field states required");
      for (const field of FIELDS) {
        const state = entry.restore[field];
        if (
          !object(state) ||
          typeof state.present !== "boolean" ||
          Object.keys(state).some((k) => k !== "present" && k !== "value") ||
          (state.present
            ? !Object.hasOwn(state, "value")
            : Object.hasOwn(state, "value"))
        )
          throw Error("Invalid rollback field presence");
        if (!state.present) {
          delete postimage[field];
          patch[field] = undefined;
          continue;
        }
        const value: unknown = state.value;
        if (
          value !== null &&
          (field === "ratingVersion"
            ? typeof value !== "string"
            : field === "Rating" && typeof value === "string"
              ? false
              : typeof value !== "number" ||
                !Number.isFinite(value) ||
                (field === "ratingAppearances" &&
                  (!Number.isSafeInteger(value) || value < 0)))
        )
          throw Error("Invalid rollback rating value");
        postimage[field] = value;
        patch[field] = value;
      }
      const normalized: unknown = ctx.db.normalizeId(
        args.table as never,
        entry.id,
      );
      const current: unknown =
        typeof normalized === "string"
          ? await ctx.db.get(normalized as never)
          : null;
      if (!object(current))
        throw Error("Rating rollback source row missing or wrong table");
      if (equal(current, postimage)) {
        already++;
        continue;
      }
      if (!equal(current, entry.expected))
        throw Error("Rating rollback postimage changed");
      changes.push({ id: entry.id, patch, postimage });
    }
    if (args.apply === true)
      for (const change of changes) {
        await ctx.db.patch(change.id as never, change.patch);
        await syncPlayerDayPerformanceIndex(
          ctx.db as never,
          args.table,
          change.id,
          change.postimage,
        );
      }
    return {
      table: args.table,
      apply: args.apply === true,
      total: args.rows.length,
      updated: args.apply === true ? changes.length : 0,
      wouldUpdate: args.apply === true ? 0 : changes.length,
      already,
    };
  },
});

/** Publish the reviewed NHL talent preview independently of fantasy and salary. */
export const completeSeasonTalentBatch = mutation({
  args: {
    serverSecret: v.string(),
    apply: v.boolean(),
    regrade: v.optional(v.boolean()),
    rows: v.array(
      v.object({
        id: v.id("playerNhlStatLines"),
        expected: v.record(v.string(), v.any()),
        expectedSource: v.optional(v.record(v.string(), v.any())),
        seasonTalent: v.number(),
        seasonTalentRank: v.number(),
        seasonTalentLeagueRank: v.number(),
        seasonTalentMatchedGames: v.optional(v.number()),
        seasonTalentStatus: v.union(
          v.literal("historical-matched"),
          v.literal("historical-partial"),
          v.literal("historical-native"),
          v.literal("reviewed"),
          v.literal("provisional"),
          v.literal("no-shots"),
          v.literal("live"),
          v.literal("live-native"),
        ),
      }),
    ),
  },
  handler: async (ctx, args) => {
    authorizeBatch(
      args.serverSecret,
      args.rows.map((r) => r.id),
    );
    let count = 0;
    for (const { id, expected, expectedSource, ...patch } of args.rows) {
      const line = await ctx.db.get(id),
        h = line?.hockeyRating;
      const {
        seasonTalent: grade,
        seasonTalentRank: rank,
        seasonTalentLeagueRank: league,
        seasonTalentStatus: status,
      } = patch;
      const recovered =
        status === "historical-matched" || status === "historical-partial";
      const matched = patch.seasonTalentMatchedGames;
      if (
        !line ||
        !h ||
        expected._id !== id ||
        !Number.isFinite(grade) ||
        grade < 0 ||
        grade > 115 ||
        (recovered
          ? !args.regrade ||
            (expected.seasonTalentStatus !== "historical-native" &&
              (expected.seasonTalentStatus !== status ||
                expected.seasonTalentMatchedGames !== matched)) ||
            matched === undefined ||
            !Number.isSafeInteger(matched) ||
            matched < 1 ||
            matched > Number(line.GP) ||
            (matched === Number(line.GP)) !== (status === "historical-matched")
          : matched !== undefined) ||
        Math.round(100 * grade) / 100 !== grade ||
        !Number.isSafeInteger(rank) ||
        !Number.isSafeInteger(league) ||
        rank < 1 ||
        league < rank ||
        league > 2000 ||
        (args.regrade
          ? expectedSource !== undefined ||
            line.seasonTalent == null ||
            (!recovered &&
              line.seasonTalentStatus !== status &&
              (status !== "historical-native" ||
                line.seasonTalentStatus === "no-shots"))
          : line.seasonTalent != null && line.seasonTalent !== grade)
      )
        throw Error("Invalid season talent");
      const year = Number((await ctx.db.get(line.seasonId))?.year);
      if (status === "historical-native" && !args.regrade)
        throw Error("Invalid season talent");
      const live = status === "live" || status === "live-native";
      if (live) {
        if (year !== 2027 || !line.nhlStatsSourceSha256 || expectedSource)
          throw Error("Invalid season talent");
      } else {
        const source = h.sourceId ? await ctx.db.get(h.sourceId) : null;
        if (
          source?.gameType !== 2 ||
          source.seasonId !== line.seasonId ||
          source.nhlPlayerId !== h.nhlPlayerId ||
          source.position !== h.sourcePosition ||
          source.games !== h.sourceGames ||
          source.hockeyOverall?.qualification !== h.qualification ||
          year < 2009 ||
          year > 2026 ||
          (status === "reviewed" && h.qualification !== "ranked") ||
          (status === "provisional" && h.qualification !== "provisional") ||
          (status === "no-shots" &&
            (source.position !== "G" || Number(line.SA) !== 0 || grade !== 70))
        )
          throw Error("Rating evidence changed");
        if (expectedSource) {
          const gp = new Map([
            [8476999, 41],
            [8480051, 24],
            [8480193, 25],
            [8481692, 18],
          ]).get(source.nhlPlayerId);
          if (
            year !== 2024 ||
            source.position !== "G" ||
            !gp ||
            gp !== Number(line.GP) ||
            source.minutes !== Number(line.TOI) ||
            expectedSource.games !== gp - 1 ||
            !equal(source, { ...expectedSource, games: source.games }) ||
            ![gp - 1, gp].includes(source.games)
          )
            throw Error("Rating evidence changed");
        } else if (source.games !== Number(line.GP))
          throw Error("Rating evidence changed");
      }
      const next = expectedSource
        ? { ...patch, hockeyRating: { ...h, sourceGames: Number(line.GP) } }
        : patch;
      if (equal(line, { ...expected, ...next })) continue;
      if (!equal(line, expected)) throw Error("Rating preimage changed");
      count++;
      if (args.apply) {
        if (expectedSource && h.sourceId)
          await ctx.db.patch(h.sourceId, { games: Number(line.GP) });
        await ctx.db.patch(id, next);
        await invalidatePerformanceSnapshot(
          ctx.db,
          "playerNhlStatLines",
          line.seasonId,
        );
      }
    }
    return {
      total: args.rows.length,
      already: args.rows.length - count,
      updated: args.apply ? count : 0,
      wouldUpdate: args.apply ? 0 : count,
    };
  },
});

export const applySeasonTalentBatch = mutation({
  args: {
    serverSecret: v.string(),
    apply: v.boolean(),
    rows: v.array(
      v.object({
        id: v.id("playerNhlStatLines"),
        expected: v.record(v.string(), v.any()),
        ability: v.number(),
        minutes: v.number(),
        defense: v.number(),
        grade: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    authorizeBatch(
      args.serverSecret,
      args.rows.map((r) => r.id),
    );
    const pending: typeof args.rows = [];
    for (const row of args.rows) {
      const { id, expected, grade } = row;
      if (
        expected._id !== id ||
        !Number.isFinite(grade) ||
        grade < 0 ||
        grade > 100 ||
        Math.round(grade * 100) / 100 !== grade
      )
        throw Error("Invalid season talent");
      const line = await ctx.db.get(id);
      const h = line?.hockeyRating;
      if (
        !line ||
        !h?.sourceId ||
        h.qualification !== "ranked" ||
        h.modelVersion !== NHL_HOCKEY_OVERALL_VERSION ||
        h.sourceGames !== Number(line.GP)
      )
        throw Error("Unqualified NHL line");
      const source = await ctx.db.get(h.sourceId);
      const value = source?.hockeyOverall;
      if (
        source?.gameType !== 2 ||
        source.seasonId !== line.seasonId ||
        source.nhlPlayerId !== h.nhlPlayerId ||
        source.position !== h.sourcePosition ||
        source.games !== h.sourceGames ||
        source.modelVersion !== h.modelVersion ||
        source.seasonValue !== h.seasonValue ||
        value?.qualification !== "ranked" ||
        source.minutes !== row.minutes ||
        value.abilityPer60 !== row.ability ||
        (source.position === "D" &&
          value.components?.defensiveProcess !== row.defense)
      )
        throw Error("NHL evidence changed");
      if (equal(line, { ...expected, seasonTalent: grade })) continue;
      if (!equal(line, expected)) throw Error("NHL preimage changed");
      pending.push(row);
    }
    if (args.apply) {
      for (const { id, grade } of pending)
        await ctx.db.patch(id, { seasonTalent: grade });
      for (const seasonId of new Set(
        pending.map((row): unknown => row.expected.seasonId),
      ))
        await invalidatePerformanceSnapshot(
          ctx.db,
          "playerNhlStatLines",
          seasonId,
        );
    }
    return {
      total: args.rows.length,
      already: args.rows.length - pending.length,
      updated: args.apply ? pending.length : 0,
      wouldUpdate: args.apply ? 0 : pending.length,
    };
  },
});

/** A full-row compare-and-set for the market model. The requested table
 * determines the only fields this endpoint can change. */
export const applyMarketBatch = mutationGeneric({
  args: {
    publishAfterBatches: v.optional(v.boolean()),
    serverSecret: v.string(),
    table: v.string(),
    apply: v.optional(v.boolean()),
    rows: v.array(
      v.object({
        id: v.string(),
        expected: v.record(v.string(), v.any()),
        next: v.union(
          v.object({ seasonRating: v.union(v.number(), v.null()) }),
          v.object({
            Rating: v.number(),
            averageRating: v.number(),
            ratingAppearances: v.number(),
            ratingVersion: v.literal(PLAYER_SEASON_MARKET_VERSION),
            performanceRating: v.number(),
            performanceRatingVersion: v.literal(PLAYER_PERIOD_GRADE_VERSION),
          }),
          v.object({
            performanceRating: v.union(v.number(), v.null()),
            performanceRatingVersion: v.union(
              v.literal(PLAYER_PERIOD_GRADE_VERSION),
              v.literal(GOALIE_WEEK_GRADE_VERSION),
            ),
          }),
          v.object({
            Rating: v.number(),
            averageRating: v.number(),
            ratingAppearances: v.number(),
            ratingVersion: v.union(
              v.literal(MARKET_RATING_VERSION),
              v.literal(PLAYER_SEASON_MARKET_VERSION),
              v.literal(MARKET_APPEARANCE_VERSION),
              v.literal(PLAYOFF_RATING_VERSION),
            ),
          }),
        ),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const nhl = args.table === "playerNhlStatLines";
    authorize(
      args.serverSecret,
      nhl ? "playerDayStatLines" : args.table,
      args.rows.map((r) => r.id),
    );
    const seasonFor = ratingSeason(ctx.db);
    if (
      args.table === "teamWeekStatLines" ||
      args.table === "teamSeasonStatLines"
    )
      throw Error(
        "Use team performance publication for team weeks and seasons. A positional rating is player-only.",
      );
    const changes: { id: string; patch: Row; postimage: Row }[] = [];
    for (const { id, expected, next } of args.rows) {
      expectedIdentity(expected, id);
      if (nhl !== "seasonRating" in next) throw Error("Wrong rating scope");
      let patch: Row = { ...next };
      if ("seasonRating" in next) {
        if (
          next.seasonRating !== null &&
          (!Number.isFinite(next.seasonRating) ||
            next.seasonRating < 0 ||
            next.seasonRating > 100)
        )
          throw Error("Invalid NHL season rating");
      } else if ("performanceRating" in next && !("Rating" in next)) {
        const starts: unknown = expected.ratingAppearances;
        const grade = next.performanceRating;
        if (
          !hasPeriodGrade(next, args.table) ||
          (next.performanceRatingVersion === GOALIE_WEEK_GRADE_VERSION &&
            expected.posGroup !== "G") ||
          (expected.ratingVersion !== marketVersion(args.table) &&
            !(
              expected.ratingVersion === MARKET_RATING_VERSION &&
              marketVersion(args.table) === PLAYER_SEASON_MARKET_VERSION
            )) ||
          typeof starts !== "number" ||
          !Number.isSafeInteger(starts) ||
          starts < 0 ||
          starts !== Number(expected.GS) ||
          typeof expected.Rating !== "number" ||
          !Number.isFinite(expected.Rating) ||
          (starts === 0
            ? grade !== null || expected.Rating !== 0
            : grade === null ||
              !Number.isFinite(grade) ||
              grade < 0 ||
              grade > 100)
        )
          throw Error("Invalid positional rating or scope");
      } else {
        validNext({
          Rating: next.Rating,
          averageRating: next.averageRating,
          ratingAppearances: next.ratingAppearances,
          ratingVersion: VERSION,
        });
        // Publish the calibrated grade and its source contribution together.
        if (
          "performanceRating" in next &&
          (next.ratingVersion !== PLAYER_SEASON_MARKET_VERSION ||
            !hasPeriodGrade(next, args.table) ||
            next.ratingAppearances !== Number(expected.GS) ||
            next.ratingAppearances <= 0 ||
            !Number.isFinite(next.performanceRating) ||
            next.performanceRating < 0 ||
            next.performanceRating > 100)
        )
          throw Error("Invalid combined player season rating");
        if (
          next.ratingVersion === PLAYER_SEASON_MARKET_VERSION &&
          marketVersion(args.table) !== PLAYER_SEASON_MARKET_VERSION
        )
          throw Error(
            "Season market ratings require player season or career lines",
          );
        if (
          next.ratingVersion === PLAYOFF_RATING_VERSION &&
          ((args.table !== "playerSplitStatLines" &&
            args.table !== "playerTotalStatLines") ||
            !isPlayoffSeasonType(expected.seasonType))
        )
          throw Error(
            "Playoff ratings require a playoff player total or split",
          );
        if (
          (!next.ratingAppearances &&
            (next.Rating !== 0 || next.averageRating !== 0)) ||
          (next.ratingAppearances &&
            Math.abs(
              next.Rating / next.ratingAppearances - next.averageRating,
            ) > 0.000011)
        )
          throw Error("Inconsistent market average");
        // A market-only rebuild has no new calibrated grade. Keep the stored
        // one while it still describes this row.
        patch = await withPlayerGrade(args.table, expected, patch, seasonFor);
      }
      const normalized: unknown = ctx.db.normalizeId(args.table as never, id);
      const current: unknown =
        typeof normalized === "string"
          ? await ctx.db.get(normalized as never)
          : null;
      if (!object(current))
        throw Error("Rating source row missing or wrong table");
      const postimage = { ...expected, ...patch };
      if (equal(current, postimage)) continue;
      if (!equal(current, expected))
        throw Error("Rating source preimage changed");
      changes.push({ id, patch, postimage });
    }
    let statsRevision: number | undefined;
    if (
      args.publishAfterBatches &&
      (!nhl ||
        new Set(args.rows.map((r): unknown => r.expected.seasonId)).size !== 1)
    )
      throw Error("Expected one NHL publication season");
    if (args.apply) {
      const changedSeasons = new Set<unknown>();
      for (const { id, patch, postimage } of changes) {
        await ctx.db.patch(id as never, patch);
        if (
          args.table !== "playerDayStatLines" &&
          args.table !== "playerDayHighlights"
        )
          changedSeasons.add(postimage.seasonId);
        else
          await syncPlayerDayPerformanceIndex(
            ctx.db as never,
            args.table,
            id,
            postimage,
          );
      }
      for (const seasonId of changedSeasons)
        statsRevision = await invalidatePerformanceSnapshot(
          ctx.db as DatabaseWriter,
          args.table,
          seasonId,
          args.publishAfterBatches === true,
        );
    }
    return {
      ...(args.publishAfterBatches && statsRevision !== undefined
        ? { statsRevision }
        : {}),
      total: args.rows.length,
      already: args.rows.length - changes.length,
      updated: args.apply ? changes.length : 0,
      wouldUpdate: args.apply ? 0 : changes.length,
    };
  },
});

function validOverall(rating?: number | null, rank?: number | null) {
  if (rating == null || rank == null) return rating === rank;
  return (
    Number.isFinite(rating) &&
    rating >= 0 &&
    rating <= 100 &&
    Number.isSafeInteger(rank) &&
    rank >= 1
  );
}
const keeperGrade = v.union(v.number(), v.null());
const keeperChange = v.object({
  player: v.record(v.string(), v.any()),
  line: v.union(v.null(), v.record(v.string(), v.any())),
  next: v.object({
    overallRating: keeperGrade,
    overallRk: keeperGrade,
    salary: v.number(),
    // Overall. A nightly job installed before it existed omits the pair.
    currentRating: v.optional(keeperGrade),
    currentRk: v.optional(keeperGrade),
  }),
});

// Only projected input fields participate in the comparison. Concurrent roster
// or contract changes remain untouched. The current NHL line and profile move
// together, including when a partially completed plan is resumed.
export const publishKeeperBatch = mutation({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    apply: v.boolean(),
    rows: v.array(keeperChange),
  },
  handler: async (ctx, args) => {
    authorizeBatch(
      args.serverSecret,
      args.rows.map((r) => String(r.player._id)),
    );
    if (!args.rows.length || args.rows.length > 50)
      throw Error("Invalid keeper batch");
    if (!(await ctx.db.get(args.seasonId))?.isActive)
      throw Error("Keeper season changed");
    let changedNhl = false;
    let changes = 0;
    for (const { player, line, next } of args.rows) {
      const { overallRating, overallRk, salary, currentRating, currentRk } =
        next;
      if (
        !Number.isSafeInteger(salary) ||
        salary < 1e6 ||
        salary > 1e7 ||
        salary % 50000 ||
        (overallRating === null
          ? overallRk !== null || salary !== 1e6
          : !Number.isFinite(overallRating) ||
            overallRating < 0 ||
            overallRating > 100 ||
            overallRk === null ||
            !Number.isSafeInteger(overallRk) ||
            overallRk < 1) ||
        !validOverall(currentRating, currentRk)
      )
        throw Error("Invalid keeper grade");
      if (typeof player._id !== "string" || !Object.hasOwn(player, "isActive"))
        throw Error("Missing player");
      const id = ctx.db.normalizeId("players", player._id);
      const current = id ? await ctx.db.get(id) : null;
      if (!current || !id || (!current.isActive && !line))
        throw Error("Invalid keeper player");
      const nhl = await ctx.db
        .query("playerNhlStatLines")
        .withIndex("by_seasonId_playerId", (q) =>
          q.eq("seasonId", args.seasonId).eq("playerId", id),
        )
        .unique();
      if (
        (line === null) !== (nhl === null) ||
        (line &&
          (line._id !== nhl?._id ||
            line.playerId !== id ||
            line.seasonId !== args.seasonId))
      )
        throw Error("Keeper season changed");
      const matches = (row: Row, expected: Row) =>
        [
          ...Object.keys(expected),
          "salary",
          "overallRating",
          ...(row._id === id
            ? [
                "overallRk",
                "birthday",
                "nhlPos",
                ...(currentRating === undefined
                  ? []
                  : ["currentRating", "currentRk"]),
              ]
            : [
                "seasonRating",
                "nhlTeam",
                "age",
                "GP",
                "G",
                "A",
                "P",
                "TOI",
                "SOG",
                "HIT",
                "BLK",
                "PPP",
                "W",
                "GA",
                "SV",
                "SA",
              ]),
        ].every((k) => equal(row[k], expected[k]));
      const patch = { overallRating, salary };
      if (
        matches(current, { ...player, ...next }) &&
        (!nhl || matches(nhl, { ...line, ...patch }))
      )
        continue;
      if (!matches(current, player) || (nhl && line && !matches(nhl, line)))
        throw Error("Keeper source changed");
      changes++;
      if (args.apply) {
        await ctx.db.patch(id, next);
        if (nhl) {
          await ctx.db.patch(nhl._id, patch);
          changedNhl = true;
        }
      }
    }
    // Keep the previous complete publication until the keeper workflow verifies every batch.
    if (changedNhl)
      await invalidatePerformanceSnapshot(
        ctx.db,
        "playerNhlStatLines",
        args.seasonId,
        true,
      );
    return {
      total: args.rows.length,
      updated: args.apply ? changes : 0,
      wouldUpdate: args.apply ? 0 : changes,
    };
  },
});

const teamRatingFields: Record<string, readonly string[]> = {
  teamDayStatLines: [...FIELDS, "BS"],
  teamWeekStatLines: [
    "BS",
    "performanceRating",
    "performanceImpact",
    "powerRating",
    "powerRk",
    "formRating",
    "talentRating",
    "powerTalentModel",
    "powerTalentDetails",
  ],
  teamSeasonStatLines: [
    "draftMeritSnapshot",
    "BS",
    "performanceRating",
    "powerRk",
    ...["hart", "norris", "vezina", "calder", "jackAdams", "GMOY"].flatMap(
      (key) => [key + "Rating", key + "Rk"],
    ),
  ],
  matchups: ["homeRank", "awayRank", "previewRating", "performanceRating"],
};

/** Publish reviewed ratings only if the entire source document is unchanged.
 * Replaying a committed batch is safe even after an interrupted run. */
export const publishTeamBatch = mutationGeneric({
  args: {
    afterWeekId: v.optional(v.id("weeks")),
    rebuildSeasonId: v.optional(v.id("seasons")),
    serverSecret: v.string(),
    table: v.string(),
    apply: v.optional(v.boolean()),
    rows: v.array(
      v.object({
        id: v.string(),
        expected: v.record(v.string(), v.any()),
        next: v.record(v.string(), v.any()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    authorizeBatch(
      args.serverSecret,
      args.rows.map((r) => r.id),
    );
    if (!Object.hasOwn(teamRatingFields, args.table))
      throw Error("Invalid team table");
    const rebuild = args.rebuildSeasonId;
    const currentRegular = new Map<string, Row>();
    if (rebuild) {
      if (
        args.table !== "teamSeasonStatLines" ||
        args.rows.some((r) => r.expected.seasonId !== rebuild)
      )
        throw Error("Invalid team rebuild scope");
      const db = ctx.db as unknown as DatabaseWriter;
      const [teams, regular] = await Promise.all([
        db
          .query("teams")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", rebuild))
          .collect(),
        db
          .query("teamSeasonStatLines")
          .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
            q.eq("seasonId", rebuild).eq("seasonType", "RS"),
          )
          .collect(),
      ]);
      assertDraftMembership(
        regular,
        teams.map((t) => t._id),
      );
      for (const row of regular) currentRegular.set(row._id, row);
      const requested = new Set(
        args.rows
          .filter((r) => r.expected.seasonType === "RS")
          .map((r) => r.id),
      );
      if (
        requested.size !== regular.length ||
        regular.some((t) => !requested.has(t._id))
      )
        throw Error("Incomplete team rebuild");
    }
    const allowed = rebuild
      ? [...teamRatingFields[args.table]!, ...FIELDS, "updatedAt"]
      : teamRatingFields[args.table]!;
    const changes: {
      id: string;
      patch: Row;
      seasonId: unknown;
      expected: Row;
    }[] = [];
    for (const { id, expected, next } of args.rows) {
      expectedIdentity(expected, id);
      requireRatingVersions(args.table, next);
      if ("performanceRating" in next && next.performanceRating !== null &&
        !(typeof next.performanceRating === "number" && Number.isFinite(next.performanceRating) && next.performanceRating >= 0))
        throw Error("Invalid team performance grade");
      if ("ratingAppearances" in next &&
        !(typeof next.ratingAppearances === "number" && Number.isSafeInteger(next.ratingAppearances) && next.ratingAppearances >= 0))
        throw Error("Invalid team rating appearances");
      if (
        args.table === "teamWeekStatLines" &&
        ("performanceRating" in next || "performanceImpact" in next) &&
        !(next.performanceRating === null && next.performanceImpact === null) &&
        !(
          typeof next.performanceRating === "number" &&
          next.performanceRating >= 0 &&
          typeof next.performanceImpact === "number"
        )
      )
        throw Error("Incomplete weekly performance");
      if (
        !Object.keys(next).length ||
        Object.entries(next).some(
          ([key, value]) =>
            !allowed.includes(key) ||
            (typeof value === "number" && !Number.isFinite(value)),
        )
      )
        throw Error("Invalid team rating patch");
      const normalized = ctx.db.normalizeId(args.table as never, id);
      if (!normalized) throw Error("Invalid team rating identity");
      const current: unknown =
        currentRegular.get(id) ?? (await ctx.db.get(normalized));
      if (equal(current, { ...expected, ...next })) continue;
      if (
        args.table === "teamWeekStatLines" &&
        current &&
        (next.powerTalentDetails as Row | undefined)?.overallGrades
      ) {
        const hydrated = await withPowerObservations(
          ctx.db as never,
          current as Parameters<typeof withPowerObservations>[1],
        );
        if (
          equal(hydrated, {
            ...expected,
            ...next,
            powerObservationId: hydrated.powerObservationId,
          })
        )
          continue;
      }
      if (!equal(current, expected)) throw Error("Team rating source changed");
      if (args.table === "matchups")
        await checkMatchupPreview(
          ctx.db as DatabaseReader,
          expected,
          next,
          args.afterWeekId,
        );
      changes.push({
        id,
        patch: { ...next },
        seasonId: expected.seasonId,
        expected,
      });
    }
    if (args.apply === true) {
      const power = powerWrites(ctx.db as never, args.table);
      const touched = new Set<unknown>();
      for (const { id, patch, seasonId, expected } of changes) {
        await power.prepare(expected, patch);
        await ctx.db.patch(id as never, patch);
        touched.add(rebuild ?? seasonId);
      }
      for (const seasonId of touched)
        await invalidatePerformanceSnapshot(
          ctx.db as never,
          args.table,
          seasonId,
        );
      await power.flush();
    }
    return {
      changed: changes.length,
      already: args.rows.length - changes.length,
    };
  },
});

const draftScope = { serverSecret: v.string(), seasonId: v.id("seasons") };
/** One season per call. Never send stat rows or draft snapshots to the operator. */
export const previewRankedAwards = query({
  args: draftScope,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret, "Unauthorized rating maintenance");
    const [teams, rows] = await Promise.all([
      ctx.db
        .query("teams")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
        .collect(),
      ctx.db
        .query("teamSeasonStatLines")
        .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
          q.eq("seasonId", args.seasonId).eq("seasonType", "RS"),
        )
        .collect(),
    ]);
    const owners = new Map<string, string>(
      await Promise.all(
        teams.map(async (t) => {
          const franchise = await ctx.db.get(t.franchiseId);
          return [t._id, franchise?.ownerId ?? ""] as const;
        }),
      ),
    );
    const podiums = rankedTeamPodiums(rows, owners);
    return rankedAwardKeys.map((award) => {
      const podium = podiums[award];
      return {
        award,
        ownerId: podium ? owners.get(podium.winnerId)! : null,
        nomineeIds: podium ? podium.nomineeIds.map((id) => owners.get(id)!) : [],
      };
    });
  },
});

export const readTeamDraftInputs = query({
  args: { ...draftScope, cutoff: v.optional(v.number()) },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret, "Unauthorized rating maintenance");
    return teamDraftInputs(ctx.db, args.seasonId, args.cutoff);
  },
});
export const previewDraftRatings = query({
  args: draftScope,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret, "Unauthorized rating maintenance");
    return previewDraftSeason(ctx.db, args.seasonId);
  },
});
export const publishDraftRatings = mutation({
  args: { ...draftScope, revision: v.string() },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret, "Unauthorized rating maintenance");
    return applyDraftSeason(ctx.db, args.seasonId, args.revision);
  },
});

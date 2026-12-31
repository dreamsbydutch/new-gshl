import { NHL_HOCKEY_OVERALL_VERSION as MODEL } from "../src/lib/utils/domain/rating-versions";
import { mutation, query } from "./_generated/server";
import { seasonLink } from "./lib/nhlSeasonLink";
import { v, type Infer } from "convex/values";
import { requireServerSecret } from "./lib/auth";
import {
  nightlyPlayerFields,
  nightlyTeamFields,
} from "./lib/nightlyNhlStatFields";
import { type nhlStatLineHockeyRating } from "./lib/nhlSeasonValueFields";
import {
  invalidatePerformanceSnapshot,
  sourceRevision,
} from "./lib/performanceSnapshots";
import { validateSeasonValue } from "./nhlSeasonValues";
import { NIGHTLY_NHL_ATOMIC_LIMIT } from "../src/lib/utils/domain/nightly-nhl-refresh";

import {
  planOfficialNhlIdentity,
  planHistoricalNhlIdentityBatch,
} from "./lib/nhlIdentity";

type Row = Record<string, unknown>;
const playerFields = v.object({
  ...nightlyPlayerFields,
  seasonTalent: v.optional(v.number()),
  seasonTalentRank: v.optional(v.number()),
  seasonTalentLeagueRank: v.optional(v.number()),
  seasonTalentStatus: v.optional(
    v.union(v.literal("live"), v.literal("live-native"), v.literal("no-shots")),
  ),
});
function authorize(secret: string) {
  requireServerSecret(secret, "Unauthorized NHL refresh");
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}
function population(rows: readonly Row[]) {
  return stable(
    [...rows].sort((a, b) => String(a._id).localeCompare(String(b._id))),
  );
}

// Compare the complete snapshot without sorting and serializing every nested
// field twice per batch. Object key order is irrelevant, array order matters.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value: unknown, index) => sameValue(value, b[index]))
    );
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(b, key) || !sameValue((a as Row)[key], (b as Row)[key]))
      return false;
  }
  return true;
}

function sameStatsPopulation(current: Row[], expected: unknown[]) {
  if (current.length !== expected.length) return false;
  const remaining = new Map(current.map((row) => [row._id, row]));
  for (const row of expected) {
    if (!row || typeof row !== "object" || !("_id" in row)) return false;
    if (!sameValue(remaining.get(row._id), row)) return false;
    remaining.delete(row._id);
  }
  return remaining.size === 0;
}

const officialIdentity = v.object({
  nhlPlayerId: v.number(),
  firstName: v.string(),
  lastName: v.string(),
  birthDate: v.string(),
  position: v.union(
    v.literal("C"),
    v.literal("L"),
    v.literal("R"),
    v.literal("LW"),
    v.literal("RW"),
    v.literal("D"),
    v.literal("G"),
  ),
  teamAbbr: v.optional(v.union(v.string(), v.null())),
  jerseyNum: v.optional(v.union(v.number(), v.null())),
  heightInInches: v.optional(v.union(v.number(), v.null())),
  weightInPounds: v.optional(v.union(v.number(), v.null())),
  handedness: v.optional(v.union(v.string(), v.null())),
  country: v.optional(v.union(v.string(), v.null())),
  sourceUrl: v.string(),
  sourceFetchedAt: v.number(),
  sourceSha256: v.string(),
});
/** Official-ID provisioning for NHL debutants. A name alone can never merge people. */
export const provisionIdentity = mutation({
  args: {
    serverSecret: v.string(),
    official: officialIdentity,
    historicalSeasonId: v.optional(v.id("seasons")),
    expectedPlayerPopulation: v.array(
      v.object({
        _id: v.id("players"),
        nhlApiId: v.optional(v.union(v.string(), v.null())),
      }),
    ),
    apply: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    authorize(args.serverSecret);
    if (args.historicalSeasonId !== undefined) {
      const season = await ctx.db.get(args.historicalSeasonId);
      const year = Number(season?.year);
      if (
        season?.nhlOnly !== true ||
        !Number.isInteger(year) ||
        year < 2009 ||
        year > 2013
      )
        throw Error("Historical identity requires a 2008–13 NHL-only season");
    }
    const players = await ctx.db.query("players").take(5001);
    const minimal = players.map((player) => ({
      _id: player._id,
      ...(player.nhlApiId === undefined ? {} : { nhlApiId: player.nhlApiId }),
    }));
    if (
      players.length > 5000 ||
      args.expectedPlayerPopulation.length > 5000 ||
      population(minimal) !== population(args.expectedPlayerPopulation)
    )
      throw Error("Canonical NHL identity population snapshot changed");
    const plan = planOfficialNhlIdentity(
      args.official,
      players,
      args.historicalSeasonId !== undefined,
    );
    if (plan.action === "existing")
      return {
        action: plan.action,
        playerId: plan.playerId,
        player: { _id: plan.playerId, nhlApiId: plan.token },
        apply: args.apply ?? false,
      };
    if (plan.action === "link") {
      if (args.apply)
        await ctx.db.patch(plan.playerId as (typeof players)[number]["_id"], {
          nhlApiId: plan.token,
        });
      return {
        action: plan.action,
        playerId: plan.playerId,
        player: {
          _id: plan.playerId,
          nhlApiId: args.apply ? plan.token : plan.previousNhlApiId,
        },
        apply: args.apply ?? false,
      };
    }
    const playerId = args.apply
      ? await ctx.db.insert("players", plan.document)
      : null;
    return {
      action: plan.action,
      playerId,
      player: playerId ? { _id: playerId, nhlApiId: plan.token } : null,
      apply: args.apply ?? false,
    };
  },
});
/** Historical-only bounded transaction: one population read/CAS, all decisions before writes. */
export const provisionHistoricalIdentities = mutation({
  args: {
    serverSecret: v.string(),
    historicalSeasonId: v.id("seasons"),
    officials: v.array(officialIdentity),
    expectedPlayerPopulation: v.array(
      v.object({
        _id: v.id("players"),
        nhlApiId: v.optional(v.union(v.string(), v.null())),
      }),
    ),
    apply: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    authorize(args.serverSecret);
    const season = await ctx.db.get(args.historicalSeasonId),
      year = Number(season?.year);
    if (
      season?.nhlOnly !== true ||
      !Number.isInteger(year) ||
      year < 2009 ||
      year > 2013
    )
      throw Error("Historical identity requires a 2008–13 NHL-only season");
    const players = await ctx.db.query("players").take(5001);
    const minimal = players.map((p) => ({
      _id: p._id,
      ...(p.nhlApiId === undefined ? {} : { nhlApiId: p.nhlApiId }),
    }));
    if (
      players.length > 5000 ||
      args.expectedPlayerPopulation.length > 5000 ||
      population(minimal) !== population(args.expectedPlayerPopulation)
    )
      throw Error("Canonical NHL identity population snapshot changed");
    const plans = planHistoricalNhlIdentityBatch(args.officials, players);
    const rows = [];
    for (const plan of plans) {
      let playerId = plan.playerId;
      if (args.apply && plan.action === "create")
        playerId = await ctx.db.insert("players", plan.document);
      else if (args.apply && plan.action === "link")
        await ctx.db.patch(plan.playerId as (typeof players)[number]["_id"], {
          nhlApiId: plan.token,
        });
      rows.push({
        nhlPlayerId: plan.nhlPlayerId,
        action: plan.action,
        playerId,
      });
    }
    return {
      apply: args.apply ?? false,
      matched: plans.length,
      created: plans.filter((p) => p.action === "create").length,
      linked: plans.filter((p) => p.action === "link").length,
      existing: plans.filter((p) => p.action === "existing").length,
      rows,
    };
  },
});
function validatePlayer(fields: Infer<typeof playerFields>) {
  const required =
    fields.posGroup === "G"
      ? ["GP", "GS", "W", "GA", "GAA", "SV", "SA", "SO", "QS", "RBS", "TOI"]
      : ["GP", "G", "A", "P", "PM", "PIM", "PPP", "SOG", "HIT", "BLK", "TOI"];
  if (
    Object.keys(fields).some((k) => !Object.hasOwn(playerFields.fields, k)) ||
    Object.keys(nightlyPlayerFields).some((k) => !Object.hasOwn(fields, k))
  )
    throw Error("Complete native fields required; protected fields forbidden");
  for (const [key, value] of Object.entries(fields)) {
    if (["posGroup", "nhlPos", "nhlTeam", "seasonTalentStatus"].includes(key))
      continue;
    if (value === null && !required.includes(key)) continue;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      (key !== "PM" && value < 0) ||
      (!["TOI", "GAA", "SVP", "seasonRating", "seasonTalent"].includes(key) &&
        !Number.isSafeInteger(value))
    )
      throw Error("Invalid or incomplete native NHL statistic");
  }
  if (
    !fields.GP ||
    !["F", "D", "G"].includes(fields.posGroup) ||
    !fields.nhlPos.length ||
    !fields.nhlTeam.length
  )
    throw Error("Positive games and explicit NHL role/team required");
  if (
    fields.seasonRating === null &&
    !(fields.posGroup === "G" && (fields.TOI === 0 || fields.SA === 0))
  )
    throw Error("Invalid or incomplete native NHL statistic");
  if (fields.posGroup === "G") {
    if (
      fields.GS! > fields.GP ||
      fields.W! > fields.GP ||
      fields.SO! > fields.GP ||
      fields.QS! + fields.RBS! > fields.GS! ||
      fields.SV! > fields.SA! ||
      (fields.SVP === null
        ? fields.SA !== 0 || fields.SV !== 0
        : fields.SVP > 1)
    )
      throw Error("Invalid goalie exposure or save percentage");
  } else if (
    fields.P !== fields.G! + fields.A! ||
    fields.PPP! > fields.P ||
    fields.G! > fields.SOG!
  )
    throw Error("Skater totals do not reconcile");
}

export const snapshot = query({
  args: { seasonId: v.id("seasons"), serverSecret: v.string() },
  handler: async (ctx, args) => {
    authorize(args.serverSecret);
    const season = await ctx.db.get(args.seasonId);
    if (!season) throw Error("Canonical season missing");
    const [players, stats, teams, teamStats] = await Promise.all([
      ctx.db.query("players").take(5001),
      ctx.db
        .query("playerNhlStatLines")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
        .take(2001),
      ctx.db.query("nhlTeams").take(65),
      ctx.db
        .query("nhlTeamSeasonStatLines")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
        .take(65),
    ]);
    if (
      players.length > 5000 ||
      stats.length > 2000 ||
      teams.length > 64 ||
      teamStats.length > 64
    )
      throw Error("NHL snapshot exceeds bounded population guard");
    return {
      season,
      statsRevision: await sourceRevision(
        ctx.db,
        args.seasonId,
        "playerNhlStatLines",
      ),
      players: players.map((p) => ({ _id: p._id, nhlApiId: p.nhlApiId })),
      stats,
      teams,
      teamStats,
    };
  },
});

/** Bounded, non-destructive official NHL refresh. All preconditions precede writes. */
export const refreshBatch = mutation({
  args: {
    seasonId: v.id("seasons"),
    serverSecret: v.string(),
    sourceFetchedAt: v.number(),
    sourceSha256: v.string(),
    expectedSeason: v.any(),
    completeSeason: v.optional(v.boolean()),
    expectedStatsPopulation: v.optional(v.array(v.any())),
    expectedStatsRevision: v.optional(v.number()),
    players: v.array(
      v.object({
        nhlPlayerId: v.number(),
        playerId: v.id("players"),
        expectedRow: v.optional(v.any()),
        fields: playerFields,
      }),
    ),
    teams: v.array(
      v.object({
        nhlTeamId: v.id("nhlTeams"),
        abbr: v.string(),
        expectedRow: v.any(),
        fields: v.object(nightlyTeamFields),
      }),
    ),
    apply: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    authorize(args.serverSecret);
    if (
      !Number.isSafeInteger(args.sourceFetchedAt) ||
      args.sourceFetchedAt <= 0 ||
      args.sourceFetchedAt > Date.now() + 300000 ||
      !/^[a-f0-9]{64}$/.test(args.sourceSha256)
    )
      throw Error("Invalid official NHL source provenance");
    if (
      args.players.length + args.teams.length < 1 ||
      args.players.length + args.teams.length >
        (args.completeSeason ? NIGHTLY_NHL_ATOMIC_LIMIT : 100) ||
      new Set(args.players.map((p) => p.playerId)).size !==
        args.players.length ||
      new Set(args.players.map((p) => p.nhlPlayerId)).size !==
        args.players.length ||
      new Set(args.teams.map((t) => t.nhlTeamId)).size !== args.teams.length
    )
      throw Error("Invalid NHL refresh row count or duplicate identities");
    const season = await ctx.db.get(args.seasonId);
    if (!season || stable(season) !== stable(args.expectedSeason))
      throw Error("Canonical season snapshot changed");
    const revision = await sourceRevision(
      ctx.db,
      args.seasonId,
      "playerNhlStatLines",
    );
    const scoped = args.expectedStatsRevision !== undefined;
    if (
      scoped &&
      (revision !== args.expectedStatsRevision || args.expectedStatsPopulation)
    )
      throw Error("NHL category population snapshot changed");
    // Older operators continue to supply and verify the complete cohort.
    const current =
      scoped && !args.completeSeason
        ? (
            await Promise.all(
              args.players.map(({ playerId }) =>
                ctx.db
                  .query("playerNhlStatLines")
                  .withIndex("by_seasonId_playerId", (q) =>
                    q.eq("seasonId", args.seasonId).eq("playerId", playerId),
                  )
                  .take(2),
              ),
            )
          ).flat()
        : await ctx.db
            .query("playerNhlStatLines")
            .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
            .take(2001);
    if (
      !scoped &&
      (!args.expectedStatsPopulation ||
        current.length > 2000 ||
        !sameStatsPopulation(current, args.expectedStatsPopulation))
    )
      throw Error("NHL category population snapshot changed");
    const byPlayer = new Map<string, (typeof current)[number] | null>();
    for (const row of current)
      byPlayer.set(row.playerId, byPlayer.has(row.playerId) ? null : row);
    if (args.completeSeason) {
      if (current.length > 2000) throw Error("NHL season exceeds capacity");
      const incomingPlayers = new Set<string>(
        args.players.map((p) => p.playerId),
      );
      if (current.some((row) => !incomingPlayers.has(row.playerId)))
        throw Error("Complete NHL refresh cannot omit a stored player");
    }
    const plans: {
      table: "playerNhlStatLines" | "nhlTeamSeasonStatLines";
      id: string | null;
      fields: Row;
      changed: boolean;
      invalidate: boolean;
    }[] = [];
    for (const entry of args.players) {
      validatePlayer(entry.fields);
      const {
        seasonTalent: grade,
        seasonTalentRank: rank,
        seasonTalentLeagueRank: league,
        seasonTalentStatus: status,
      } = entry.fields;
      if (
        [grade, rank, league, status].some((x) => x !== undefined) &&
        (Number(season.year) < 2027 ||
          grade === undefined ||
          grade > 115 ||
          rank === undefined ||
          league === undefined ||
          rank < 1 ||
          rank > league ||
          league > 2000 ||
          !status ||
          (status === "no-shots" &&
            (entry.fields.posGroup !== "G" ||
              entry.fields.SA !== 0 ||
              grade !== 70)))
      )
        throw Error("Invalid live season talent");
      if (!Number.isSafeInteger(entry.nhlPlayerId) || entry.nhlPlayerId <= 0)
        throw Error("Invalid NHL identity");
      const token = String(entry.nhlPlayerId);
      const players = await ctx.db
        .query("players")
        .withIndex("by_nhlApiId", (q) => q.eq("nhlApiId", token))
        .take(2);
      if (players.length !== 1 || players[0]!._id !== entry.playerId)
        throw Error("Missing or ambiguous canonical NHL player");
      const existing = byPlayer.get(entry.playerId);
      if (existing === null)
        throw Error("Duplicate canonical NHL season stat line");
      const row = existing ?? null;
      if (!args.completeSeason && !sameValue(row, entry.expectedRow))
        throw Error("NHL player row snapshot changed");
      if (
        row?.nhlStatsSourceFetchedAt &&
        row.nhlStatsSourceFetchedAt > args.sourceFetchedAt
      )
        throw Error("Older NHL player source refused");
      const sources = await ctx.db
        .query("nhlSeasonValues")
        .withIndex("by_identity", (q) =>
          q
            .eq("seasonId", args.seasonId)
            .eq("gameType", 2)
            .eq("profile", "core")
            .eq("modelVersion", MODEL)
            .eq("nhlPlayerId", entry.nhlPlayerId),
        )
        .take(2);
      if (sources.length > 1) throw Error("Ambiguous reviewed hockey source");
      const source = sources[0];
      let hockeyRating: Infer<typeof nhlStatLineHockeyRating> = {
        modelVersion: MODEL,
        units: "goals-above-same-position-reference",
        nhlPlayerId: entry.nhlPlayerId,
        identityResolution: "canonical",
        seasonValue: null,
        rank: null,
        qualification: "missing-source",
        reasons: [
          "stale-nhl-hockey-source: No matching reviewed source for this official native-stat snapshot.",
        ],
      };
      if (source) {
        validateSeasonValue(source, MODEL);
        if (
          source.playerId !== entry.playerId ||
          source.nhlSeason !==
            Number(`${Number(season.year) - 1}${season.year}`)
        )
          throw Error("Reviewed hockey source identity or season mismatch");
        // Native TOI is recorded to two decimal minutes. A source's official-minute
        // coverage must reproduce that same value; uncertain exposure is withheld.
        const officialMinutes =
          Math.round(
            source.minutes *
              source.hockeyOverall!.coverage.officialMinutes *
              100,
          ) / 100;
        const unchanged =
          row !== null &&
          Object.keys(nightlyPlayerFields)
            .filter((k) => !["seasonRating", "nhlTeam", "nhlPos"].includes(k))
            .every(
              (k) =>
                stable(row[k as keyof typeof row]) ===
                stable(entry.fields[k as keyof typeof entry.fields]),
            );
        const existingAssociation = row?.hockeyRating;
        const matchesSource =
          unchanged &&
          existingAssociation?.sourceId === source._id &&
          ![
            "missing-source",
            "source-stat-mismatch",
            "unresolved-player",
          ].includes(existingAssociation.qualification) &&
          source.games === entry.fields.GP &&
          source.position === entry.fields.posGroup &&
          officialMinutes === Math.round(entry.fields.TOI! * 100) / 100;
        hockeyRating = seasonLink(
          {
            ...hockeyRating,
            sourceId: source._id,
            sourceFetchedAt: source.sourceFetchedAt,
            sourceGames: source.games,
            sourcePosition: source.position,
            ...(matchesSource
              ? {
                  seasonValue: source.seasonValue,
                  rank: source.rank,
                  qualification: source.hockeyOverall!.qualification,
                  reasons: [
                    ...source.missing,
                    ...source.hockeyOverall!.warnings,
                  ],
                }
              : {}),
          },
          source.sourceHash,
        );
      }
      const stats = {
        ...entry.fields,
        seasonId: args.seasonId,
        playerId: entry.playerId,
        hockeyRating,
      };
      const fields = {
        ...stats,
        nhlStatsSourceFetchedAt: args.sourceFetchedAt,
        nhlStatsSourceSha256: args.sourceSha256,
      };
      const invalidate =
        !row ||
        Object.entries(stats).some(
          ([key, value]) => !sameValue(row[key as keyof typeof row], value),
        );
      const changed =
        invalidate ||
        row?.nhlStatsSourceFetchedAt !== args.sourceFetchedAt ||
        row?.nhlStatsSourceSha256 !== args.sourceSha256;
      plans.push({
        table: "playerNhlStatLines",
        id: row?._id ?? null,
        fields,
        changed,
        invalidate,
      });
    }
    for (const entry of args.teams) {
      const team = await ctx.db.get(entry.nhlTeamId);
      const identities = await ctx.db
        .query("nhlTeams")
        .withIndex("by_abbr", (q) => q.eq("abbr", entry.abbr))
        .take(2);
      if (
        team?.abbr !== entry.abbr ||
        identities.length !== 1 ||
        identities[0]!._id !== team._id
      )
        throw Error("Missing or ambiguous canonical NHL team");
      if (
        Object.keys(entry.fields).length !==
          Object.keys(nightlyTeamFields).length ||
        Object.entries(entry.fields).some(
          ([k, x]) =>
            !Object.hasOwn(nightlyTeamFields, k) ||
            !Number.isSafeInteger(x) ||
            x < 0,
        ) ||
        entry.fields.GP !==
          entry.fields.W + entry.fields.L + entry.fields.OTL ||
        entry.fields.P !== entry.fields.W * 2 + entry.fields.OTL
      )
        throw Error("Invalid NHL team summary");
      const matches = await ctx.db
        .query("nhlTeamSeasonStatLines")
        .withIndex("by_seasonId_nhlTeamId", (q) =>
          q.eq("seasonId", args.seasonId).eq("nhlTeamId", entry.nhlTeamId),
        )
        .take(2);
      if (matches.length > 1)
        throw Error("Duplicate NHL team season stat line");
      const row = matches[0] ?? null;
      if (stable(row) !== stable(entry.expectedRow))
        throw Error("NHL team row snapshot changed");
      if (row && row.sourceFetchedAt > args.sourceFetchedAt)
        throw Error("Older NHL team source refused");
      const fields = {
        ...entry.fields,
        seasonId: args.seasonId,
        nhlTeamId: entry.nhlTeamId,
        sourceFetchedAt: args.sourceFetchedAt,
        sourceSha256: args.sourceSha256,
      };
      const changed =
        !row ||
        Object.entries(fields).some(
          ([k, x]) => stable(row[k as keyof typeof row]) !== stable(x),
        );
      plans.push({
        table: "nhlTeamSeasonStatLines",
        id: row?._id ?? null,
        fields,
        changed,
        invalidate: changed,
      });
    }
    const rows = [];
    if (args.apply) {
      const changedTables = new Set<string>();
      for (const plan of plans) {
        let id = plan.id;
        if (plan.changed) {
          if (id) await ctx.db.patch(id as never, plan.fields);
          else id = await ctx.db.insert(plan.table, plan.fields as never);
          if (plan.invalidate && plan.table !== "playerNhlStatLines")
            changedTables.add(plan.table);
        }
        if (!scoped && !args.completeSeason)
          rows.push({ table: plan.table, row: await ctx.db.get(id! as never) });
      }
      for (const table of changedTables)
        await invalidatePerformanceSnapshot(ctx.db, table, args.seasonId);
    }
    const changedNhl =
      args.apply &&
      plans.some((p) => p.invalidate && p.table === "playerNhlStatLines");
    const statsRevision = changedNhl
      ? await invalidatePerformanceSnapshot(
          ctx.db,
          "playerNhlStatLines",
          args.seasonId,
          scoped,
        )
      : revision;
    return {
      statsRevision,
      apply: args.apply ?? false,
      matched: plans.length,
      changed: plans.filter((p) => p.changed).length,
      updated: args.apply ? plans.filter((p) => p.changed).length : 0,
      rows,
    };
  },
});

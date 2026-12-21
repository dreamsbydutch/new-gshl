import { v } from "convex/values";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { requireServerSecret } from "./lib/auth";
import { utcTimestampToDateKey } from "./lib/timestamps";
import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
import {
  needsLandingBioFallback,
  parseNhlLandingBio,
  parseNhlRosterPlayers,
  parseStandingsTeamAbbrs,
  planNhlPlayerBioPatch,
  type ExistingPlayerBio,
  type NhlApiBioRecord,
  type NhlLandingApiResponse,
  type NhlRosterApiResponse,
} from "./lib/nhlPlayerBioSync";

const NHL_API_BASE = "https://api-web.nhle.com/v1";
const BATCH_SIZE = 50;
const MAX_LANDING_FALLBACKS_PER_RUN = 150;

const bioRecordValidator = v.object({
  nhlApiId: v.string(),
  teamAbbr: v.union(v.string(), v.null()),
  jerseyNum: v.union(v.number(), v.null()),
  height: v.union(v.string(), v.null()),
  weight: v.union(v.number(), v.null()),
  handedness: v.union(v.literal("L"), v.literal("R"), v.null()),
  country: v.union(v.string(), v.null()),
  birthDate: v.union(v.string(), v.null()),
  onActiveRoster: v.boolean(),
});

async function fetchJsonWithRetry<T>(url: string, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          accept: "application/json",
          "user-agent": "GSHL-NHL-Bio-Sync/1.0",
        },
      });
      if (response.ok) return (await response.json()) as T;
      if (response.status < 500 && response.status !== 429) {
        throw new Error(`NHL API ${response.status} for ${url}`);
      }
      lastError = new Error(`NHL API ${response.status} for ${url}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt + 1 < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  throw lastError;
}

/**
 * Lists current-season NHL stat players who were not on any of the 32 active rosters
 * and have empty/stale NHL team or missing bio fields, so we can fetch their landing bio.
 */
export const listFallbackCandidates = internalQuery({
  args: {
    rosterNhlApiIds: v.array(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.max(
      1,
      Math.min(args.limit ?? MAX_LANDING_FALLBACKS_PER_RUN, 200),
    );
    const seasons: Doc<"seasons">[] = selectSeasonScope(
      await ctx.db.query("seasons").collect(),
    );
    const today = utcTimestampToDateKey(Date.now())!;
    const activeSeason: Doc<"seasons"> | undefined =
      seasons.find((s) => {
        const start = utcTimestampToDateKey(s.startDate);
        const end = utcTimestampToDateKey(s.endDate);
        return start !== null && end !== null && start <= today && today <= end;
      }) ?? seasons.at(-1);
    if (!activeSeason) return [];

    const statLines = await ctx.db
      .query("playerNhlStatLines")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", activeSeason._id))
      .take(2000);

    const rosterSet = new Set(args.rosterNhlApiIds);
    const candidates: Array<{
      nhlApiId: string;
      latestStatTeam: string | null;
    }> = [];

    for (const line of statLines) {
      if (candidates.length >= limit) break;
      const player = (await ctx.db.get(
        line.playerId as Id<"players">,
      )) as ExistingPlayerBio | null;
      const nhlApiId = player?.nhlApiId ?? null;
      if (!player || !nhlApiId || rosterSet.has(nhlApiId)) continue;
      const statTeams = Array.isArray(line.nhlTeam) ? line.nhlTeam : [];
      const latestStatTeam = statTeams.at(-1) ?? null;
      if (needsLandingBioFallback(player, latestStatTeam)) {
        candidates.push({
          nhlApiId,
          latestStatTeam,
        });
      }
    }

    return candidates;
  },
});

export const applyBioBatch = internalMutation({
  args: {
    records: v.array(bioRecordValidator),
    nowMs: v.number(),
    apply: v.boolean(),
  },
  handler: async (ctx, args) => {
    let matched = 0;
    let updated = 0;
    let unchanged = 0;
    let unmatched = 0;
    let ambiguous = 0;
    const sampleUpdates: Array<{
      playerId: string;
      fullName: string;
      fields: string[];
    }> = [];

    for (const record of args.records) {
      const players = await ctx.db
        .query("players")
        .withIndex("by_nhlApiId", (q) => q.eq("nhlApiId", record.nhlApiId))
        .take(2);
      if (players.length === 0) {
        unmatched += 1;
        continue;
      }
      if (players.length > 1) {
        ambiguous += 1;
        continue;
      }
      matched += 1;
      const player = players[0]!;
      const patch = planNhlPlayerBioPatch(player, record, args.nowMs);
      const changedFields = Object.keys(patch);
      if (changedFields.length === 0) {
        unchanged += 1;
        continue;
      }
      if (args.apply) {
        await ctx.db.patch(player._id, {
          ...patch,
          updatedAt: args.nowMs,
        });
      }
      updated += 1;
      if (sampleUpdates.length < 15) {
        sampleUpdates.push({
          playerId: player._id,
          fullName: player.fullName,
          fields: changedFields,
        });
      }
    }

    return {
      matched,
      updated,
      unchanged,
      unmatched,
      ambiguous,
      sampleUpdates,
    };
  },
});

export type NhlBioSyncSummary = {
  apply: boolean;
  teamsFetched: number;
  rosterPlayersFetched: number;
  fallbackCandidatesChecked: number;
  fallbackBiosFetched: number;
  matched: number;
  updated: number;
  unchanged: number;
  unmatched: number;
  ambiguous: number;
  sampleUpdates: Array<{
    playerId: string;
    fullName: string;
    fields: string[];
  }>;
};

async function executeNhlBioSync(
  ctx: ActionCtx,
  options: { apply: boolean; maxFallbackLookups?: number },
): Promise<NhlBioSyncSummary> {
  const nowMs = Date.now();
  const standings = await fetchJsonWithRetry<unknown>(
    `${NHL_API_BASE}/standings/now`,
  );
  const teamAbbrs = parseStandingsTeamAbbrs(standings);
  if (teamAbbrs.length < 30) {
    throw new Error(
      `Unexpected NHL standings team count (${teamAbbrs.length}); aborting bio sync`,
    );
  }

  const byNhlApiId = new Map<string, NhlApiBioRecord>();
  // Fetch in modest chunks of 4 to stay polite to api-web.nhle.com.
  for (let i = 0; i < teamAbbrs.length; i += 4) {
    const slice = teamAbbrs.slice(i, i + 4);
    const results = await Promise.all(
      slice.map(async (abbr) => {
        const roster = await fetchJsonWithRetry<NhlRosterApiResponse>(
          `${NHL_API_BASE}/roster/${abbr}/current`,
        );
        return parseNhlRosterPlayers(abbr, roster);
      }),
    );
    for (const players of results) {
      for (const player of players) {
        byNhlApiId.set(player.nhlApiId, player);
      }
    }
  }

  const rosterPlayersFetched = byNhlApiId.size;
  const fallbackCandidates = (await ctx.runQuery(
    internal.nhlPlayerBios.listFallbackCandidates,
    {
      rosterNhlApiIds: [...byNhlApiId.keys()],
      limit: options.maxFallbackLookups ?? MAX_LANDING_FALLBACKS_PER_RUN,
    },
  )) as Array<{ nhlApiId: string; latestStatTeam: string | null }>;

  let fallbackBiosFetched = 0;
  for (let i = 0; i < fallbackCandidates.length; i += 4) {
    const slice = fallbackCandidates.slice(i, i + 4);
    const results = await Promise.all(
      slice.map(async (candidate) => {
        try {
          const landing = await fetchJsonWithRetry<NhlLandingApiResponse>(
            `${NHL_API_BASE}/player/${candidate.nhlApiId}/landing`,
          );
          return parseNhlLandingBio(landing, candidate.latestStatTeam);
        } catch {
          return null;
        }
      }),
    );
    for (const bio of results) {
      if (bio) {
        byNhlApiId.set(bio.nhlApiId, bio);
        fallbackBiosFetched += 1;
      }
    }
  }

  const records = [...byNhlApiId.values()];
  const totals: NhlBioSyncSummary = {
    apply: options.apply,
    teamsFetched: teamAbbrs.length,
    rosterPlayersFetched,
    fallbackCandidatesChecked: fallbackCandidates.length,
    fallbackBiosFetched,
    matched: 0,
    updated: 0,
    unchanged: 0,
    unmatched: 0,
    ambiguous: 0,
    sampleUpdates: [],
  };

  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batchResult = (await ctx.runMutation(
      internal.nhlPlayerBios.applyBioBatch,
      {
        records: records.slice(i, i + BATCH_SIZE),
        nowMs,
        apply: options.apply,
      },
    )) as Omit<
      NhlBioSyncSummary,
      | "apply"
      | "teamsFetched"
      | "rosterPlayersFetched"
      | "fallbackCandidatesChecked"
      | "fallbackBiosFetched"
    >;
    totals.matched += batchResult.matched;
    totals.updated += batchResult.updated;
    totals.unchanged += batchResult.unchanged;
    totals.unmatched += batchResult.unmatched;
    totals.ambiguous += batchResult.ambiguous;
    if (totals.sampleUpdates.length < 25) {
      totals.sampleUpdates.push(
        ...batchResult.sampleUpdates.slice(0, 25 - totals.sampleUpdates.length),
      );
    }
  }

  return totals;
}

export const syncDaily = internalAction({
  args: {},
  handler: async (ctx): Promise<NhlBioSyncSummary> =>
    executeNhlBioSync(ctx, { apply: true }),
});

/** Operator-callable NHL bio sync (defaults to read-only dry run unless apply: true). */
export const runSync = action({
  args: {
    serverSecret: v.string(),
    apply: v.optional(v.boolean()),
    maxFallbackLookups: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<NhlBioSyncSummary> => {
    requireServerSecret(args.serverSecret);
    return executeNhlBioSync(ctx, {
      apply: args.apply === true,
      maxFallbackLookups: args.maxFallbackLookups,
    });
  },
});

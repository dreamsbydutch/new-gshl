import { v } from "convex/values";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireServerSecret } from "./lib/auth";
import { utcTimestampToDateKey } from "./lib/timestamps";
import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
import {
  needsLandingBioFallback,
  planNhlPlayerBioPatch,
} from "./lib/nhlPlayerBioSync";
import type { ExistingPlayerBio } from "./lib/types/nhlPlayerBioSync";
import {
  MAX_LANDING_FALLBACKS_PER_RUN,
  executeNhlBioSync,
} from "./lib/nhlPlayerBioSyncRun";
import type { NhlBioSyncSummary } from "./lib/types/nhlPlayerBioSyncRun";
import { syncPlayers } from "./lib/storedLists";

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
        await syncPlayers(ctx, [player._id]);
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

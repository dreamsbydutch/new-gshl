import { leagueDay } from "../src/lib/utils/core/league-day";
import { scheduleAfter } from "./lib/scheduling";
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/prefer-optional-chain */
import { ConvexError, v } from "convex/values";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";

import { requireCommissioner, requireServerSecret } from "./lib/auth";
import type {
  WeeklyEdition,
  WeeklyEditionArticleCount,
  WeeklyEditionContent,
  WeeklyEditionFactPacket,
} from "../src/lib/types";
import {
  buildWeeklyEditionArchiveSummary,
  buildWeeklyEditionHomeSummary,
  buildWeeklyEditionNewsroomSummary,
  buildWeeklyEditionRevisionSummary,
  hashWeeklyEditionSource,
} from "../src/lib/utils/features/weekly-edition";
import { NEWSROOM_MODEL_OPTIONS } from "../src/lib/utils/features/weekly-edition-openai";
import { toUtcTimestamp } from "./lib/timestamps";
import { prepareEditionInjuryContext } from "./lib/weeklyEditionInjuries";

import {
  editEdition,
  publishAiEdition,
  restoreEditionRevision,
  setEditionHomeActive,
  setEditionSectionActive,
  setEditionVisibility,
} from "./lib/weeklyEditionPublication";
import { newsroomModel, writeNewsroomEdition } from "./lib/weeklyEditionWriter";
import {
  editionWeekLabel,
  publicReaderRow,
  publicRow,
  requiredPublicTimestamp,
} from "./lib/weeklyEditionRows";
import { buildSource, generateForWeek } from "./lib/weeklyEditionSource";
import {
  buildMilestoneSource,
  generateMilestoneForSeason,
  manualEditionAnchor,
  milestoneSchedule,
  nextChronologicalSeason,
} from "./lib/weeklyEditionMilestones";
import { enrichNewsroomResearch } from "./lib/weeklyEditionResearch";
import { queueAutomaticEdition } from "./lib/weeklyEditionQueue";
import { finiteNumber } from "../src/lib/utils/core/data";
import { dateKey } from "./lib/timestamps";
const weeklyEditionIssueTypeValidator = v.union(
  v.literal("weekly"),
  v.literal("final_recap"),
  v.literal("resigning_outlook"),
  v.literal("offseason_market"),
  v.literal("pre_draft"),
  v.literal("preseason"),
);
const weeklyEditionArticleCountValidator = v.union(
  v.literal(6),
  v.literal(7),
  v.literal(8),
  v.literal(9),
  v.literal(10),
);

export const latestPublished = query({
  args: {},
  handler: async (ctx) => {
    const latest = await ctx.db
      .query("weeklyEditions")
      .withIndex("by_status", (q) => q.eq("status", "published"))
      .order("desc")
      .first();
    return latest
      ? buildWeeklyEditionHomeSummary({
          id: String(latest._id),
          issueLabel: editionWeekLabel(latest),
          content: latest.content as WeeklyEditionContent,
          facts: latest.facts as WeeklyEditionFactPacket,
        })
      : null;
  },
});

export const publishedArchive = query({
  args: {
    seasonId: v.optional(v.id("seasons")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(Math.trunc(args.limit ?? 40), 1), 100);
    const seasonId = args.seasonId;
    const rows = seasonId
      ? await ctx.db
          .query("weeklyEditions")
          .withIndex("by_seasonId_status_publishedAt", (q) =>
            q.eq("seasonId", seasonId).eq("status", "published"),
          )
          .order("desc")
          .take(limit)
      : await ctx.db
          .query("weeklyEditions")
          .withIndex("by_status_publishedAt", (q) =>
            q.eq("status", "published"),
          )
          .order("desc")
          .take(limit);
    return rows.map((row) =>
      buildWeeklyEditionArchiveSummary({
        id: String(row._id),
        seasonName: row.seasonName,
        issueLabel: editionWeekLabel(row),
        content: row.content as WeeklyEditionContent,
      }),
    );
  },
});

export const publishedById = query({
  args: { editionId: v.id("weeklyEditions") },
  handler: async (ctx, args) => {
    const edition = await ctx.db.get(args.editionId);
    return edition?.status === "published" ? publicReaderRow(edition) : null;
  },
});

export const newsroom = query({
  args: {},
  handler: async (ctx) => {
    await requireCommissioner(ctx);
    return (await ctx.db.query("weeklyEditions").order("desc").take(100)).map(
      (row) =>
        buildWeeklyEditionNewsroomSummary({
          id: String(row._id),
          seasonName: row.seasonName,
          issueLabel: editionWeekLabel(row),
          generationMode: row.generationMode,
          status: row.status,
          isHomeActive: row.isHomeActive,
        }),
    );
  },
});

export const newsroomById = query({
  args: { editionId: v.id("weeklyEditions") },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    return publicRow(await ctx.db.get(args.editionId));
  },
});

export const revisions = query({
  args: { editionId: v.id("weeklyEditions") },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    const rows = await ctx.db
      .query("weeklyEditionRevisions")
      .withIndex("by_editionId_createdAt", (q) =>
        q.eq("editionId", args.editionId),
      )
      .order("desc")
      .take(100);
    return rows.map((row) =>
      buildWeeklyEditionRevisionSummary({
        id: String(row._id),
        generationMode: row.generationMode,
        createdAt: requiredPublicTimestamp("createdAt", row.createdAt),
      }),
    );
  },
});

export const aiStatus = query({
  args: {},
  handler: async (ctx) => {
    await requireCommissioner(ctx);
    return {
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      model: newsroomModel(),
      modelOptions: NEWSROOM_MODEL_OPTIONS,
      automaticPublication: Boolean(process.env.OPENAI_API_KEY?.trim()),
      recentRuns: (
        await ctx.db.query("weeklyEditionGenerationJobs").order("desc").take(12)
      ).map((job) => ({
        id: String(job._id),
        issueType: job.issueType,
        status: job.status,
        attempts: job.attempts,
        updatedAt: job.updatedAt,
        error: job.error,
      })),
    };
  },
});

export const currentAiCommissioner = internalQuery({
  args: {},
  handler: async (ctx) => {
    const user = await requireCommissioner(ctx);
    return { userId: user._id };
  },
});

export const prepareAiGeneration = internalMutation({
  args: {
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    issueType: weeklyEditionIssueTypeValidator,
    seasonSelection: v.optional(v.literal("edition")),
  },
  handler: async (ctx, args) => {
    const [selectedSeason, selectedWeek, allSeasons] = await Promise.all([
      ctx.db.get(args.seasonId),
      ctx.db.get(args.weekId),
      ctx.db.query("seasons").collect(),
    ]);
    if (
      !selectedSeason ||
      !selectedWeek ||
      selectedWeek.seasonId !== selectedSeason._id
    ) {
      throw new ConvexError("Season or week not found");
    }
    const { season, week } =
      args.seasonSelection === "edition"
        ? await manualEditionAnchor(
            ctx,
            allSeasons,
            selectedSeason,
            selectedWeek,
            args.issueType,
          )
        : { season: selectedSeason, week: selectedWeek };

    const analysisSeason = nextChronologicalSeason(allSeasons, season);
    const scheduledFor =
      milestoneSchedule(analysisSeason, week).find(
        (item) => item.issueType === args.issueType,
      )?.scheduledFor ?? dateKey(week.endDate);
    const weekStart = toUtcTimestamp(week.startDate);
    const weekEnd = toUtcTimestamp(week.endDate);
    if (weekStart === null || weekEnd === null) {
      throw new Error("The selected week contains an invalid date");
    }

    let facts: WeeklyEditionFactPacket;
    let editionKey: string;
    let issueLabel: string;
    let scheduledForTimestamp: number;
    if (args.issueType === "weekly") {
      const weekEndDate = dateKey(week.endDate);
      if (!weekEndDate || weekEndDate >= leagueDay()) {
        throw new Error("The selected week has not ended");
      }
      facts = await buildSource(ctx, season, week);
      editionKey = `week:${String(week._id)}`;
      issueLabel = facts.issueLabel;
      scheduledForTimestamp = weekEnd;
    } else {
      facts = await buildMilestoneSource(
        ctx,
        season,
        week,
        args.issueType,
        scheduledFor,
      );
      editionKey = `milestone:${args.issueType}`;
      issueLabel = facts.issueLabel;
      const timestamp = toUtcTimestamp(scheduledFor);
      if (timestamp === null) {
        throw new Error("The weekly edition schedule contains an invalid date");
      }
      scheduledForTimestamp = timestamp;
    }

    facts = await enrichNewsroomResearch(ctx, facts, allSeasons);
    const existing = await ctx.db
      .query("weeklyEditions")
      .withIndex("by_seasonId_editionKey", (q) =>
        q.eq("seasonId", season._id).eq("editionKey", editionKey),
      )
      .unique();
    return {
      existingEditionId: existing?._id,
      expectedUpdatedAt: existing
        ? requiredPublicTimestamp("updatedAt", existing.updatedAt)
        : undefined,
      seasonId: season._id,
      weekId: week._id,
      editionKey,
      issueType: args.issueType,
      issueLabel,
      seasonName: season.name,
      weekNum: finiteNumber(week.weekNum),
      startDate: weekStart,
      endDate: weekEnd,
      scheduledFor: scheduledForTimestamp,
      facts,
      sourceHash: hashWeeklyEditionSource(facts),
    };
  },
});

// Roster and recent player-day reads need a separate budget from the season report.
export const readEditionInjuries = internalQuery({
  args: {
    seasonId: v.id("seasons"),
    owners: v.array(
      v.object({
        ownerId: v.string(),
        teamId: v.string(),
        teamName: v.string(),
      }),
    ),
    excludedEditionId: v.optional(v.id("weeklyEditions")),
  },
  handler: (ctx, args) =>
    prepareEditionInjuryContext(
      ctx,
      args.seasonId,
      args.owners,
      args.excludedEditionId,
    ),
});

export const finalizeAiGeneration = internalMutation({
  args: {
    existingEditionId: v.optional(v.id("weeklyEditions")),
    expectedUpdatedAt: v.optional(v.number()),
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    editionKey: v.string(),
    issueType: weeklyEditionIssueTypeValidator,
    issueLabel: v.string(),
    seasonName: v.string(),
    weekNum: v.number(),
    startDate: v.number(),
    endDate: v.number(),
    scheduledFor: v.number(),
    facts: v.any(),
    sourceHash: v.string(),
    raw: v.string(),
    editedBy: v.optional(v.id("authUsers")),
    automatic: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return publicRow(
      await publishAiEdition(ctx, {
        ...args,
        facts: args.facts as WeeklyEditionFactPacket,
      }),
    );
  },
});

export const generateWithAi = action({
  args: {
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    issueType: weeklyEditionIssueTypeValidator,
    articleCount: v.optional(weeklyEditionArticleCountValidator),
    model: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    state: "inserted" | "updated";
    model: string;
    articleCount: WeeklyEditionArticleCount;
    edition: WeeklyEdition;
  }> => {
    const commissioner = await ctx.runQuery(
      internal.weeklyEditions.currentAiCommissioner,
      {},
    );
    return writeNewsroomEdition(ctx, args, commissioner.userId);
  },
});

export const generateHistorical = mutation({
  args: {
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    issueType: v.optional(weeklyEditionIssueTypeValidator),
    replaceEditorial: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    const [selectedSeason, selectedWeek, allSeasons] = await Promise.all([
      ctx.db.get(args.seasonId),
      ctx.db.get(args.weekId),
      ctx.db.query("seasons").collect(),
    ]);
    if (
      !selectedSeason ||
      !selectedWeek ||
      selectedWeek.seasonId !== selectedSeason._id
    )
      throw new ConvexError("Season or week not found");
    const issueType = args.issueType ?? "weekly";
    const { season, week } = await manualEditionAnchor(
      ctx,
      allSeasons,
      selectedSeason,
      selectedWeek,
      issueType,
    );
    const analysisSeason = nextChronologicalSeason(allSeasons, season);
    const scheduledFor =
      milestoneSchedule(analysisSeason, week).find(
        (item) => item.issueType === issueType,
      )?.scheduledFor ?? dateKey(week.endDate);
    const result =
      issueType === "weekly"
        ? await generateForWeek(ctx, season, week, {
            replaceEditorial: args.replaceEditorial,
            editedBy: user._id,
          })
        : await generateMilestoneForSeason(
            ctx,
            season,
            week,
            issueType,
            scheduledFor,
            {
              replaceEditorial: args.replaceEditorial,
              editedBy: user._id,
              refreshSource: true,
            },
          );
    return { state: result.state, edition: publicRow(result.existing) };
  },
});

export const publishImport = mutation({
  args: { editionId: v.id("weeklyEditions"), raw: v.string() },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(
      await editEdition(
        ctx,
        args.editionId,
        { mode: "chatgpt_import", raw: args.raw },
        user._id,
      ),
    );
  },
});

export const updateManual = mutation({
  args: { editionId: v.id("weeklyEditions"), content: v.any() },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(
      await editEdition(
        ctx,
        args.editionId,
        { mode: "manual", content: args.content as unknown },
        user._id,
      ),
    );
  },
});

export const setVisibility = mutation({
  args: {
    editionId: v.id("weeklyEditions"),
    status: v.union(v.literal("published"), v.literal("hidden")),
  },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(
      await setEditionVisibility(ctx, args.editionId, args.status, user._id),
    );
  },
});

export const setHomeActive = mutation({
  args: { editionId: v.optional(v.id("weeklyEditions")) },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return setEditionHomeActive(ctx, args.editionId, user._id);
  },
});

export const setSectionActive = mutation({
  args: {
    editionId: v.id("weeklyEditions"),
    sectionId: v.string(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(
      await setEditionSectionActive(
        ctx,
        args.editionId,
        args.sectionId,
        args.active,
        user._id,
      ),
    );
  },
});

export const restoreRevision = mutation({
  args: { revisionId: v.id("weeklyEditionRevisions") },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(
      await restoreEditionRevision(ctx, args.revisionId, user._id),
    );
  },
});

export const processGenerationJob = internalMutation({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run) throw new Error("Run not found");
    if (run.status === "cancelling") return { cancelled: true };
    if (!run.apply)
      return {
        cancelled: false,
        apply: false,
        counts: {
          processed: 0,
          inserted: 0,
          updated: 0,
          unchanged: 0,
          skipped: 0,
        },
      };
    const requestedSeasonId =
      typeof run.args?.seasonId === "string" ? run.args.seasonId : undefined;
    const allSeasons = await ctx.db.query("seasons").collect();
    const seasons = requestedSeasonId
      ? allSeasons.filter(
          (season) =>
            String(season._id) === requestedSeasonId ||
            String(season.legacyId ?? "") === requestedSeasonId,
        )
      : allSeasons.filter((season) => season.isActive);
    const counts = {
      processed: 0,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
    };
    const today = leagueDay();
    const weeksBySeasonId = new Map<Id<"seasons">, Doc<"weeks">[]>();
    const loadSeasonWeeks = async (seasonId: Id<"seasons">) => {
      const cached = weeksBySeasonId.get(seasonId);
      if (cached) return cached;
      const fetched = await ctx.db
        .query("weeks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
        .collect();
      weeksBySeasonId.set(seasonId, fetched);
      return fetched;
    };
    for (const season of seasons) {
      const weeks = await loadSeasonWeeks(season._id);
      for (const week of weeks.filter(
        (item) => dateKey(item.endDate) < today,
      )) {
        counts.processed += 1;
        try {
          const result = await generateForWeek(ctx, season, week);
          if (result.state === "inserted") counts.inserted += 1;
          else if (result.state === "updated") counts.updated += 1;
          else if (result.state === "unchanged") counts.unchanged += 1;
          else counts.skipped += 1;
        } catch {
          counts.skipped += 1;
        }
      }
    }
    for (const season of allSeasons) {
      const weeks = await loadSeasonWeeks(season._id);
      const finalWeek = [...weeks].sort(
        (left, right) =>
          finiteNumber(right.weekNum) - finiteNumber(left.weekNum),
      )[0];
      if (!finalWeek) continue;
      const analysisSeason = nextChronologicalSeason(allSeasons, season);
      for (const milestone of milestoneSchedule(
        analysisSeason,
        finalWeek,
      ).filter((item) => item.scheduledFor <= today)) {
        counts.processed += 1;
        try {
          const result = await generateMilestoneForSeason(
            ctx,
            season,
            finalWeek,
            milestone.issueType,
            milestone.scheduledFor,
          );
          if (result.state === "inserted") counts.inserted += 1;
          else if (result.state === "updated") counts.updated += 1;
          else if (result.state === "unchanged") counts.unchanged += 1;
          else counts.skipped += 1;
        } catch {
          counts.skipped += 1;
        }
      }
    }
    await ctx.db.patch(args.runId, {
      progress: counts,
      heartbeatAt: Date.now(),
    });
    return { cancelled: false, apply: true, counts };
  },
});

/** Operator handoff: called only after final-stat, power and standings writes. */
export const completeWeeklyRefresh = mutation({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    apply: v.optional(v.boolean()),
    preflight: v.optional(v.boolean()),
    provisional: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const [season, week] = await Promise.all([
      ctx.db.get(args.seasonId),
      ctx.db.get(args.weekId),
    ]);
    if (!season || !week || week.seasonId !== season._id)
      throw new Error("Season or week not found");
    const today = leagueDay();
    if (!dateKey(week.endDate) || dateKey(week.endDate) >= today)
      throw new Error("The selected week has not ended");
    const localHour = Number(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Toronto",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(Date.now()),
    );
    if (!args.provisional && localHour < 12)
      throw new Error(
        "Weekly stats cannot be finalized before noon Toronto time",
      );
    if (args.preflight) {
      if (args.apply) throw new Error("Preflight cannot apply changes");
      return { ready: false, applied: false };
    }
    const [matchups, teams, weeks, standings] = await Promise.all([
      ctx.db
        .query("matchups")
        .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
        .collect(),
      ctx.db
        .query("teams")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
        .collect(),
      ctx.db
        .query("weeks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
        .collect(),
      ctx.db
        .query("teamSeasonStatLines")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
        .collect(),
    ]);
    if (!matchups.length || matchups.some((row) => !row.isComplete))
      throw new Error("The week still has incomplete matchups");
    const nextWeek = [...weeks]
      .sort((a, b) => finiteNumber(a.weekNum) - finiteNumber(b.weekNum))
      .find((row) => finiteNumber(row.weekNum) > finiteNumber(week.weekNum));
    const power = await ctx.db
      .query("teamWeekStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", nextWeek?._id ?? week._id))
      .collect();
    if (
      !teams.length ||
      teams.some(
        (team) =>
          power.filter(
            (row) =>
              row.gshlTeamId === team._id && finiteNumber(row.powerRk) > 0,
          ).length !== 1 ||
          power.filter((row) => row.gshlTeamId === team._id).length !== 1 ||
          standings.filter(
            (row) =>
              row.gshlTeamId === team._id &&
              finiteNumber(row.overallRk) > 0 &&
              finiteNumber(row.overallRk) <= teams.length,
          ).length !== 1,
      )
    )
      throw new Error("Power rankings and standings are not ready");
    if (!args.apply) return { ready: true, applied: false };
    if (args.provisional) {
      await ctx.db.patch(week._id, {
        weeklyProvisionalCompletedAt: Date.now(),
      });
      return { ready: true, applied: true };
    }
    if (!week.weeklyRefreshCompletedAt) {
      await ctx.db.patch(week._id, { weeklyRefreshCompletedAt: Date.now() });
      await scheduleAfter(ctx, 0, internal.frontend.publishOwnerRankings, {
        weeklySeasonId: season._id,
      });
      await scheduleAfter(ctx, 0, internal.frontend.publishLineup, {
        seasonId: season._id,
        preview: false,
      });
      await scheduleAfter(ctx, 0, internal.playerHistory.publishTransactions, {
        seasonId: season._id,
        preview: false,
      });
    }
    const completedWeek = (await ctx.db.get(week._id))!;
    if (process.env.OPENAI_API_KEY?.trim()) {
      await queueAutomaticEdition(
        ctx,
        season,
        completedWeek,
        nextWeek ? "weekly" : "final_recap",
      );
    } else if (nextWeek) {
      await generateForWeek(ctx, season, completedWeek);
    } else {
      await generateMilestoneForSeason(
        ctx,
        season,
        completedWeek,
        "final_recap",
        dateKey(week.endDate),
      );
    }
    return { ready: true, applied: true };
  },
});

export const scanDueMilestones = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = leagueDay();
    const seasons = await ctx.db.query("seasons").collect();
    const currentSeason = (season: Doc<"seasons">) =>
      season.isActive ||
      (dateKey(season.startDate) <= today && dateKey(season.endDate) >= today);
    if (process.env.OPENAI_API_KEY?.trim()) {
      let queued = 0;
      for (const season of seasons.filter(
        (row) =>
          currentSeason(row) ||
          currentSeason(nextChronologicalSeason(seasons, row)),
      )) {
        const weeks = await ctx.db
          .query("weeks")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
          .collect();
        const completed = [...weeks]
          .filter((week) => dateKey(week.endDate) < today)
          .sort((a, b) => finiteNumber(b.weekNum) - finiteNumber(a.weekNum));
        const finalWeek = [...weeks].sort(
          (a, b) => finiteNumber(b.weekNum) - finiteNumber(a.weekNum),
        )[0];
        // A delayed refresh or failed writing attempt must remain eligible
        // after the next week ends. Edition keys and leases prevent duplicates.
        if (currentSeason(season))
          for (const week of completed.filter(
            (row) => row._id !== finalWeek?._id,
          ))
            queued += Number(
              await queueAutomaticEdition(ctx, season, week, "weekly"),
            );
        if (!finalWeek || dateKey(finalWeek.endDate) >= today) continue;
        const milestone = milestoneSchedule(
          nextChronologicalSeason(seasons, season),
          finalWeek,
        )
          .filter(
            (entry) =>
              entry.scheduledFor <= today &&
              (toUtcTimestamp(entry.scheduledFor) ?? 0) >=
                Date.now() - 21 * 86_400_000,
          )
          .sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0];
        if (milestone)
          queued += Number(
            await queueAutomaticEdition(
              ctx,
              season,
              finalWeek,
              milestone.issueType,
            ),
          );
      }
      return { queued };
    }
    const result = {
      processed: 0,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
    };
    for (const season of seasons) {
      const weeks = await ctx.db
        .query("weeks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
        .collect();
      const finalWeek = [...weeks].sort(
        (left, right) =>
          finiteNumber(right.weekNum) - finiteNumber(left.weekNum),
      )[0];
      if (!finalWeek) continue;
      const analysisSeason = nextChronologicalSeason(seasons, season);
      for (const milestone of milestoneSchedule(
        analysisSeason,
        finalWeek,
      ).filter((item) => item.scheduledFor <= today)) {
        result.processed += 1;
        // Automatic publication is once per milestone. Manual regeneration
        // remains available when source data or editorial content changes.
        const existing = await ctx.db
          .query("weeklyEditions")
          .withIndex("by_seasonId_editionKey", (q) =>
            q
              .eq("seasonId", season._id)
              .eq("editionKey", `milestone:${milestone.issueType}`),
          )
          .unique();
        if (existing) {
          result.unchanged += 1;
          continue;
        }
        try {
          const generated = await generateMilestoneForSeason(
            ctx,
            season,
            finalWeek,
            milestone.issueType,
            milestone.scheduledFor,
          );
          if (generated.state === "inserted") result.inserted += 1;
          else if (generated.state === "updated") result.updated += 1;
          else if (generated.state === "unchanged") result.unchanged += 1;
          else result.skipped += 1;
        } catch {
          result.skipped += 1;
        }
      }
    }
    return result;
  },
});

export const transitionAutomaticEdition = internalMutation({
  args: {
    jobId: v.id("weeklyEditionGenerationJobs"),
    attempt: v.number(),
    status: v.union(
      v.literal("running"),
      v.literal("succeeded"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (
      !job ||
      job.attempts !== args.attempt ||
      (args.status === "running"
        ? job.status !== "queued" || job.leaseUntil < Date.now()
        : job.status !== "running")
    )
      return null;
    await ctx.db.patch(job._id, {
      status: args.status,
      error: args.error,
      updatedAt: Date.now(),
      leaseUntil: args.status === "running" ? Date.now() + 30 * 60_000 : 0,
    });
    return job;
  },
});

export const generateAutomaticEdition = internalAction({
  args: { jobId: v.id("weeklyEditionGenerationJobs"), attempt: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const job = await ctx.runMutation(
      internal.weeklyEditions.transitionAutomaticEdition,
      { ...args, status: "running" },
    );
    if (!job) return;
    try {
      await writeNewsroomEdition(ctx, {
        seasonId: job.seasonId,
        weekId: job.weekId,
        issueType: job.issueType,
      });
      await ctx.runMutation(
        internal.weeklyEditions.transitionAutomaticEdition,
        { ...args, status: "succeeded" },
      );
    } catch {
      // Do not persist provider payloads, drafts, or credentials in the run log.
      await ctx.runMutation(
        internal.weeklyEditions.transitionAutomaticEdition,
        {
          ...args,
          status: "failed",
          error:
            "Automatic reporting failed. Generate this edition in the Newsroom to inspect validation or source availability. Retries stop after three attempts.",
        },
      );
    }
  },
});


import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { WeeklyEditionIssueType } from "../../src/lib/types";
import { scheduleAfter } from "./scheduling";
import { internal } from "../_generated/api";

export async function queueAutomaticEdition(
  ctx: MutationCtx,
  season: Doc<"seasons">,
  week: Doc<"weeks">,
  issueType: WeeklyEditionIssueType,
) {
  const editionKey =
    issueType === "weekly"
      ? `week:${String(week._id)}`
      : `milestone:${issueType}`;
  const job = await ctx.db
    .query("weeklyEditionGenerationJobs")
    .withIndex("by_seasonId_editionKey", (q) =>
      q.eq("seasonId", season._id).eq("editionKey", editionKey),
    )
    .unique();
  const now = Date.now();
  if (
    job &&
    (job.status === "succeeded" ||
      (job.attempts >= 3 && job.updatedAt > now - 60 * 60_000) ||
      job.leaseUntil > now)
  )
    return false;
  const existing = await ctx.db
    .query("weeklyEditions")
    .withIndex("by_seasonId_editionKey", (q) =>
      q.eq("seasonId", season._id).eq("editionKey", editionKey),
    )
    .unique();
  if (
    existing &&
    (existing.generationMode !== "template" ||
      existing.status !== "published" ||
      existing.editedBy ||
      existing.inactiveSectionIds?.length)
  )
    return false;
  if (issueType === "weekly" || issueType === "final_recap") {
    // The operator writes this only after final stats, power and standings.
    // Waiting for data must not consume any of the three writing attempts.
    if (!week.weeklyRefreshCompletedAt) return false;
    const matchups = await ctx.db
      .query("matchups")
      .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
      .collect();
    if (!matchups.length || matchups.some((row) => !row.isComplete))
      return false;
  }
  const values = {
    seasonId: season._id,
    weekId: week._id,
    editionKey,
    issueType,
    status: "queued" as const,
    attempts: (job?.attempts ?? 0) + 1,
    leaseUntil: now + 30 * 60_000,
    updatedAt: now,
    error: undefined,
  };
  const jobId = job
    ? job._id
    : await ctx.db.insert("weeklyEditionGenerationJobs", values);
  if (job) await ctx.db.patch(jobId, values);
  await scheduleAfter(
    ctx,
    0,
    internal.weeklyEditions.generateAutomaticEdition,
    { jobId, attempt: values.attempts },
  );
  return true;
}

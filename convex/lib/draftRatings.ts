import { projectGshlPerformanceRating } from "../../src/lib/utils/domain/gshl-performance-rating";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import type { DraftRatingReview } from "../../src/lib/types/draft-history";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  disputedDraftTeams,
  draftCohortReady,
  draftPublication,
  draftProgress,
  DRAFT_MIN_PROGRESS,
  draftChanges,
  publicationScores,
  assertDraftMembership,
  isDraftSigning,
} from "../../src/lib/utils/domain/draft-merit";
import { buildDraftHistoryPicks } from "../../src/lib/utils/features/draft-history";
import { teamRosterDays } from "./rosterTenures";
import { withFrozenDraft } from "./draftForecast";
import { toUtcTimestamp, utcTimestampToDateKey } from "./timestamps";
import { invalidatePerformanceSnapshot } from "./performanceSnapshots";

// Only disputed slots require opening rosters. Use archived tenures when available.
export async function draftOpening(
  db: DatabaseReader,
  seasonId: Id<"seasons">,
  picks: Doc<"draftPicks">[],
  weeks: Doc<"weeks">[],
) {
  const ids = [...disputedDraftTeams(picks)] as Id<"teams">[];
  const opening = new Map<string, Set<string>>();
  const first = weeks
    .filter((w) => w.weekType === "RS")
    .sort((a, b) => Number(a.weekNum) - Number(b.weekNum))[0];
  const end = utcTimestampToDateKey(first?.endDate);
  if (!ids.length || !first || !end) return opening;
  const start = utcTimestampToDateKey(first.startDate);
  const days = (await teamRosterDays(db, seasonId, ids, [first], end)).filter(
    (d) => d.date <= end && (!start || d.date >= start),
  );
  const date = days.map((d) => d.date).sort()[0];
  for (const day of days)
    if (day.date === date) {
      if (!opening.has(day.teamId)) opening.set(day.teamId, new Set());
      opening.get(day.teamId)!.add(day.playerId);
    }
  return opening;
}

async function seasonTeams(db: DatabaseReader, seasonId: Id<"seasons">) {
  const teams = await db
    .query("teams")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .collect();
  return teams.map((t) => t._id);
}

function seasonPicks(db: DatabaseReader, seasonId: Id<"seasons">) {
  return db
    .query("draftPicks")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .collect();
}

/** Routine team scoring already has the aggregates. Return only the missing draft inputs. */
export async function teamDraftInputs(
  db: DatabaseReader,
  seasonId: Id<"seasons">,
  cutoff?: number,
) {
  const [teamIds, rows] = await Promise.all([
    seasonTeams(db, seasonId),
    seasonPicks(db, seasonId),
  ]);
  const picks = await withFrozenDraft(db, seasonId, cutoff ?? null, rows);
  return {
    teamIds,
    picks: picks.map(
      ({ _id, playerId, gshlTeamId, pick, isSigning, frozenDraft }) => ({
        id: _id,
        playerId,
        gshlTeamId,
        pick,
        isSigning,
        frozenDraft,
      }),
    ),
  };
}

async function seasonPlan(
  db: DatabaseReader,
  season: Doc<"seasons">,
  picks: Doc<"draftPicks">[],
) {
  const seasonId = season._id;
  const rows = await db
    .query("teamSeasonStatLines")
    .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
      q.eq("seasonId", seasonId).eq("seasonType", "RS"),
    )
    .collect();
  if (!draftCohortReady(rows)) {
    if (
      rows.some(
        (r) =>
          r.calderRating != null ||
          r.calderRk != null ||
          r.GMOYRating != null ||
          r.GMOYRk != null ||
          r.draftMeritSnapshot != null,
      )
    )
      throw Error("Incomplete published draft race");
    return null;
  }
  const teamIds = await seasonTeams(db, seasonId);
  assertDraftMembership(rows, teamIds);
  const today = leagueDay();
  const end = utcTimestampToDateKey(season.endDate);
  const finished = end != null && end < today;
  const [totals, splits, weeks, frozen] = await Promise.all([
    db
      .query("playerTotalStatLines")
      .withIndex("by_seasonId_seasonType_playerId", (q) =>
        q.eq("seasonId", seasonId).eq("seasonType", "RS"),
      )
      .collect(),
    db
      .query("playerSplitStatLines")
      .withIndex("by_seasonId_seasonType_gshlTeamId_playerId", (q) =>
        q.eq("seasonId", seasonId).eq("seasonType", "RS"),
      )
      .collect(),
    !finished || disputedDraftTeams(picks).size
      ? db
          .query("weeks")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
          .collect()
      : [],
    withFrozenDraft(db, seasonId, toUtcTimestamp(season.draftStartAt), picks),
  ]);
  const opening = await draftOpening(db, seasonId, picks, weeks);
  const scores = publicationScores(
    frozen,
    totals,
    splits,
    opening,
    teamIds,
    Number(season.year),
    draftProgress(weeks, rows, today, season.endDate),
  );
  const publication = draftPublication(rows, scores);
  const patches = draftChanges(rows, publication).map(
    ({ row, before, data }) => ({
      id: row._id,
      seasonId,
      teamId: row.gshlTeamId,
      before,
      data,
    }),
  );
  return {
    season,
    patches,
    scores,
    rows,
    totals,
    splits,
    frozen,
    teamIds,
    publication,
  };
}

type Plan = NonNullable<Awaited<ReturnType<typeof seasonPlan>>>;
async function commit(db: DatabaseWriter, plan: Plan) {
  for (const { id, data } of plan.patches) await db.patch(id, data);
  if (plan.patches.length)
    await invalidatePerformanceSnapshot(
      db,
      "teamSeasonStatLines",
      plan.patches[0]!.seasonId,
    );
  return plan.patches.length;
}

export async function refreshCorrectedDraft(
  db: DatabaseWriter,
  season: Doc<"seasons">,
  picks: Doc<"draftPicks">[],
) {
  const plan = await seasonPlan(db, season, picks);
  if (plan) await commit(db, plan);
}

async function loadBackfill(db: DatabaseReader, seasonId: Id<"seasons">) {
  const season = await db.get(seasonId);
  if (!season || (toUtcTimestamp(season.startDate) ?? Infinity) > Date.now())
    throw Error("Expected a started draft season");
  const picks = await seasonPicks(db, seasonId);
  if (!picks.length) return null;
  const plan = await seasonPlan(db, season, picks);
  if (!plan) return { skipped: "Incomplete regular-season grades" } as const;
  // Bind the review to the source and computed outputs, including the resolved opening roster.
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      season.year,
      season.draftStartAt,
      plan.rows.map((r) => [r._id, r.gshlTeamId, r.performanceRating]),
      plan.frozen,
      plan.totals,
      plan.splits,
      plan.scores,
      plan.publication,
    ]),
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = (hash: ArrayBuffer) =>
    Array.from(new Uint8Array(hash), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const prior = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      JSON.stringify(plan.patches.map((p) => [p.id, p.before])),
    ),
  );
  const revision = hex(digest) + "." + hex(prior);
  return { plan, revision };
}

export async function previewDraftSeason(
  db: DatabaseReader,
  seasonId: Id<"seasons">,
): Promise<DraftRatingReview> {
  const result = await loadBackfill(db, seasonId);
  if (!result) return null;
  if (!result.plan) return { skipped: result.skipped };
  const {
    plan: { season, scores, patches, frozen, teamIds, totals, splits },
    revision,
  } = result;
  const performance = (
    r: Doc<"playerTotalStatLines"> | Doc<"playerSplitStatLines">,
  ) => ({
    playerId: String(r.playerId),
    teamId: "gshlTeamId" in r ? String(r.gshlTeamId) : undefined,
    rating: r.Rating,
    ratingVersion: r.ratingVersion ?? undefined,
    days: "days" in r ? r.days : undefined,
    position: String(r.posGroup),
  });
  const progress = scores[0]?.grade?.progress ?? 1;
  const pending = progress < DRAFT_MIN_PROGRESS;
  const picks = buildDraftHistoryPicks({
    pickRatings: pending
      ? undefined
      : new Map(scores.map((p) => [p.pickId, p.merit])),
    individual: new Map(
      scores.flatMap((p) =>
        p.grade
          ? [[p.pickId, pending ? { day: p.grade.day } : p.grade] as const]
          : [],
      ),
    ),
    picks: frozen.map((p) => ({
      id: p._id,
      teamId: p.gshlTeamId,
      playerId: p.playerId,
      pick: p.pick,
      round: p.round,
      isSigning: isDraftSigning(p.isSigning),
    })),
    teamIds,
    totals: totals.map((row) =>
      performance(
        projectGshlPerformanceRating(row, "playerTotalStatLines", season),
      ),
    ),
    splits: splits.map((row) =>
      performance(
        projectGshlPerformanceRating(row, "playerSplitStatLines", season),
      ),
    ),
    players: [],
  }).map(
    ({
      id,
      playerId,
      pick,
      signing,
      pickRating,
      individualRating,
      draftDayRating,
      performanceRating,
      ratingVersion,
      expectedRating,
      surplusValue,
    }) => ({
      id,
      playerId,
      pick,
      signing,
      pickRating,
      individualRating,
      draftDayRating,
      performanceRating,
      ratingVersion,
      expectedRating,
      surplusValue,
    }),
  );
  return { revision, patches, picks, progress };
}

export async function applyDraftSeason(
  db: DatabaseWriter,
  seasonId: Id<"seasons">,
  expected: string,
) {
  const result = await loadBackfill(db, seasonId);
  if (!result || "skipped" in result)
    throw Error("Draft season no longer eligible");
  // A retry may have a new preimage only when the exact reviewed result is already stored.
  if (
    !result.plan.patches.length &&
    result.revision.split(".")[0] === expected.split(".")[0]
  )
    return 0;
  if (result.revision !== expected)
    throw Error("Draft source changed since review");
  return commit(db, result.plan);
}

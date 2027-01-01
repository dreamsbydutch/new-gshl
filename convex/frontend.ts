import { buildSigningValues } from "../src/lib/utils/features/signing-value";
import {
  playerCandidates,
  playerRaces,
  finalistCount,
} from "../src/lib/utils/domain/award-rankings";
import type { AwardTotal, AwardPlayer } from "../src/lib/types/awards-ui";
import {
  hasFinalScores,
} from "../src/lib/utils/domain/matchup-rating";
import { nextProjectedDraft } from "../src/lib/utils/domain/trade-draft-window";
import {
  contractCoversDraft,
  getDraftClassCutoff,
  hasDraftRights,
} from "../src/lib/utils/domain/contracts";
import { leagueDay } from "../src/lib/utils/core/league-day";
import {
  indexPeerFields,
  type PeerField,
} from "../src/lib/utils/features/nhl-peer-index";
import { activityDay, activityInput, activityRoster } from "./lib/activityDays";
import { addDays } from "../src/lib/utils/features/roster-tenure";
import { lastNightDate } from "../src/lib/utils/features/lineup-shame";
import { finiteStatNumber } from "../src/lib/utils/core/data";
import { sourceRevision } from "./lib/performanceSnapshots";
import { ratingSeason } from "./lib/ratingSeasonYear";
import { formatWeekLabel } from "../src/lib/utils/domain/week-label";
import {
  paginationOptsValidator,
  type GenericDatabaseReader,
  type GenericDataModel,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import {
  isGshlRatingPeriod,
  hasPeriodGrade,
  gshlPerformanceRating,
  projectGshlPerformanceRating,
} from "../src/lib/utils/domain/gshl-performance-rating";
import { internal } from "./_generated/api";
import {
  rosterGrades,
  type RosterGrade,
} from "../src/lib/utils/features/roster-grades";
import {
  internalQuery,
  internalAction,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import type {
  Contract,
  DraftBoardPlayer,
  DraftPick,
  Franchise,
  GSHLTeam,
  Matchup,
  Owner,
  Player,
  PlayerDayStatLine,
  PlayerWeekStatLine,
  PlayerTotalStatLine,
  PlayerSplitStatLine,
  PlayerCareerSplitStatLine,
  PlayerNHLStatLine,
  PowerRankingWeek,
  PowerRankingWeeklyStat,
  Season,
  Team,
  TeamAward,
  TeamSeasonStatLine,
  Week,
} from "../src/lib/types";
import {
  hasValidServerSecret,
  requireCommissioner,
  requireOwnerOrCommissioner,
} from "./lib/auth";
import { listQueryArgs, ownerCheckpointValidator } from "./lib/validators";
import { validateAuthUserOwnerLink } from "./lib/authUserOwnerLink";
import {
  deriveContractCreationTerms,
  getEffectiveSigningStatus,
  tradeSigningDay,
} from "../src/lib/utils/domain/contracts";
import { signContract } from "./lib/contractSigningTransaction";
import {
  startJob as startManagedJob,
  cancelJob as cancelManagedJob,
  retryJob as retryManagedJob,
} from "./lib/jobLifecycle";
import {
  activityPlayerIds,
  buildLeagueActivity,
  limitLeagueActivity,
} from "../src/lib/utils/features/league-activity";
import { scheduleAfter } from "./lib/scheduling";
import { extendTenure, teamRosterDays } from "./lib/rosterTenures";
import {
  publishSeasonRatings,
  readSeasonRatings,
} from "./lib/nhlSeasonRatings";
import {
  readDraftSnapshot,
  publishedPickRatings,
  scoreDraftPicks,
} from "../src/lib/utils/domain/draft-merit";
import { loadLineupShame, publishLineupTotals } from "./lib/lineupShame";
import { projectTrade } from "./lib/tradeProjection";
import { countGshlPlayersByNhlTeam } from "../src/lib/utils/features/nhl";
import { draftOpening } from "./lib/draftRatings";
import { JOB_NAMES, JOB_STATUSES } from "./jobCatalog";
import { ContractStatus } from "../src/lib/utils/domain/constants";
import { draftContractRows } from "./lib/draftContracts";
import { toUtcTimestamp, utcTimestampToDateKey } from "./lib/timestamps";
import { loadLatestNhlStats, loadUfaCatalog } from "./lib/ufaCatalog";
import { resolveUfaSigningSeason } from "../src/lib/utils/features/ufa-deadline";
import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
import {
  compatibilityIndexPlan,
  readCompatibilityRows,
  finishCompatibilityRead,
  type CompatibilityRow,
} from "./lib/compatibilityRead";
import {
  pickDefinedFields,
  PLAYER_NHL_DISPLAY_FIELDS,
} from "./lib/publicProjection";
import {
  buildContractedSeasonRosterPlayers,
  prepareDraftBoardPlayers,
} from "../src/lib/utils/features/draft-board-list";
import {
  buildMockDraftProjection,
  compactMockDraftProjection,
  getMockDraftReferencedNhlAbbreviations,
} from "../src/lib/utils/features/mock-draft";
import {
  buildOwnerRankings,
  compactOwnerRankings,
} from "../src/lib/utils/features/owner-rankings";
import { buildPowerRankings } from "../src/lib/utils/features/power-rankings";
import { readPowerSnapshot, readOwnerPowerRanks } from "./lib/powerSnapshots";
import { projectStandingsPowerHistory } from "./lib/standingsProjection";
import { preseasonPower } from "./lib/preseasonPower";
import {
  buildDraftHistoryPicks,
  draftSeasonWindow,
  draftNumber,
  draftKeepers,
} from "../src/lib/utils/features/draft-history";
import type {
  DraftHistoryData,
  DraftPublishedGrade,
  DraftResultInput,
  DraftSeasonTotal,
} from "../src/lib/types/draft-history";
import { buildDraftRosterOutcomes } from "../src/lib/utils/features/draft-roster-outcomes";
import {
  buildUfaCatalogCandidates,
  resolveUfaViewerContext,
  selectUfaHomeCatalogPlayerIds,
} from "../src/lib/utils/features/ufa";

type Row = object & { _id: string };
/** Public rows in the shapes the shared utilities and browser hooks read. */
interface PublicModels {
  contracts: Contract;
  draftPicks: DraftPick;
  franchises: Franchise;
  matchups: Matchup;
  owners: Owner;
  players: Player;
  seasons: Season;
  teamAwards: TeamAward;
  teamSeasonStatLines: TeamSeasonStatLine;
  teams: Team;
  weeks: Week;
}
// Tables without a shared model keep an open shape at the browser boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OpenRow = Record<string, any>;
type PublicModel<T> = T extends keyof PublicModels ? PublicModels[T] : OpenRow;
type Direction = "asc" | "desc";

const listArgs = {
  ...listQueryArgs,
  take: v.optional(v.number()),
};

function publicRow(row: Row): OpenRow {
  const output: Record<string, unknown> = { ...row, id: row._id };
  delete output._id;
  delete output._creationTime;
  delete output.draftMeritSnapshot;
  delete output.draftWatch;
  for (const [field, value] of Object.entries(output)) {
    if (typeof value !== "number") continue;
    if (field.endsWith("At")) {
      output[field] = new Date(value).toISOString();
      continue;
    }
    if (field === "birthday" || field === "date" || field.endsWith("Date")) {
      output[field] = utcTimestampToDateKey(value);
    }
  }
  return output;
}

/** One stored document as its shared model. */
const publicModel = <T extends keyof PublicModels>(row: Doc<T>) =>
  publicRow(row) as PublicModels[T];

async function rows<T extends TableNames>(
  ctx: QueryCtx,
  table: T,
  args: {
    where?: Record<string, unknown>;
    orderBy?: Record<string, Direction>;
    take?: number;
    maxRows?: number;
  },
): Promise<PublicModel<T>[]> {
  const serialize = (row: CompatibilityRow) => {
    const result = publicRow(row);
    if (table === "contracts") {
      result.tradeSigningDate = tradeSigningDay(
        toUtcTimestamp(row.signingDate ?? row.startDate),
      );
    }
    return result as PublicModel<T>;
  };
  const where = { ...args.where };
  // The generic reader selects tables and indexes by name at run time.
  const reader = {
    db: ctx.db as unknown as GenericDatabaseReader<GenericDataModel>,
  };
  if ("id" in where && typeof where.id === "string") {
    try {
      const normalizedId = ctx.db.normalizeId(table, where.id);
      if (!normalizedId) return [];

      const row = (await ctx.db.get(normalizedId)) as CompatibilityRow | null;
      delete where.id;
      return row
        ? finishCompatibilityRead(
            table,
            table === "seasons" ? selectSeasonScope([row]) : [row],
            { ...args, where },
          ).map(serialize)
        : [];
    } catch {
      return [];
    }
  }

  if (table === "draftPicks" && where.teamId !== undefined) {
    where.gshlTeamId = where.teamId;
    delete where.teamId;
  }

  if (table === "seasons") {
    // Exclude reference years before applying a requested display limit.
    const all = await readCompatibilityRows(reader, table, {
      ...args,
      where,
      take: undefined,
    });
    return finishCompatibilityRead(table, selectSeasonScope(all), {
      ...args,
      where,
    }).map(serialize);
  }
  return (await readCompatibilityRows(reader, table, { ...args, where })).map(
    serialize,
  );
}

/** Index prefixes a browser may read a stat table by, and the most rows one
 * request may examine. Anything broader belongs in a purpose-built query. */
const STAT_SCOPES: Record<string, readonly string[]> = {
  matchups: ["seasonId", "weekId", "homeTeamId", "awayTeamId"],
  playerDayStatLines: ["weekId", "seasonId+playerId", "seasonId+date"],
  playerDayHighlights: ["seasonId"],
  playerWeekStatLines: ["weekId", "playerId"],
  playerSplitStatLines: ["seasonId", "gshlTeamId", "playerId"],
  playerTotalStatLines: ["seasonId", "playerId"],
  playerCareerSplitStatLines: ["gshlTeamId", "playerId"],
  playerCareerTotalStatLines: ["playerId"],
  playerNhlStatLines: ["seasonId"],
  teamDayStatLines: ["weekId", "seasonId+gshlTeamId", "seasonId+date"],
  teamWeekStatLines: ["seasonId", "weekId", "gshlTeamId"],
  teamSeasonStatLines: ["seasonId", "gshlTeamId"],
};
const MAX_STAT_ROWS = 4000;
const PLAYER_NHL_FIELDS = [
  ...PLAYER_NHL_DISPLAY_FIELDS,
  "id",
  "posGroup",
  "nhlPos",
  "nhlTeam",
  "GS",
  "TOI",
  "age",
  "salary",
  "seasonRating",
  "overallRating",
];

function requireStatScope(table: string, where: Record<string, unknown> = {}) {
  const scopes = STAT_SCOPES[table];
  if (!scopes || typeof where.id === "string") return;
  const fields = compatibilityIndexPlan(table, where)?.constrainedFields ?? [];
  if (
    !scopes.some((scope) =>
      scope.split("+").every((field) => fields.includes(field)),
    )
  )
    throw new ConvexError(
      "Statistics must be requested by season, week, player, team or date.",
    );
}

function nhlDisplayRow(row: OpenRow) {
  return {
    ...pickDefinedFields(row, PLAYER_NHL_FIELDS),
    seasonRating: finiteStatNumber(row.seasonRating),
    overallRating: finiteStatNumber(row.overallRating),
  } as PlayerNHLStatLine;
}

interface ProjectedModels {
  playerDayStatLines: PlayerDayStatLine;
  playerWeekStatLines: PlayerWeekStatLine;
  playerSplitStatLines: PlayerSplitStatLine;
  playerTotalStatLines: PlayerTotalStatLine;
  playerNhlStatLines: PlayerNHLStatLine;
}
type ListRow<T> = T extends keyof ProjectedModels
  ? ProjectedModels[T]
  : OpenRow;

function list<T extends TableNames>(table: T) {
  return query({
    args: listArgs,
    handler: async (ctx, args): Promise<ListRow<T>[]> => {
      requireStatScope(table, args.where);
      const result: OpenRow[] = await rows(ctx, table, {
        ...args,
        ...(STAT_SCOPES[table] ? { maxRows: MAX_STAT_ROWS } : {}),
      });
      if (table === "teamWeekStatLines") {
        for (const row of result) {
          delete row.powerObservationId;
          if (row.powerTalentDetails) {
            const details = { ...(row.powerTalentDetails as OpenRow) };
            delete details.overallGrades;
            row.powerTalentDetails = details;
          }
        }
      }
      const period =
        table === "playerDayHighlights" ? "playerDayStatLines" : table;
      if (
        period === "playerTotalStatLines" ||
        period === "playerSplitStatLines"
      ) {
        const seasonFor = ratingSeason(ctx.db);
        const projected: OpenRow[] = await Promise.all(
          result.map(async (row) =>
            projectGshlPerformanceRating(
              row,
              period,
              hasPeriodGrade(row, period) ? undefined : await seasonFor(row),
            ),
          ),
        );
        return projected as ListRow<T>[];
      }
      // Nested hockey evidence and source records stay on the server.
      if (table === "playerNhlStatLines")
        return result.map(nhlDisplayRow) as ListRow<T>[];
      if (table === "matchups")
        return result.map(
          (row): OpenRow =>
            pickDefinedFields(row, [
              "id",
              "seasonId",
              "weekId",
              "gameType",
              "homeTeamId",
              "awayTeamId",
              "homeScore",
              "awayScore",
              "homeRank",
              "awayRank",
              "homeWin",
              "awayWin",
              "tie",
              "isComplete",
              "previewRating",
              "performanceRating",
              "createdAt",
              "updatedAt",
            ]),
        ) as ListRow<T>[];
      if (period === "teamWeekStatLines")
        return result.map((source): OpenRow => {
          const row = { ...source };
          delete row.powerTalentDetails;
          return projectGshlPerformanceRating(row, period);
        }) as ListRow<T>[];
      return (
        isGshlRatingPeriod(period)
          ? result.map((row) => projectGshlPerformanceRating(row, period))
          : result
      ) as ListRow<T>[];
    },
  });
}

export const seasons = list("seasons");
export const weeks = list("weeks");
export const franchises = list("franchises");
export const conferences = list("conferences");
export const players = list("players");
export const playerNhlSalaries = list("playerNhlSalaries");
export const contracts = list("contracts");

export const draftContracts = query({
  args: {
    seasonId: v.id("seasons"),
    scope: v.union(
      v.literal("board"),
      v.literal("forecast"),
      v.literal("trade"),
      v.literal("projectedTrade"),
      v.literal("class"),
    ),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, { seasonId, scope, offset = 0 }) => {
    const season = await ctx.db.get(seasonId);
    if (!season) return [];
    if (!Number.isInteger(offset) || offset < 0 || offset > 3)
      throw Error("Invalid draft class");
    const trade = scope === "trade" || scope === "projectedTrade";
    const startDate = utcTimestampToDateKey(season.startDate);
    const endDate = utcTimestampToDateKey(season.endDate);
    if (!startDate && scope !== "class") return [];
    const anchor =
      scope === "projectedTrade" && startDate && endDate
        ? nextProjectedDraft({ startDate, endDate }, leagueDay()).startDate
        : startDate;
    const date = new Date(anchor ?? "");
    const cutoff = getDraftClassCutoff(Number(season.year), offset);
    const from =
      scope === "class"
        ? getDraftClassCutoff(Number(season.year), offset - 1).getTime()
        : date.setUTCFullYear(
            date.getUTCFullYear() - (scope === "board" ? 0 : 2),
          );
    if (!Number.isFinite(from)) throw Error("Invalid rights window");
    const records = await draftContractRows(ctx.db, from);
    return records
      .filter((row) => {
        if (trade) return true;
        if (scope === "board") return contractCoversDraft(row, from);
        if (scope === "class") {
          const expiry = toUtcTimestamp(row.expiryDate);
          return (
            contractCoversDraft(row, cutoff.getTime()) ||
            (hasDraftRights(row) &&
              expiry != null &&
              expiry >= from &&
              expiry < cutoff.getTime())
          );
        }
        return hasDraftRights(row);
      })
      .map((row) => {
        const {
          id,
          playerId,
          ownerId,
          contractType,
          signingStatus,
          expiryStatus,
          startDate,
          expiryDate,
          capHitEndDate,
          signingDate,
          capHit,
          contractSalary,
        } = publicModel<"contracts">(row);
        return {
          id,
          playerId,
          ownerId,
          contractType,
          signingStatus,
          expiryStatus,
          startDate,
          expiryDate,
          capHitEndDate,
          ...(trade
            ? {
                signingDate,
                capHit,
                contractSalary,
                tradeSigningDate: tradeSigningDay(
                  toUtcTimestamp(row.signingDate ?? row.startDate),
                ),
              }
            : {}),
        };
      });
  },
});
export const draftPicks = list("draftPicks");
export const matchups = list("matchups");
export const events = list("events");
export const awards = list("awards");
export const playerAwards = list("playerAwards");
export const teamAwards = list("teamAwards");
export const nhlTeams = list("nhlTeams");
/** A corrected live day supersedes its archived highlight, including an ungraded day. */
export const playerGameRatings = query({
  args: { playerId: v.id("players"), seasonId: v.id("seasons") },
  handler: async (ctx, { playerId, seasonId }) => {
    const [highlights, live] = await Promise.all([
      ctx.db
        .query("playerDayHighlights")
        .withIndex("by_seasonId_playerId", (q) =>
          q.eq("seasonId", seasonId).eq("playerId", playerId),
        )
        .take(367),
      ctx.db
        .query("playerDayStatLines")
        .withIndex("by_seasonId_playerId_date", (q) =>
          q.eq("seasonId", seasonId).eq("playerId", playerId),
        )
        .take(367),
    ]);
    if (highlights.length > 366 || live.length > 366)
      throw new ConvexError("Player game log exceeds a season");
    const grades = new Map<string, number | null>();
    for (const row of [...highlights, ...live])
      if (row.date)
        grades.set(
          row.date,
          Number(row.GP) > 0
            ? gshlPerformanceRating(row, "playerDayStatLines")
            : null,
        );
    return [...grades].map(([date, Rating]) => ({ date, Rating }));
  },
});

export const playerDayStats = list("playerDayStatLines");
export const playerDayHighlights = list("playerDayHighlights");
export const playerWeekStats = list("playerWeekStatLines");
export const playerSplitStats = list("playerSplitStatLines");
export const playerTotalStats = list("playerTotalStatLines");
export const playerCareerSplitStats = list("playerCareerSplitStatLines");
export const playerCareerTotalStats = list("playerCareerTotalStatLines");
export const playerNhlStats = list("playerNhlStatLines");
export const teamDayStats = list("teamDayStatLines");
export const teamWeekStats = list("teamWeekStatLines");
export const teamSeasonStats = list("teamSeasonStatLines");

export const ownerSeasonStandings = query({
  args: {
    teams: v.array(
      v.object({ teamId: v.id("teams"), seasonId: v.id("seasons") }),
    ),
  },
  handler: async (ctx, { teams }) => {
    if (
      teams.length > 40 ||
      new Set(teams.map(({ teamId }) => teamId)).size !== teams.length
    )
      throw new ConvexError("Select up to 40 distinct season teams");
    const standings = await Promise.all(
      teams.map(({ teamId, seasonId }) =>
        ctx.db
          .query("teamSeasonStatLines")
          .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
            q
              .eq("seasonId", seasonId)
              .eq("seasonType", "RS")
              .eq("gshlTeamId", teamId),
          )
          .order("desc")
          .first(),
      ),
    );
    return standings
      .filter((row) => row !== null)
      .map((row) => ({
        gshlTeamId: row.gshlTeamId,
        teamW: row.teamW ?? null,
        teamL: row.teamL ?? null,
        teamT: row.teamT ?? null,
        teamHW: row.teamHW ?? null,
        teamHL: row.teamHL ?? null,
        conferenceRk: row.conferenceRk ?? null,
        overallRk: row.overallRk ?? null,
        wildcardRk: row.wildcardRk ?? null,
        powerRk: row.powerRk ?? null,
      }));
  },
});

async function draftOwnerTeams(
  ctx: QueryCtx,
  ownerId: Id<"owners">,
  seasonId?: Id<"seasons">,
) {
  const franchises = await ctx.db
    .query("franchises")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .collect();
  const teams = (
    await Promise.all(
      franchises.map((franchise) => {
        const teams = ctx.db.query("teams");
        return seasonId
          ? teams
              .withIndex("by_seasonId_franchiseId", (q) =>
                q.eq("seasonId", seasonId).eq("franchiseId", franchise._id),
              )
              .collect()
          : teams
              .withIndex("by_franchiseId", (q) =>
                q.eq("franchiseId", franchise._id),
              )
              .collect();
      }),
    )
  ).flat();

  return teams;
}

async function draftSeasonSummaries(
  ctx: QueryCtx,
  teams: Doc<"teams">[],
  args: { ownerId?: Id<"owners">; seasonIds: Id<"seasons">[] },
) {
  const seasonIds = [
    ...new Set([...args.seasonIds, ...teams.map((t) => t.seasonId)]),
  ];
  if (seasonIds.length > 64) throw Error("Too many draft seasons");
  const requested = new Set(args.seasonIds);
  const snapshots = new Map<string, { teamId: string; raw: string }>();
  const groups = (
    await Promise.all(
      seasonIds.map(async (seasonId) => {
        const teamIds = new Set(
          teams
            .filter((team) => team.seasonId === seasonId)
            .map((team) => team._id),
        );
        const [season, stats, awards] = await Promise.all([
          ctx.db.get(seasonId),
          !requested.has(seasonId)
            ? Promise.all(
                [...teamIds].map((teamId) =>
                  ctx.db
                    .query("teamSeasonStatLines")
                    .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
                      q
                        .eq("seasonId", seasonId)
                        .eq("seasonType", "RS")
                        .eq("gshlTeamId", teamId),
                    )
                    .collect(),
                ),
              ).then((groups) => groups.flat())
            : ctx.db
                .query("teamSeasonStatLines")
                .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
                  q.eq("seasonId", seasonId).eq("seasonType", "RS"),
                )
                .collect(),
          teamIds.size
            ? ctx.db
                .query("teamAwards")
                .withIndex("by_seasonId_award", (q) =>
                  q.eq("seasonId", seasonId).eq("award", "calder"),
                )
                .collect()
            : [],
        ]);
        if (!season) return null;
        const stat = stats.find((row) => teamIds.has(row.gshlTeamId));
        if (stat?.draftMeritSnapshot)
          snapshots.set(seasonId, {
            teamId: stat.gshlTeamId,
            raw: stat.draftMeritSnapshot,
          });
        const end = toUtcTimestamp(season.endDate);
        const dayStart = Date.parse(leagueDay());
        const hasRatings =
          (toUtcTimestamp(season.startDate) ?? Infinity) <= dayStart &&
          stats.some((row) => (draftNumber(row.calderRating) ?? 0) !== 0);
        return {
          ratings: stats.map((row) => ({
            seasonId,
            gshlTeamId: row.gshlTeamId,
            calderRating: draftNumber(row.calderRating),
            calderRk: draftNumber(row.calderRk),
          })),
          owned: teamIds.size > 0,
          id: seasonId,
          name: season.name,
          year: Number(season.year),
          complete: end != null && end < dayStart,
          teamRating:
            (toUtcTimestamp(season.startDate) ?? Infinity) <= dayStart &&
            stats.some((row) => row.performanceRating != null)
              ? stat
                ? gshlPerformanceRating(stat, "teamSeasonStatLines")
                : null
              : null,
          calderRating: hasRatings ? draftNumber(stat?.calderRating) : null,
          calderRank: hasRatings ? draftNumber(stat?.calderRk) : null,
          winner: awards.some(
            (award) =>
              award.award === "calder" &&
              (award.ownerId
                ? award.ownerId === args.ownerId
                : award.teamId !== undefined && teamIds.has(award.teamId)),
          ),
        };
      }),
    )
  )
    .filter((season) => season !== null)
    .sort((a, b) => b.year - a.year);

  const ratings = groups.flatMap((group) =>
    requested.has(group.id) ? group.ratings : [],
  );
  const seasons = groups
    .filter((group) => group.owned)
    .map(({ ratings: _ratings, owned: _owned, ...season }) => season);
  return { ratings, seasons, snapshots };
}

export const draftReport = query({
  args: {
    seasonIds: v.array(v.id("seasons")),
    ownerId: v.optional(v.id("owners")),
    career: v.boolean(),
  },
  handler: async (ctx, args) => {
    const teams = args.ownerId ? await draftOwnerTeams(ctx, args.ownerId) : [];
    const { ratings, seasons, snapshots } = await draftSeasonSummaries(
      ctx,
      teams,
      args,
    );
    const picks = (
      await Promise.all(
        teams.map((team) =>
          ctx.db
            .query("draftPicks")
            .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", team._id))
            .collect(),
        ),
      )
    )
      .flat()
      .filter((p) => p.playerId && !p.isSigning);
    const history: DraftHistoryData["seasons"] = seasons;
    for (const entry of history) {
      const snapshot = snapshots.get(entry.id);
      if (!snapshot) continue;
      const review: Pick<DraftHistoryData, "calderBreakdown" | "classReview"> =
        {};
      readDraftSnapshot(
        snapshot.raw,
        picks.filter((p) => p.seasonId === entry.id),
        snapshot.teamId,
        entry.calderRating,
        undefined,
        review,
      );
      if (entry.complete && review.calderBreakdown)
        entry.capitalEfficiency = review.calderBreakdown.efficiency;
      if (review.classReview)
        entry.capitalRating = review.classReview.capitalRating;
    }
    const counts: Record<string, number> = {};
    for (const p of picks) counts[p.seasonId] = (counts[p.seasonId] ?? 0) + 1;
    const players = args.career
      ? await Promise.all(
          [
            ...new Set(picks.flatMap((p) => (p.playerId ? [p.playerId] : []))),
          ].map((id) => ctx.db.get(id)),
        )
      : [];
    return {
      seasons: history,
      ratings,
      counts,
      picks: args.career
        ? picks.map((p) => ({
            seasonId: p.seasonId,
            playerId: p.playerId,
            round: String(p.round),
            isSigning: false,
          }))
        : [],
      players: players.flatMap((row) =>
        row
          ? [
              pickDefinedFields(publicRow(row), [
                "id",
                "fullName",
                "posGroup",
              ]) as Pick<Player, "id" | "fullName" | "posGroup">,
            ]
          : [],
      ),
    };
  },
});

export const ownerDraftHistory = query({
  args: {
    ownerId: v.id("owners"),
    seasonId: v.optional(v.id("seasons")),
    // Clients using draftReport already have the season list.
    detailOnly: v.optional(v.boolean()),
    // Adds selection scores and season stats for a single draft's review.
    review: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<DraftHistoryData> => {
    const teams =
      args.detailOnly && !args.seasonId
        ? []
        : await draftOwnerTeams(
            ctx,
            args.ownerId,
            args.detailOnly ? args.seasonId : undefined,
          );
    // Keep the default selection for clients loaded before the report/detail split.
    const seasons = args.detailOnly
      ? []
      : (
          await draftSeasonSummaries(ctx, teams, {
            ownerId: args.ownerId,
            seasonIds: [],
          })
        ).seasons;
    const selectedSeasonId =
      args.seasonId && teams.some((team) => team.seasonId === args.seasonId)
        ? args.seasonId
        : (seasons.find((season) => season.calderRating !== null)?.id ??
          seasons[0]?.id ??
          null);
    if (!selectedSeasonId)
      return { seasons, selectedSeasonId, picks: [], signingSummary: null };
    const teamIds = teams
      .filter((team) => team.seasonId === selectedSeasonId)
      .map((team) => team._id);
    const [season, seasonWeeks, stats] = await Promise.all([
      ctx.db.get(selectedSeasonId),
      ctx.db
        .query("weeks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", selectedSeasonId))
        .collect(),
      args.review
        ? Promise.all(
            teamIds.map((id) =>
              ctx.db
                .query("teamSeasonStatLines")
                .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
                  q
                    .eq("seasonId", selectedSeasonId)
                    .eq("seasonType", "RS")
                    .eq("gshlTeamId", id),
                )
                .first(),
            ),
          )
        : [],
    ]);
    const stat = stats.find((row) => row != null);
    const published =
      Number(stat?.calderRating) &&
      (toUtcTimestamp(season?.startDate) ?? Infinity) <= Date.parse(leagueDay())
        ? draftNumber(stat?.calderRating)
        : null;
    const review: Pick<DraftHistoryData, "calderBreakdown" | "classReview"> =
      {};
    const replay = published !== null && !stat?.draftMeritSnapshot;
    const seasonPicks = replay
      ? await ctx.db
          .query("draftPicks")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", selectedSeasonId))
          .collect()
      : (
          await Promise.all(
            teamIds.map((id) =>
              ctx.db
                .query("draftPicks")
                .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", id))
                .collect(),
            ),
          )
        ).flat();
    const ownedSelections = seasonPicks.filter(
      (p) =>
        p.seasonId === selectedSeasonId &&
        p.gshlTeamId &&
        teamIds.includes(p.gshlTeamId),
    );
    const ownedPicks = ownedSelections.filter((p) => !p.isSigning);
    const signings = args.review
      ? ownedSelections.filter((p) => p.isSigning && p.playerId)
      : [];
    const picks = replay ? seasonPicks : ownedPicks;
    const individual = new Map<string, DraftPublishedGrade>();
    const expectedGrades = new Map<string, number>();
    const saved = stat
      ? readDraftSnapshot(
          stat.draftMeritSnapshot,
          ownedPicks,
          stat.gshlTeamId,
          published,
          individual,
          review,
          expectedGrades,
        )
      : undefined;
    // Pre-snapshot seasons keep the reconciled replay until their next publication.
    const cohortSize = replay
      ? (
          await ctx.db
            .query("teamSeasonStatLines")
            .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
              q.eq("seasonId", selectedSeasonId).eq("seasonType", "RS"),
            )
            .collect()
        ).length
      : 0;
    const resultInput = (pick: Doc<"draftPicks">): DraftResultInput => ({
      id: pick._id,
      playerId: pick.playerId,
      teamId: pick.gshlTeamId,
      pick: pick.pick,
      round: pick.round,
      isSigning: pick.isSigning,
    });
    const calendar = {
      start: utcTimestampToDateKey(season?.startDate),
      end: utcTimestampToDateKey(season?.endDate),
      weeks: seasonWeeks.map((week) => ({
        start: utcTimestampToDateKey(week.startDate),
        end: utcTimestampToDateKey(week.endDate),
        type: week.weekType,
      })),
    };
    const rosterWindow = draftSeasonWindow(calendar);
    const regularSeasonDays = draftSeasonWindow(calendar, "regular").days;
    const unique = (rows: Doc<"draftPicks">[]) => [
      ...new Set(rows.flatMap((p) => (p.playerId ? [p.playerId] : []))),
    ];
    const ownedPlayerIds = unique(ownedPicks);
    const reviewIds = unique([...ownedPicks, ...signings]);
    const scored = picks.filter((p) => !p.isSigning && p.playerId);
    const totalsFor = async (
      playerIds: Id<"players">[],
      seasonType: "RS" | "PO",
    ) =>
      (
        await Promise.all(
          playerIds.map((playerId) =>
            ctx.db
              .query("playerTotalStatLines")
              .withIndex("by_seasonId_seasonType_playerId", (q) =>
                q
                  .eq("seasonId", selectedSeasonId)
                  .eq("seasonType", seasonType)
                  .eq("playerId", playerId),
              )
              .collect(),
          ),
        )
      ).flat();
    const splitKeys = new Map(
      scored.flatMap(({ gshlTeamId, playerId }) =>
        gshlTeamId && playerId
          ? [[`${gshlTeamId}:${playerId}`, { gshlTeamId, playerId }] as const]
          : [],
      ),
    );
    const today = leagueDay();
    const [totals, postseasonTotals, splits, days, contracts] =
      await Promise.all([
        totalsFor(unique([...scored, ...signings]), "RS"),
        totalsFor(ownedPlayerIds, "PO"),
        Promise.all(
          [...splitKeys.values()].map((pick) =>
            ctx.db
              .query("playerSplitStatLines")
              .withIndex("by_seasonId_seasonType_gshlTeamId_playerId", (q) =>
                q
                  .eq("seasonId", selectedSeasonId)
                  .eq("seasonType", "RS")
                  .eq("gshlTeamId", pick.gshlTeamId)
                  .eq("playerId", pick.playerId),
              )
              .collect(),
          ),
        ).then((groups) => groups.flat()),
        rosterWindow.start && rosterWindow.start <= today && rosterWindow.end
          ? teamRosterDays(
              ctx.db,
              selectedSeasonId,
              teamIds,
              seasonWeeks,
              rosterWindow.end < today ? rosterWindow.end : today,
            )
          : [],
        Promise.all(
          reviewIds.map((playerId) =>
            ctx.db
              .query("contracts")
              .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
              .collect(),
          ),
        ).then((groups) => groups.flat()),
      ]);
    const ratedTotals = totals.map((row) =>
      projectGshlPerformanceRating(
        row,
        "playerTotalStatLines",
        season ?? undefined,
      ),
    );
    const outcomes = buildDraftRosterOutcomes({
      picks: ownedPicks.map(resultInput),
      start: rosterWindow.start,
      end: rosterWindow.end,
      today,
      days,
      contracts: contracts
        .filter((row) => row.ownerId === args.ownerId)
        .map((row) => ({
          playerId: row.playerId,
          start: utcTimestampToDateKey(row.startDate),
          end: utcTimestampToDateKey(row.expiryDate),
          status: row.expiryStatus ?? null,
        })),
    });
    const ratedSplits = splits.map((row) =>
      projectGshlPerformanceRating(
        row,
        "playerSplitStatLines",
        season ?? undefined,
      ),
    );
    // Selection scores use signed impact, not the displayed grades.
    const pickRatings =
      replay && cohortSize >= 2
        ? publishedPickRatings(
            scoreDraftPicks(
              picks,
              totals,
              splits,
              await draftOpening(ctx.db, selectedSeasonId, picks, seasonWeeks),
              cohortSize,
            ),
            teamIds,
            published,
          )
        : saved;
    const owned = new Set(ownedPlayerIds);
    const players = (
      await Promise.all(reviewIds.map((id) => ctx.db.get(id)))
    ).filter((player) => player !== null);
    const signingValues = signings.length
      ? buildSigningValues({
          picks: signings.map(resultInput),
          teams: teamIds.map((id) => ({ id, ownerId: args.ownerId })),
          seasonStart: calendar.start,
          contracts: contracts.map((c) => ({
            id: c._id,
            playerId: c.playerId,
            ownerId: c.ownerId,
            start: utcTimestampToDateKey(c.startDate),
            end: utcTimestampToDateKey(c.expiryDate),
            signed: utcTimestampToDateKey(c.signingDate),
            salary: draftNumber(c.contractSalary),
          })),
          ratings: ratedTotals.map((r) => ({
            playerId: r.playerId,
            rating: draftNumber(r.Rating),
            ratingVersion: r.ratingVersion ?? undefined,
          })),
        })
      : null;
    const signedPlayers = new Set<string>();
    const signingSummary = signingValues?.teams[0];
    const playersById = new Map(
      players.map((player) => [player._id, player.fullName]),
    );
    const totalsById = new Map(
      ratedTotals.map((total) => [total.playerId, total]),
    );
    return {
      seasons,
      selectedSeasonId,
      ...(args.review
        ? {
            totals: ratedTotals
              .filter((row) => owned.has(row.playerId))
              .map(
                (row) =>
                  pickDefinedFields(row, [
                    "posGroup",
                    "seasonType",
                    ...PLAYER_NHL_DISPLAY_FIELDS,
                  ]) as unknown as DraftSeasonTotal,
              ),
          }
        : {}),
      // A single-owner review cannot establish a league-wide signing rank.
      signingSummary: signingSummary
        ? { ...signingSummary, rank: null, rankedTeams: 0 }
        : null,
      ...(signingValues
        ? {
            signings: signings.flatMap((p) => {
              const playerId = p.playerId;
              const value = signingValues.values.get(p._id);
              if (!playerId || !value || signedPlayers.has(playerId)) return [];
              signedPlayers.add(playerId);
              const total = totalsById.get(playerId);
              return [
                {
                  ...value,
                  playerId,
                  name: playersById.get(playerId) ?? "Unknown player",
                  rating: draftNumber(total?.Rating),
                },
              ];
            }),
          }
        : {}),
      ...review,
      picks: buildDraftHistoryPicks({
        pickRatings,
        expectedGrades,
        individual,
        keepers: draftKeepers(
          Number(season?.year),
          contracts
            .filter((row) => row.ownerId === args.ownerId)
            .map((row) => ({
              playerId: row.playerId,
              start: utcTimestampToDateKey(row.startDate),
              drafted: row.signingStatus === ContractStatus.DRAFTED,
              years: Number(row.contractLength),
              annualSalary: Number(row.contractSalary),
            })),
        ),
        outcomes,
        seasonDays: rosterWindow.days,
        regularSeasonDays,
        picks: picks.filter((p) => !p.isSigning).map(resultInput),
        teamIds,
        totals: ratedTotals.map((row) => ({
          playerId: row.playerId,
          rating: row.Rating,
          ratingVersion: row.ratingVersion ?? undefined,
          days: row.days,
          position: row.posGroup,
        })),
        splits: ratedSplits.map((row) => ({
          playerId: row.playerId,
          teamId: row.gshlTeamId,
          rating: row.Rating,
          ratingVersion: row.ratingVersion ?? undefined,
          days: row.days,
          position: row.posGroup,
        })),
        postseasonTotals: postseasonTotals
          .map((row) =>
            projectGshlPerformanceRating(row, "playerTotalStatLines"),
          )
          .map((row) => ({
            playerId: row.playerId,
            days: row.days,
            rating: row.Rating,
            ratingVersion: row.ratingVersion ?? undefined,
            position: row.posGroup,
          })),
        players: players.map((player) => ({
          id: player._id,
          name: player.fullName,
          position: player.posGroup,
        })),
      }).map(({ expectedRating: _benchmark, ...pick }) => pick),
    };
  },
});

export const owners = query({
  args: listArgs,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const user = identity
      ? await ctx.db.get(identity.subject as Id<"authUsers">)
      : null;
    const includePrivate = user?.status === "active";
    return (await rows(ctx, "owners", args)).map((owner) =>
      includePrivate ? owner : { ...owner, email: null, owing: 0 },
    );
  },
});

async function enrichTeamRows(
  ctx: QueryCtx,
  teamRows: Team[],
  includePrivate: boolean,
  franchiseOnly = false,
) {
  if (!teamRows.length) return [];

  const franchiseIds = [
    ...new Set(teamRows.map((team) => String(team.franchiseId))),
  ];
  const franchises = (
    await Promise.all(
      franchiseIds.map((id) => ctx.db.get(id as Id<"franchises">)),
    )
  ).filter((row) => row !== null);
  const ownerIds = [
    ...new Set(franchises.map((franchise) => String(franchise.ownerId))),
  ];
  const conferenceIds = [
    ...new Set([
      ...teamRows.map((team) => String(team.confId)),
      ...franchises.map((franchise) => String(franchise.confId)),
    ]),
  ];
  const [owners, conferences] = franchiseOnly
    ? [[], []]
    : await Promise.all([
        Promise.all(ownerIds.map((id) => ctx.db.get(id as Id<"owners">))),
        Promise.all(
          conferenceIds.map((id) => ctx.db.get(id as Id<"conferences">)),
        ),
      ]);
  const franchisesById = new Map(
    franchises.map((row) => [String(row._id), row]),
  );
  const ownersById = new Map(
    owners.filter((row) => row !== null).map((row) => [String(row._id), row]),
  );
  const conferencesById = new Map(
    conferences
      .filter((row) => row !== null)
      .map((row) => [String(row._id), row]),
  );

  return teamRows.map((team) => {
    const franchise = franchisesById.get(String(team.franchiseId));
    const owner = ownersById.get(String(franchise?.ownerId));
    const conference = conferencesById.get(
      String(team.confId ?? franchise?.confId),
    );
    return {
      ...team,
      name: franchise?.name ?? null,
      arenaName: franchise?.arenaName ?? null,
      abbr: franchise?.abbr ?? null,
      logoUrl: franchise?.logoUrl ?? null,
      isActive: franchise?.isActive ?? false,
      confName: conference?.name ?? null,
      confAbbr: conference?.abbr ?? null,
      confLogoUrl: conference?.logoUrl ?? null,
      ownerId: owner?._id ?? null,
      ownerFirstName: owner?.firstName ?? null,
      ownerLastName: owner?.lastName ?? null,
      ownerNickname: owner?.nickName ?? null,
      ownerEmail: includePrivate ? (owner?.email ?? null) : null,
      ownerOwing: includePrivate ? (owner?.owing ?? null) : null,
      ownerIsActive: owner?.isActive ?? false,
    };
  });
}

export const setArenaName = mutation({
  args: { franchiseId: v.id("franchises"), arenaName: v.string() },
  handler: async (ctx, args) => {
    const user = await requireOwnerOrCommissioner(ctx);
    const franchise = await ctx.db.get(args.franchiseId);
    if (!franchise || user.ownerId !== franchise.ownerId)
      throw new Error("Forbidden");
    const name = args.arenaName.trim();
    if (name.length > 80)
      throw new Error("Arena names must be 80 characters or fewer.");
    await ctx.db.patch(franchise._id, {
      arenaName: name || null,
      updatedAt: Date.now(),
    });
  },
});

export const teams = query({
  args: listArgs,
  handler: async (ctx, args) => {
    const teamRows = await rows(ctx, "teams", args);
    if (!teamRows.length) return [];
    const identity = await ctx.auth.getUserIdentity();
    const user = identity
      ? await ctx.db.get(identity.subject as Id<"authUsers">)
      : null;
    const includePrivate = user?.status === "active";
    return enrichTeamRows(ctx, teamRows, includePrivate);
  },
});

export const nhlStandingsRosterCounts = query({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, { seasonId }) => {
    const teams = await ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .collect();
    const franchises = await Promise.all(
      [...new Set(teams.map((team) => team.franchiseId))].map((id) =>
        ctx.db.get(id),
      ),
    );
    const ownerIds = [
      ...new Set(
        franchises.flatMap((franchise) =>
          franchise ? [franchise.ownerId] : [],
        ),
      ),
    ];
    const rosters = await Promise.all([
      ...ownerIds.map((ownerId) =>
        ctx.db
          .query("players")
          .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
          .collect(),
      ),
      ...teams.map((team) =>
        ctx.db
          .query("players")
          .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", team._id))
          .collect(),
      ),
    ]);
    return countGshlPlayersByNhlTeam(
      rosters
        .flat()
        .map((player) => ({ id: player._id, nhlTeam: player.nhlTeam })),
    );
  },
});

// Bump for any change to ladder math, historical inputs or replay order.
const OWNER_CHECKPOINT_VERSION = 202701;
// Keep each historical read within a single season's execution budget.
export const ownerRankingDirectory = internalQuery({
  args: { weeklySeasonId: v.optional(v.id("seasons")) },
  handler: async (ctx, { weeklySeasonId }) => {
    const [owners, seasons, rawTeams, teamAwards] = await Promise.all([
      rows(ctx, "owners", {}),
      rows(ctx, "seasons", {}),
      rows(ctx, "teams", {}),
      rows(ctx, "teamAwards", {}),
    ]);
    const teams = await enrichTeamRows(ctx, rawTeams, false);
    const active = seasons.filter((s) => s.isActive && !s.nhlOnly);
    const current = active.length === 1 ? active[0] : undefined;
    const past = seasons
      .filter(
        (s) => !s.nhlOnly && current && Number(s.year) < Number(current.year),
      )
      .sort((a, b) => Number(b.year) - Number(a.year));
    const prior = past[0];
    const historical = new Set(past.map((s) => s.id));
    const directoryKey = JSON.stringify([
      past.map((s) => [s.id, s.year]),
      teams
        .filter((t) => historical.has(t.seasonId))
        .map((t) => [t.id, t.seasonId, t.ownerId]),
      teamAwards
        .filter((a) => historical.has(a.seasonId))
        .map((a) => [a.seasonId, a.ownerId, a.teamId, a.award]),
    ]);
    const saved =
      prior && current && weeklySeasonId === current.id
        ? await ctx.db
            .query("ownerLadderCheckpoints")
            .withIndex("by_seasonId", (q) =>
              q.eq("seasonId", prior.id as Id<"seasons">),
            )
            .unique()
        : null;
    const checkpoint =
      saved?.version === OWNER_CHECKPOINT_VERSION &&
      saved.directoryKey === directoryKey &&
      saved.state.length &&
      saved.state.every((row) =>
        owners.some((owner) => owner.id === row.ownerId),
      )
        ? saved.state
        : null;
    return {
      checkpoint,
      prior,
      directoryKey: checkpoint ? "" : directoryKey,
      owners: owners.map((owner) => ({ ...owner, email: null, owing: 0 })),
      seasons,
      teams,
      teamAwards,
    };
  },
});

export const ownerRankingSeason = internalQuery({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, { seasonId }) => {
    const [weeks, matchups, stats] = await Promise.all([
      rows(ctx, "weeks", { where: { seasonId } }),
      rows(ctx, "matchups", { where: { seasonId } }),
      readOwnerPowerRanks(ctx.db, seasonId),
    ]);
    return {
      weeks,
      matchups,
      powerRankingStats: stats,
    };
  },
});

function rankingSnapshot(ctx: QueryCtx, key: string) {
  return ctx.db
    .query("rankingSnapshots")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

async function publishRanking(
  ctx: MutationCtx,
  key: string,
  payload: Doc<"rankingSnapshots">["payload"],
) {
  const existing = await rankingSnapshot(ctx, key);
  // Roster timestamps describe the last grade change. Owner timestamps also fence older jobs.
  if (
    existing &&
    Array.isArray(payload) &&
    JSON.stringify(existing.payload) === JSON.stringify(payload)
  )
    return;
  const publishedAt = Date.now();
  if (existing) await ctx.db.patch(existing._id, { payload, publishedAt });
  else await ctx.db.insert("rankingSnapshots", { key, payload, publishedAt });
}

async function calculateGrades(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  published?: Doc<"nhlSeasonRatings">["rows"],
): Promise<RosterGrade[]> {
  const seasons = selectSeasonScope(await ctx.db.query("seasons").collect());
  const season = seasons.find((s) => s._id === seasonId);
  if (!season) return [];
  const prior = seasons.find((s) => Number(s.year) === Number(season.year) - 1);
  const [current, previous] = await Promise.all([
    published ?? readSeasonRatings(ctx.db, seasonId),
    prior ? readSeasonRatings(ctx.db, prior._id) : [],
  ]);
  return rosterGrades(current, previous);
}

export const peerRanks = query({
  args: { seasonId: v.id("seasons"), position: v.string() },
  handler: async (ctx, { seasonId, position }): Promise<PeerField[] | null> => {
    const row = await ctx.db
      .query("nhlPeerRanks")
      .withIndex("by_season_position", (q) =>
        q.eq("seasonId", seasonId).eq("position", position),
      )
      .unique();
    return row?.fields ?? null;
  },
});

/** League-wide grades for ranking a player without full NHL stat lines. */
export const nhlSeasonRatings = query({
  args: { seasonId: v.id("seasons") },
  handler: (ctx, { seasonId }) => readSeasonRatings(ctx.db, seasonId),
});

async function publishSeasonPeers(
  ctx: MutationCtx,
  { seasonId, preview }: { seasonId: Id<"seasons">; preview: boolean },
) {
  const rows = await ctx.db
    .query("playerNhlStatLines")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .take(3001);
  if (rows.length === 3001) throw Error("Season exceeds comparison capacity");
  const published = preview
    ? undefined
    : await publishSeasonRatings(ctx.db, seasonId, rows);
  let changes = 0;
  for (const position of ["F", "D", "G"]) {
    const fields = indexPeerFields(rows, position);
    const existing = await ctx.db
      .query("nhlPeerRanks")
      .withIndex("by_season_position", (q) =>
        q.eq("seasonId", seasonId).eq("position", position),
      )
      .unique();
    if (!existing && !fields[0]?.values.length) continue;
    if (
      existing &&
      existing.fields.every(
        (entry, i) =>
          entry.field === fields[i]?.field &&
          entry.values.join() === fields[i]?.values.join(),
      ) &&
      fields.length === existing.fields.length
    )
      continue;
    changes++;
    if (!preview) {
      if (existing) await ctx.db.patch(existing._id, { fields });
      else await ctx.db.insert("nhlPeerRanks", { seasonId, position, fields });
    }
  }
  return { rows: rows.length, changes, published };
}

export const publishPeerRanks = internalMutation({
  args: { seasonId: v.id("seasons"), preview: v.boolean() },
  handler: async (ctx, args) => {
    const { rows, changes } = await publishSeasonPeers(ctx, args);
    return { rows, changes };
  },
});

export const rosterRankings = query({
  args: {
    seasonId: v.id("seasons"),
    playerIds: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    { seasonId, playerIds },
  ): Promise<{ grades: RosterGrade[]; publishedAt: number | null }> => {
    const saved = await rankingSnapshot(ctx, "roster:" + seasonId);
    const grades =
      saved && Array.isArray(saved.payload)
        ? saved.payload
        : await calculateGrades(ctx, seasonId);
    const requested = playerIds && new Set(playerIds);
    return {
      grades: requested
        ? grades.filter((row) => requested.has(row.playerId))
        : grades,
      publishedAt: saved?.publishedAt ?? null,
    };
  },
});

type LadderRow = ReturnType<typeof compactOwnerRankings>["rankings"][number];
export const ownerRankings = query({
  args: {},
  handler: async (ctx) => {
    const saved = await rankingSnapshot(ctx, "owners");
    return {
      rankings:
        saved && !Array.isArray(saved.payload)
          ? (saved.payload.rankings as LadderRow[])
          : [],
      publishedAt: saved?.publishedAt ?? null,
    };
  },
});

// Validate new publications at the write boundary while legacy snapshots remain readable.
const ladderRecord = v.object({
  wins: v.number(),
  losses: v.number(),
  ties: v.number(),
  games: v.number(),
  winPercentage: v.number(),
});
const ladderEntry = v.object({
  owner: v.object({ id: v.string() }),
  rank: v.number(),
  rankChange: v.number(),
  displayName: v.string(),
  primaryTeam: v.union(
    v.null(),
    v.object({
      name: v.union(v.string(), v.null()),
      logoUrl: v.union(v.string(), v.null()),
    }),
  ),
  seasonsPlayed: v.number(),
  gmLadderRating: v.number(),
  weeksAtNumberOne: v.number(),
  weeksInTopThree: v.number(),
  weeksInBottomThree: v.number(),
  weeksInLastPlace: v.number(),
  overallRecord: ladderRecord,
  conferenceRecord: ladderRecord,
  playoffRecord: ladderRecord,
  playoffAppearances: v.number(),
  finalsAppearances: v.number(),
  cups: v.number(),
  coachAwards: v.number(),
  gmAwards: v.number(),
  otherAwards: v.number(),
  brophyAwards: v.number(),
});
export const saveOwnerRankings = internalMutation({
  args: {
    rankings: v.array(ladderEntry),
    startedAt: v.number(),
    checkpoint: v.optional(ownerCheckpointValidator),
  },
  handler: async (ctx, { rankings, startedAt, checkpoint }) => {
    const prior = await rankingSnapshot(ctx, "owners");
    if (prior && prior.publishedAt > startedAt) return;
    // Publish the same career ladder on each person and in the leaderboard atomically.
    const ratings = new Map<Id<"owners">, number>();
    rankings.forEach((entry: LadderRow) => {
      const id = ctx.db.normalizeId("owners", entry.owner.id);
      if (!id || ratings.has(id) || !Number.isFinite(entry.gmLadderRating))
        throw Error("Invalid owner ladder entry");
      ratings.set(id, entry.gmLadderRating);
    });
    const ids = new Set(ratings.keys());
    if (prior && !Array.isArray(prior.payload)) {
      prior.payload.rankings.forEach((entry: Pick<LadderRow, "owner">) => {
        const id = ctx.db.normalizeId("owners", entry.owner.id);
        if (id) ids.add(id);
      });
    }
    for (const id of ids) {
      const owner = await ctx.db.get(id);
      if (!owner && ratings.has(id)) throw Error("Owner no longer exists");
      const rating = ratings.get(id) ?? null;
      if (owner && (owner.gmLadderRating ?? null) !== rating)
        await ctx.db.patch(id, { gmLadderRating: rating });
    }
    if (checkpoint) {
      const previous = await ctx.db
        .query("ownerLadderCheckpoints")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", checkpoint.seasonId))
        .unique();
      if (!previous) await ctx.db.insert("ownerLadderCheckpoints", checkpoint);
      else if (
        previous.version !== checkpoint.version ||
        previous.directoryKey !== checkpoint.directoryKey ||
        JSON.stringify(previous.state) !== JSON.stringify(checkpoint.state)
      )
        await ctx.db.patch(previous._id, checkpoint);
    }
    await publishRanking(ctx, "owners", { rankings });
  },
});

export const publishOwnerRankings = internalAction({
  args: {
    preview: v.optional(v.boolean()),
    weeklySeasonId: v.optional(v.id("seasons")),
  },
  handler: async (
    ctx,
    { preview, weeklySeasonId },
  ): Promise<ReturnType<typeof compactOwnerRankings>> => {
    const startedAt = Date.now();
    const directory = await ctx.runQuery(
      internal.frontend.ownerRankingDirectory,
      preview ? {} : { weeklySeasonId },
    );
    const { prior, checkpoint } = directory;
    const history = [];
    const current =
      checkpoint && weeklySeasonId
        ? await ctx.runQuery(internal.frontend.ownerRankingSeason, {
            seasonId: weeklySeasonId,
          })
        : null;
    const resume =
      prior && checkpoint && current?.matchups.some(hasFinalScores)
        ? { throughYear: Number(prior.year), state: checkpoint }
        : undefined;
    const seasonsWithTeams = new Set(
      directory.teams.map((team) => team.seasonId),
    );
    for (const season of directory.seasons) {
      if (!seasonsWithTeams.has(season.id)) continue;
      if (resume && Number(season.year) <= resume.throughYear) continue;
      if (current && season.id === weeklySeasonId) {
        history.push(current);
        continue;
      }
      history.push(
        await ctx.runQuery(internal.frontend.ownerRankingSeason, {
          seasonId: season.id as Id<"seasons">,
        }),
      );
    }
    let captured: Doc<"ownerLadderCheckpoints">["state"] | undefined;
    const view = compactOwnerRankings(
      buildOwnerRankings({
        ...directory,
        resume,
        capture:
          prior && !preview && !checkpoint
            ? {
                seasonId: prior.id,
                save: (state) => {
                  captured = state;
                },
              }
            : undefined,
        weeks: history.flatMap((page) => page.weeks),
        matchups: history.flatMap((page) => page.matchups),
        powerRankingStats: history.flatMap((page) => page.powerRankingStats),
      }),
    );
    if (!view.rankings.length)
      throw new Error("Empty owner ranking publication");
    if (!preview)
      await ctx.runMutation(internal.frontend.saveOwnerRankings, {
        ...view,
        ...(prior && captured
          ? {
              checkpoint: {
                version: OWNER_CHECKPOINT_VERSION,
                seasonId: prior.id as Id<"seasons">,
                directoryKey: directory.directoryKey,
                state: captured,
              },
            }
          : {}),
        startedAt,
      });
    return view;
  },
});

// The operator calls this only after verifying every applied batch. Commissioners
// can also rebuild a corrected season or the all-time ladder independently.
export const rebuildRankings = mutation({
  args: {
    expectedStatsRevision: v.optional(v.number()),
    serverSecret: v.optional(v.string()),
    seasonId: v.optional(v.id("seasons")),
  },
  handler: async (
    ctx,
    { serverSecret, seasonId, expectedStatsRevision },
  ): Promise<Id<"_scheduled_functions"> | undefined> => {
    if (!hasValidServerSecret(serverSecret)) await requireCommissioner(ctx);
    if (!seasonId)
      return scheduleAfter(ctx, 0, internal.frontend.publishOwnerRankings, {});
    const season = await ctx.db.get(seasonId);
    if (!season) throw new Error("Season not found");
    if (
      expectedStatsRevision !== undefined &&
      expectedStatsRevision !==
        (await sourceRevision(ctx.db, seasonId, "playerNhlStatLines"))
    )
      throw Error("NHL population changed before publication");
    if (season.nhlOnly && expectedStatsRevision === undefined) return;
    const { published } = await publishSeasonPeers(ctx, {
      seasonId,
      preview: false,
    });
    if (season.nhlOnly) return;
    await publishRanking(
      ctx,
      "roster:" + seasonId,
      await calculateGrades(ctx, seasonId, published),
    );

    if (season.isActive) {
      await scheduleAfter(ctx, 0, internal.frontend.publishRosterTenures, {
        seasonId,
        preview: false,
      });
      for (const offset of [0, 1]) {
        const date = addDays(lastNightDate(new Date()), -offset);
        await scheduleAfter(ctx, 0, internal.frontend.publishActivityDay, {
          seasonId,
          date,
          preview: false,
        });
      }
    }
    // A correction to the previous season changes fallback grades next year.
    const next = (await ctx.db.query("seasons").collect()).find(
      (s) => !s.nhlOnly && Number(s.year) === Number(season.year) + 1,
    );
    if (next && (await rankingSnapshot(ctx, "roster:" + next._id))) {
      await scheduleAfter(ctx, 0, internal.frontend.refreshFallbackGrades, {
        seasonId: next._id,
      });
    }
  },
});

export const refreshFallbackGrades = internalMutation({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, { seasonId }) =>
    publishRanking(
      ctx,
      "roster:" + seasonId,
      await calculateGrades(ctx, seasonId),
    ),
});

type PowerPreviewArgs = {
  weekId?: Id<"weeks">;
  referenceDate?: string;
  take: number;
};

/** Whether a week began on or before a day. */
const startedBy = (week: Doc<"weeks">, day: string) => {
  const start = utcTimestampToDateKey(week.startDate);
  return start !== null && start <= day;
};

async function powerPreviewReader(
  ctx: QueryCtx,
  scope: {
    seasonId: Id<"seasons">;
    weekId?: Id<"weeks">;
    weekIds?: Id<"weeks">[];
  },
) {
  const season = await ctx.db.get(scope.seasonId);
  if (!season) return () => Promise.resolve(null);

  const [rawTeams, weeks, snapshot] = await Promise.all([
    rows(ctx, "teams", { where: { seasonId: scope.seasonId } }),
    ctx.db
      .query("weeks")
      .withIndex("by_seasonId_startDate", (range) =>
        range.eq("seasonId", scope.seasonId),
      )
      .order("desc")
      .collect(),
    readPowerSnapshot(ctx.db, scope.seasonId),
  ]);
  const teamRows = await enrichTeamRows(ctx, rawTeams, false, true);

  const byWeek = new Map<Id<"weeks">, Promise<Doc<"teamWeekStatLines">[]>>();
  let preseason: ReturnType<typeof preseasonPower> | undefined;
  function statsFor(weekId: Id<"weeks">) {
    const saved = byWeek.get(weekId);
    if (saved) return saved;
    const stats = ctx.db
      .query("teamWeekStatLines")
      .withIndex("by_seasonId_weekId_gshlTeamId", (range) =>
        range.eq("seasonId", scope.seasonId).eq("weekId", weekId),
      )
      .collect();
    byWeek.set(weekId, stats);
    return stats;
  }
  return async (args: PowerPreviewArgs) => {
    const requestedWeek = args.weekId
      ? weeks.find((week) => week._id === args.weekId)
      : null;
    if (args.weekId && !requestedWeek) return null;
    const today = args.referenceDate ?? leagueDay();
    // Completed weeks use their own snapshot or the nearest older one.
    // Active/upcoming matchups use the latest rankings saved through today.
    const historicalWeek =
      requestedWeek &&
      startedBy(requestedWeek, today) &&
      (!requestedWeek.endDate ||
        (utcTimestampToDateKey(requestedWeek.endDate) ?? today) < today)
        ? requestedWeek
        : null;
    const through = utcTimestampToDateKey(historicalWeek?.startDate) ?? today;
    const eligibleWeeks = weeks.filter((week) => startedBy(week, through));
    const teamIds = new Set(teamRows.map((team) => String(team.id)));
    const rankedWeeks: PowerRankingWeek[] = [];
    const rankedWeeklyStats: PowerRankingWeeklyStat[] = [];

    for (const week of eligibleWeeks) {
      const projected = projectStandingsPowerHistory({
        weeks: [week],
        weeklyStats: snapshot
          ? snapshot.rankings.filter((row) => row.weekId === week._id)
          : await statsFor(week._id),
      });
      const currentTeamStats = projected.weeklyStats.filter((stat) =>
        teamIds.has(String(stat.gshlTeamId)),
      );
      if (!currentTeamStats.length) continue;

      rankedWeeks.push(...projected.weeks);
      rankedWeeklyStats.push(...currentTeamStats);
      if (rankedWeeks.length === 2) break;
    }

    const rankings = buildPowerRankings({
      teams: teamRows,
      weeks: rankedWeeks,
      weeklyStats: rankedWeeklyStats,
      seasonStats:
        args.weekId ||
        rankedWeeklyStats.filter((row) => row.weekId === rankedWeeks[0]?.id)
          .length === teamRows.length
          ? []
          : await rows(ctx, "teamSeasonStatLines", {
              where: { seasonId: scope.seasonId, seasonType: "RS" },
            }),
      preseason:
        rankedWeeks.length || historicalWeek
          ? []
          : await (preseason ??= preseasonPower(ctx, scope.seasonId, today)),
    });
    const requestedTake = Number.isFinite(args.take) ? args.take : 8;
    const limit = Math.min(Math.max(Math.trunc(requestedTake), 1), 16);

    return {
      season: {
        id: String(season._id),
        name: season.name,
        isActive: season.isActive,
      },
      latestWeek: rankings.latestWeek
        ? {
            weekNum: rankings.latestWeek.weekNum,
            ...(rankings.latestWeek.weekType === "PO"
              ? { label: formatWeekLabel(rankings.latestWeek, weeks) }
              : {}),
          }
        : null,
      isPreseason: rankings.isPreseason ?? false,
      entries: rankings.entries.slice(0, limit).map((entry) => ({
        team: {
          id: entry.team.id,
          name: entry.team.name,
          abbr: entry.team.abbr,
          logoUrl: entry.team.logoUrl,
        },
        rank: entry.rank,
        rating: entry.rating,
        ratingChange: entry.ratingChange,
        rankChange: entry.rankChange,
        color: entry.color,
      })),
    };
  };
}

export const powerRankingsPreview = query({
  args: {
    seasonId: v.id("seasons"),
    take: v.number(),
    weekId: v.optional(v.id("weeks")),
    referenceDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return (await powerPreviewReader(ctx, args))(args);
  },
});

export const scoreboardPower = query({
  args: {
    seasonId: v.id("seasons"),
    weekIds: v.array(v.id("weeks")),
    referenceDate: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.weekIds.length > 3)
      throw new Error("At most three scoreboard weeks");
    const read = await powerPreviewReader(ctx, args);
    return Promise.all(
      [...new Set(args.weekIds)].map(async (weekId) => ({
        weekId,
        power: await read({ ...args, weekId, take: 16 }),
      })),
    );
  },
});

/** Project only the identity and eligibility fields used by NHL forecasts. */
export const talentPlayersPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("players")
      .withIndex("by_isActive_overallRating", (q) => q.eq("isActive", true))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.flatMap(
        ({
          _id,
          nhlApiId,
          fullName,
          posGroup,
          nhlTeam,
          currentRating,
          overallRating,
          country,
          handedness,
          nhlPos,
        }) =>
          nhlTeam?.some((team) => team.trim())
            ? [
                {
                  id: _id,
                  nhlApiId,
                  fullName,
                  posGroup,
                  nhlTeam,
                  currentRating,
                  overallRating,
                  country,
                  handedness,
                  nhlPos,
                },
              ]
            : [],
      ),
    };
  },
});

export const playersPage = query({
  args: {
    active: v.optional(v.boolean()),
    positionGroup: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const { db } = ctx;
    const query =
      args.active === undefined
        ? db.query("players")
        : db
            .query("players")
            .withIndex("by_isActive_overallRating", (q) =>
              q.eq("isActive", args.active!),
            )
            .order("desc");
    const scoped = args.positionGroup
      ? query.filter((q) => q.eq(q.field("posGroup"), args.positionGroup))
      : query;
    const page = await scoped.paginate(args.paginationOpts);
    return { ...page, page: page.page.map((row) => publicRow(row)) };
  },
});

export const playerIdByNhlApiId = query({
  args: { nhlApiId: v.string() },
  handler: async (ctx, { nhlApiId }) => {
    const matches = await ctx.db
      .query("players")
      .withIndex("by_nhlApiId", (q) => q.eq("nhlApiId", nhlApiId))
      .take(2);
    return matches.length === 1 ? matches[0]!._id : null;
  },
});

/** Shared by the live awards tab and team detail. Only hydrate finalists. */
export const awardPlayers = query({
  args: {
    seasonId: v.id("seasons"),
    recordedIds: v.optional(v.array(v.id("players"))),
  },
  handler: async (ctx, { seasonId, recordedIds }) => {
    const identities = new Map<string, AwardPlayer | null>();
    const load = async (ids: string[]) => {
      await Promise.all(
        [...new Set(ids)]
          .filter((id) => !identities.has(id))
          .map(async (id) => {
            const p = await ctx.db.get(id as Id<"players">);
            identities.set(
              id,
              p
                ? ({
                    id: p._id,
                    fullName: p.fullName,
                    nhlPos: p.nhlPos ?? [],
                    defenseSides: p.defenseSides,
                    gshlTeamId: p.gshlTeamId,
                  } as AwardPlayer)
                : null,
            );
          }),
      );
    };
    const compact = (r: AwardTotal): AwardTotal => {
      const {
        playerId,
        seasonType,
        GP,
        Rating,
        G,
        P,
        nhlPos,
        posGroup,
        gshlTeamIds,
      } = r;
      return {
        playerId,
        seasonId,
        seasonType,
        GP,
        Rating,
        G,
        P,
        nhlPos,
        posGroup,
        gshlTeamIds,
      };
    };
    let totals: AwardTotal[];
    if (recordedIds) {
      if (recordedIds.length > 128)
        throw new ConvexError("Too many award recipients");
      const ids = [...new Set(recordedIds)];
      const [results] = await Promise.all([
        Promise.all(
          ids.flatMap((playerId) =>
            ["RS", "PO"].map((seasonType) =>
              ctx.db
                .query("playerTotalStatLines")
                .withIndex("by_seasonId_seasonType_playerId", (q) =>
                  q
                    .eq("seasonId", seasonId)
                    .eq("seasonType", seasonType)
                    .eq("playerId", playerId),
                )
                .first(),
            ),
          ),
        ),
        load(ids),
      ]);
      totals = results.flatMap((r) =>
        r ? [compact(publicRow(r) as unknown as AwardTotal)] : [],
      );
    } else {
      const source = await rows(ctx, "playerTotalStatLines", {
        where: { seasonId },
        maxRows: MAX_STAT_ROWS,
      });
      const seasonFor = ratingSeason(ctx.db);
      const all = await Promise.all(
        source
          .filter((r) => Number(r.GP) > 0)
          .map(async (r) =>
            compact(
              projectGshlPerformanceRating(
                r,
                "playerTotalStatLines",
                hasPeriodGrade(r, "playerTotalStatLines")
                  ? undefined
                  : await seasonFor(r),
              ) as unknown as AwardTotal,
            ),
          ),
      );
      const races = playerRaces.map((key) =>
        playerCandidates(key, all, seasonId),
      );
      // Retain the next eligible finisher if an old player record disappeared.
      for (;;) {
        const finalists = races.flatMap((race) =>
          race
            .filter(({ row }) => identities.get(row.playerId) !== null)
            .slice(0, finalistCount)
            .map(({ row }) => row),
        );
        const needed = finalists.filter((r) => !identities.has(r.playerId));
        if (!needed.length) {
          totals = [...new Set(finalists)];
          break;
        }
        await load(needed.map((r) => r.playerId));
      }
    }
    return {
      players: [...identities.values()].filter((p) => p !== null),
      totals,
    };
  },
});

export const playersByIds = query({
  args: { ids: v.array(v.id("players")) },
  handler: async (ctx, args) =>
    (await Promise.all([...new Set(args.ids)].map((id) => ctx.db.get(id))))
      .filter((row) => row !== null)
      .map((row) => publicRow(row)),
});

export const playerSplitsByTeams = query({
  args: { teamIds: v.array(v.id("teams")) },
  handler: async (ctx, { teamIds }) => {
    if (teamIds.length > 10) throw new ConvexError("Too many split teams");
    const seasonFor = ratingSeason(ctx.db);
    const pages = await Promise.all(
      [...new Set(teamIds)].map((id) =>
        ctx.db
          .query("playerSplitStatLines")
          .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", id))
          .take(501),
      ),
    );
    if (pages.some((page) => page.length > 500))
      throw new ConvexError("Team split scope exceeded");
    return Promise.all(
      pages
        .flat()
        .map(async (row) =>
          projectGshlPerformanceRating(
            publicRow(row),
            "playerSplitStatLines",
            hasPeriodGrade(row, "playerSplitStatLines")
              ? undefined
              : await seasonFor(row),
          ),
        ),
    );
  },
});

export const playerTotalsByPlayers = query({
  args: { playerIds: v.array(v.id("players")) },
  handler: async (ctx, args) => {
    const pages = await Promise.all(
      [...new Set(args.playerIds)].map((playerId) =>
        ctx.db
          .query("playerTotalStatLines")
          .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
          .collect(),
      ),
    );
    const seasonFor = ratingSeason(ctx.db);
    return Promise.all(
      pages
        .flat()
        .map(async (row) =>
          projectGshlPerformanceRating(
            publicRow(row),
            "playerTotalStatLines",
            hasPeriodGrade(row, "playerTotalStatLines")
              ? undefined
              : await seasonFor(row),
          ),
        ),
    );
  },
});

export const playerNhlByPlayers = query({
  args: { playerIds: v.array(v.id("players")) },
  handler: async (ctx, args) => {
    if (args.playerIds.length > 20)
      throw new ConvexError("Too many player histories");
    const pages = await Promise.all(
      [...new Set(args.playerIds)].map((playerId) =>
        ctx.db
          .query("playerNhlStatLines")
          .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
          .collect(),
      ),
    );
    return pages.flat().map((row) => nhlDisplayRow(publicRow(row)));
  },
});

export const playerNhlSalaryHistory = query({
  args: { playerIds: v.array(v.id("players")) },
  handler: async (ctx, args) => {
    const pages = await Promise.all(
      [...new Set(args.playerIds)].map((playerId) =>
        ctx.db
          .query("playerNhlStatLines")
          .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
          .collect(),
      ),
    );
    return pages
      .flat()
      .map((row) =>
        pickDefinedFields(publicRow(row), ["playerId", "seasonId", "salary"]),
      );
  },
});

export const latestPlayerNhlStats = query({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, args) => {
    const [targetSeason, seasons] = await Promise.all([
      ctx.db.get(args.seasonId),
      ctx.db.query("seasons").collect(),
    ]);
    if (!targetSeason) return [];
    const targetYear = Number(targetSeason.year);
    const orderedSeasons = seasons
      .filter((season) => Number(season.year) <= targetYear)
      .sort((left, right) => Number(left.year) - Number(right.year));
    const stats = await loadLatestNhlStats(
      ctx.db,
      orderedSeasons,
      targetSeason,
    );
    return stats.map((row) =>
      pickDefinedFields(publicRow(row), PLAYER_NHL_DISPLAY_FIELDS),
    );
  },
});

const UFA_SEASON_FIELDS = [
  "id",
  "year",
  "startDate",
  "endDate",
  "isActive",
  "signingEndDate",
  "draftStartAt",
] as const;
const UFA_PLAYER_FIELDS = [
  "id",
  "fullName",
  "nhlPos",
  "defenseSides",
  "posGroup",
  "nhlTeam",
  "isActive",
  "currentRk",
  "currentRating",
  "overallRk",
  "salary",
  "seasonRating",
  "overallRating",
] as const;
const UFA_NHL_TEAM_FIELDS = ["abbr", "logoUrl"] as const;
const UFA_FRANCHISE_FIELDS = [
  "id",
  "ownerId",
  "name",
  "logoUrl",
  "isActive",
] as const;
const UFA_TEAM_FIELDS = ["seasonId", "franchiseId"] as const;
const UFA_CONTRACT_FIELDS = [
  "playerId",
  "ownerId",
  "seasonId",
  "contractType",
  "contractLength",
  "contractSalary",
  "startDate",
  "expiryStatus",
  "expiryDate",
  "capHit",
  "capHitEndDate",
] as const;

const projectUfaRows = <T = Record<string, unknown>>(
  rows: readonly Row[],
  fields: readonly string[],
) => rows.map((row) => pickDefinedFields(publicRow(row), fields) as T);

function projectUfaCatalog(
  catalog: Awaited<ReturnType<typeof loadUfaCatalog>>,
  overrides: {
    players?: Doc<"players">[];
    nhlStats?: Doc<"playerNhlStatLines">[];
    contracts?: Doc<"contracts">[];
  } = {},
) {
  return {
    seasons: projectUfaRows<Season>(catalog.seasons, UFA_SEASON_FIELDS),
    players: projectUfaRows<Player>(
      overrides.players ?? catalog.players,
      UFA_PLAYER_FIELDS,
    ),
    nhlStats: projectUfaRows(
      overrides.nhlStats ?? catalog.nhlStats,
      PLAYER_NHL_DISPLAY_FIELDS,
    ),
    nhlTeams: projectUfaRows(catalog.nhlTeams, UFA_NHL_TEAM_FIELDS),
    franchises: projectUfaRows<Franchise>(
      catalog.franchises,
      UFA_FRANCHISE_FIELDS,
    ),
    teams: projectUfaRows<GSHLTeam>(catalog.teams, UFA_TEAM_FIELDS),
    contracts: projectUfaRows<Contract>(
      overrides.contracts ?? catalog.contracts,
      UFA_CONTRACT_FIELDS,
    ),
  };
}

async function activeViewerOwnerId(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  const user = identity
    ? await ctx.db.get(identity.subject as Id<"authUsers">)
    : null;
  return user?.status === "active" && user.ownerId ? user.ownerId : null;
}

async function unresolvedUfaOfferGroups(ctx: QueryCtx) {
  const pages = await Promise.all(
    (["open", "failed", "resolving"] as const).map((status) =>
      ctx.db
        .query("ufaOfferGroups")
        .withIndex("by_status_deadline", (range) => range.eq("status", status))
        .collect(),
    ),
  );
  return pages.flat();
}

export const ufaCatalog = query({
  args: {},
  handler: async (ctx) => {
    const [catalog, viewerOwnerId] = await Promise.all([
      loadUfaCatalog(ctx.db),
      activeViewerOwnerId(ctx),
    ]);
    const activePlayerIds = new Set(
      catalog.players.map((player) => String(player._id)),
    );
    const contracts = catalog.contracts.filter(
      (contract) =>
        activePlayerIds.has(String(contract.playerId)) ||
        (viewerOwnerId !== null &&
          String(contract.ownerId) === String(viewerOwnerId)),
    );
    return projectUfaCatalog(catalog, { contracts });
  },
});

export const ufaHomeCatalog = query({
  args: {},
  handler: async (ctx) => {
    const [catalog, viewerOwnerId, groups] = await Promise.all([
      loadUfaCatalog(ctx.db, true),
      activeViewerOwnerId(ctx),
      unresolvedUfaOfferGroups(ctx),
    ]);
    const unresolvedGroupIds = new Set(
      groups.map((group) => String(group._id)),
    );
    const viewerPendingOffers = viewerOwnerId
      ? (
          await ctx.db
            .query("ufaOffers")
            .withIndex("by_owner_status", (range) =>
              range.eq("ownerId", viewerOwnerId).eq("status", "pending"),
            )
            .collect()
        ).filter((offer) => unresolvedGroupIds.has(String(offer.groupId)))
      : [];
    const selectionCatalog = projectUfaCatalog(catalog, {
      nhlStats: [],
      contracts: catalog.contracts,
    });
    const activeSeason = resolveUfaSigningSeason(selectionCatalog.seasons);
    const viewer = resolveUfaViewerContext({
      ownerId: viewerOwnerId ? String(viewerOwnerId) : undefined,
      signingSeasonId: activeSeason?.id,
      franchises: selectionCatalog.franchises,
      teams: selectionCatalog.teams,
    });
    const candidates = buildUfaCatalogCandidates({
      players: selectionCatalog.players,
      signingSeason: activeSeason ?? null,
      seasons: selectionCatalog.seasons,
      contracts: selectionCatalog.contracts,
      ownerId: viewerOwnerId ? String(viewerOwnerId) : undefined,
      groups: groups.map((group) => ({
        id: String(group._id),
        seasonId: String(group.seasonId),
      })),
      offers: viewerPendingOffers.map((offer) => ({
        groupId: String(offer.groupId),
        contractLength: offer.contractLength,
        salary: offer.salary,
        status: offer.status,
        isMine: true,
      })),
    });
    const selectedPlayerIds = selectUfaHomeCatalogPlayerIds({
      candidates,
      isSignedInOwner: viewer.isSignedInOwner,
      offerGroupPlayerIds: groups.map((group) => group.playerId),
    });
    const catalogPlayerById = new Map(
      catalog.players.map((player) => [String(player._id), player]),
    );
    const missingPlayers = (
      await Promise.all(
        selectedPlayerIds
          .filter((playerId) => !catalogPlayerById.has(playerId))
          .map((playerId) => ctx.db.get(playerId as Id<"players">)),
      )
    ).filter((player) => player !== null);
    const selectedPlayerById = new Map([
      ...catalogPlayerById,
      ...missingPlayers.map((player) => [String(player._id), player] as const),
    ]);
    const selectedPlayers = selectedPlayerIds.flatMap((playerId) => {
      const player = selectedPlayerById.get(playerId);
      return player ? [player] : [];
    });
    const selectedPlayerIdSet = new Set(selectedPlayerIds);
    const nhlStats = await loadLatestNhlStats(
      ctx.db,
      catalog.allOrderedSeasons,
      catalog.signingSeason,
      selectedPlayerIds,
    );
    const contracts = catalog.contracts.filter(
      (contract) =>
        selectedPlayerIdSet.has(String(contract.playerId)) ||
        (viewerOwnerId !== null &&
          String(contract.ownerId) === String(viewerOwnerId)),
    );

    return projectUfaCatalog(catalog, {
      players: selectedPlayers,
      nhlStats,
      contracts,
    });
  },
});

export const mockDraftPreview = query({
  args: { seasonId: v.id("seasons"), take: v.number() },
  handler: async (ctx, args) => {
    const requestedTake = Number.isFinite(args.take) ? args.take : 4;
    const limit = Math.min(Math.max(Math.trunc(requestedTake), 1), 12);
    const season = await ctx.db.get(args.seasonId);
    if (!season) return { projectedDraftPicks: [], nhlTeams: [] };

    const [players, contracts, picks, teamRows] = await Promise.all([
      ctx.db
        .query("players")
        .withIndex("by_isActive_overallRating", (query) =>
          query.eq("isActive", true),
        )
        .collect(),
      draftContractRows(ctx.db, toUtcTimestamp(season.startDate) ?? 0),
      ctx.db
        .query("draftPicks")
        .withIndex("by_seasonId_round_pick", (query) =>
          query.eq("seasonId", args.seasonId),
        )
        .collect(),
      ctx.db
        .query("teams")
        .withIndex("by_seasonId", (query) =>
          query.eq("seasonId", args.seasonId),
        )
        .collect(),
    ]);
    const publicSeason = publicModel<"seasons">(season);
    const publicPlayers: DraftBoardPlayer[] = players.map((row) =>
      publicModel<"players">(row),
    );
    const publicContracts = contracts.map((row) =>
      publicModel<"contracts">(row),
    );
    const publicPicks = picks.map((row) => publicModel<"draftPicks">(row));
    const franchiseIds = [...new Set(teamRows.map((row) => row.franchiseId))];
    const franchises = (
      await Promise.all(
        franchiseIds.map((franchiseId) => ctx.db.get(franchiseId)),
      )
    ).filter((row) => row !== null);
    const franchiseById = new Map(
      franchises.map((row) => [String(row._id), row]),
    );
    const teams = teamRows.map((row) => {
      const franchise = franchiseById.get(String(row.franchiseId));
      return {
        ...publicModel<"teams">(row),
        name: franchise?.name ?? null,
        abbr: franchise?.abbr ?? null,
        logoUrl: franchise?.logoUrl ?? null,
        isActive: franchise?.isActive ?? false,
        ownerId: franchise?.ownerId ?? null,
        // The projection reads no conference or owner profile fields.
      } as unknown as GSHLTeam;
    });
    const draftPlayers = prepareDraftBoardPlayers(
      publicPlayers,
      publicContracts,
      publicSeason.startDate,
    );
    const rosterPlayers = buildContractedSeasonRosterPlayers(
      publicPlayers,
      publicContracts,
      publicSeason.startDate,
    );
    const projectedDraftPicks = compactMockDraftProjection(
      buildMockDraftProjection({
        seasonDraftPicks: publicPicks,
        draftPlayers,
        rosterPlayers,
        teams,
        take: limit,
      }),
    );
    const referencedNhlAbbreviations =
      getMockDraftReferencedNhlAbbreviations(projectedDraftPicks);
    const nhlTeams = (
      await Promise.all(
        referencedNhlAbbreviations.map((abbr) =>
          ctx.db
            .query("nhlTeams")
            .withIndex("by_abbr", (query) => query.eq("abbr", abbr))
            .first(),
        ),
      )
    ).flatMap((row) =>
      row
        ? [
            {
              abbr: row.abbr,
              name: row.name,
              logoUrl: row.logoUrl,
            },
          ]
        : [],
    );

    return {
      projectedDraftPicks,
      nhlTeams,
    };
  },
});

export const careerSplitsByTeams = query({
  args: { teamIds: v.array(v.id("teams")) },
  handler: async (ctx, args) => {
    const pages = await Promise.all(
      [...new Set(args.teamIds)].map((gshlTeamId) =>
        ctx.db
          .query("playerCareerSplitStatLines")
          .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", gshlTeamId))
          .collect(),
      ),
    );
    return pages
      .flat()
      .map((row) =>
        projectGshlPerformanceRating(
          publicRow(row) as PlayerCareerSplitStatLine,
          "playerCareerSplitStatLines",
        ),
      );
  },
});

export const draftPicksPage = query({
  args: {
    seasonId: v.id("seasons"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("draftPicks")
      .withIndex("by_seasonId_round_pick", (q) =>
        q.eq("seasonId", args.seasonId),
      )
      .paginate(args.paginationOpts);
    return { ...page, page: page.page.map((row) => publicRow(row)) };
  },
});

export const authUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireCommissioner(ctx);
    return (await ctx.db.query("authUsers").collect()).map((row) =>
      publicRow(row),
    );
  },
});

export const publishLineup = internalMutation({
  args: { seasonId: v.id("seasons"), preview: v.boolean() },
  handler: (ctx, { seasonId, preview }) =>
    publishLineupTotals(ctx, seasonId, preview),
});

export const lineupShame = query({
  args: { seasonId: v.id("seasons"), recentDate: v.string() },
  handler: (ctx, args) => loadLineupShame(ctx, args.seasonId, args.recentDate),
});

export const publishActivityDay = internalMutation({
  args: { seasonId: v.id("seasons"), date: v.string(), preview: v.boolean() },
  handler: async (ctx, { seasonId, date, preview }) => {
    const rows = (
      await ctx.db
        .query("playerDayStatLines")
        .withIndex("by_seasonId_date", (q) =>
          q.eq("seasonId", seasonId).eq("date", date),
        )
        .order("desc")
        .take(2001)
    ).map(activityInput);
    if (rows.length === 2001)
      throw Error("Activity day exceeds its supported scope");
    const existing = await activityDay(ctx.db, seasonId, date);
    const changed = existing
      ? existing.rows.length !== rows.length ||
        rows.some((r, i) =>
          (Object.keys(r) as (keyof typeof r)[]).some(
            (key) => r[key] !== existing.rows[i]?.[key],
          ),
        )
      : rows.length > 0;
    if (changed && !preview) {
      if (existing) await ctx.db.patch(existing._id, { rows });
      else await ctx.db.insert("activityDays", { seasonId, date, rows });
    }
    return { count: rows.length, changed };
  },
});

/** Rebuild only derived reads after a bulk import or historical correction. */
export const prepareDashboard = internalAction({
  args: {
    seasonIds: v.array(v.id("seasons")),
    activity: v.optional(
      v.object({ seasonId: v.id("seasons"), end: v.string() }),
    ),
    preview: v.boolean(),
  },
  handler: async (
    ctx,
    { seasonIds, activity, preview },
  ): Promise<unknown[]> => {
    if (seasonIds.length > 20) throw Error("Too many seasons");
    const results: unknown[] = [];
    for (const seasonId of new Set(seasonIds)) {
      const args = { seasonId, preview };
      const moves = await ctx.runMutation(
        internal.playerHistory.publishTransactions,
        args,
      );
      const ranks = await ctx.runMutation(
        internal.frontend.publishPeerRanks,
        args,
      );
      const tenures = await ctx.runMutation(
        internal.frontend.publishRosterTenures,
        args,
      );
      results.push({ seasonId, moves, ranks, tenures });
    }
    if (activity) {
      const { seasonId, end } = activity;
      const lineup = await ctx.runMutation(internal.frontend.publishLineup, {
        seasonId,
        preview,
      });
      const days = [];
      for (let i = 0; i < 14; i++) {
        const date = new Date(Date.parse(end) - i * 86400000)
          .toISOString()
          .slice(0, 10);
        days.push(
          await ctx.runMutation(internal.frontend.publishActivityDay, {
            seasonId,
            date,
            preview,
          }),
        );
      }
      results.push({ lineup, days });
    }
    return results;
  },
});

/** Extends stored roster tenure, continuing until it is current. */
export const publishRosterTenures = internalMutation({
  args: { seasonId: v.id("seasons"), preview: v.boolean() },
  handler: async (ctx, { seasonId, preview }) => {
    const result = await extendTenure(ctx, seasonId, preview);
    if (!result.done && !preview)
      await scheduleAfter(ctx, 0, internal.frontend.publishRosterTenures, {
        seasonId,
        preview,
      });
    return result;
  },
});

export const activityArchiveInfo = query({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, { seasonId }) => {
    const archive = await ctx.db
      .query("seasonDataArchives")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .first();
    if (archive?.status !== "archived") return null;
    const dates = archive.activitySnapshot
      .map((e: { date: string }) => e.date)
      .sort();
    return { firstDate: dates[0] ?? null, lastDate: dates.at(-1) ?? null };
  },
});

export const activity = query({
  args: {
    seasonId: v.id("seasons"),
    take: v.number(),
    window: v.optional(
      v.object({ end: v.string(), days: v.union(v.literal(1), v.literal(7)) }),
    ),
    grouped: v.optional(v.boolean()),
    completeTeamDays: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const window = args.window;
    let from = "";
    if (window) {
      const end = new Date(window.end + "T12:00:00Z");
      if (
        !Number.isFinite(end.getTime()) ||
        end.toISOString().slice(0, 10) !== window.end
      )
        throw Error("Invalid activity date");
      end.setUTCDate(end.getUTCDate() - window.days + 1);
      from = end.toISOString().slice(0, 10);
    }
    const until = window?.end ?? "";
    const inWindow = (event: { date: string; type: string }) =>
      event.type !== "missed_start" &&
      event.date >= from &&
      event.date <= until;
    const archived = await ctx.db
      .query("seasonDataArchives")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
      .first();
    if (archived?.status === "archived") {
      if (window)
        return archived.activitySnapshot.filter(inWindow) as ReturnType<
          typeof buildLeagueActivity
        >;
      return limitLeagueActivity(
        archived.activitySnapshot,
        Math.min(Math.max(args.take, 1), 30),
        args.grouped === true,
        args.completeTeamDays === true,
      );
    }
    const weeks = await rows(ctx, "weeks", {
      where: { seasonId: args.seasonId },
    });
    const latestDay = window
      ? null
      : await ctx.db
          .query("playerDayStatLines")
          .withIndex("by_seasonId_date", (q) => q.eq("seasonId", args.seasonId))
          .order("desc")
          .first();
    const latestDate = window?.end ?? latestDay?.date ?? "";
    const lookback = latestDate ? new Date(`${latestDate}T12:00:00Z`) : null;
    lookback?.setUTCDate(lookback.getUTCDate() - 7);
    const lookbackDate = window
      ? from
      : (lookback?.toISOString().slice(0, 10) ?? "");
    // Read the complete league week, plus a preceding roster for drop detection.
    const coveredWeekStarts = weeks.flatMap((week) => {
      const from = utcTimestampToDateKey(week.startDate);
      const through = utcTimestampToDateKey(week.endDate);
      return from && through && through >= lookbackDate && from <= latestDate
        ? [from]
        : [];
    });
    const start =
      [lookbackDate, ...coveredWeekStarts].sort()[0] ?? lookbackDate;
    const startInstant = start ? new Date(`${start}T12:00:00Z`) : null;
    startInstant?.setUTCDate(startInstant.getUTCDate() - 1);
    const readFrom = startInstant?.toISOString().slice(0, 10) ?? "";
    const [contracts, playerDays, teams, franchises, trades] =
      await Promise.all([
        window
          ? ctx.db
              .query("contracts")
              .withIndex("by_seasonId_signingDate", (q) =>
                q
                  .eq("seasonId", args.seasonId)
                  .gte("signingDate", Date.parse(from))
                  .lte("signingDate", Date.parse(window.end) + 86400000 - 1),
              )
              .collect()
          : ctx.db
              .query("contracts")
              .withIndex("by_seasonId_signingDate", (q) =>
                q.eq("seasonId", args.seasonId),
              )
              .order("desc")
              .take(100),
        // Grouped feeds never show missed starts, the only field the compact
        // days omit.
        window || args.grouped
          ? activityRoster(ctx.db, args.seasonId, readFrom, latestDate)
          : ctx.db
              .query("playerDayStatLines")
              .withIndex("by_seasonId_date", (q) =>
                q
                  .eq("seasonId", args.seasonId)
                  .gte("date", readFrom)
                  .lte("date", latestDate),
              )
              .order("desc")
              .take(8001),
        ctx.db
          .query("teams")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
          .collect(),
        ctx.db.query("franchises").collect(),
        window
          ? ctx.db
              .query("trades")
              .withIndex("by_seasonId_effectiveDate", (q) =>
                q
                  .eq("seasonId", args.seasonId)
                  .lte("effectiveDate", window.end),
              )
              .collect()
          : ctx.db
              .query("trades")
              .withIndex("by_seasonId_effectiveDate", (q) =>
                q.eq("seasonId", args.seasonId),
              )
              .order("desc")
              .take(30),
      ]);
    if (playerDays.length >= 8001)
      throw Error("Activity exceeds its supported date scope");
    const inputs = {
      contracts: contracts.map((row) => publicModel<"contracts">(row)),
      playerDays: playerDays.map((row) => publicRow(row) as PlayerDayStatLine),
      teams: teams.map((row) => publicModel<"teams">(row)),
      franchises: franchises.map((row) => publicModel<"franchises">(row)),
      limit: window ? Infinity : Math.min(Math.max(args.take, 1), 30),
      weeks,
      perTypeLimit: args.grouped === true,
      completeTeamDays: args.completeTeamDays === true,
      rosterStartDate: start,
      trades: trades.map(projectTrade),
    };
    // Resolve names only for moves that can be visible, then apply the
    // name-based ordering with those names available.
    const draft =
      window || args.grouped
        ? buildLeagueActivity({
            ...inputs,
            players: [],
            limit: Infinity,
            completeTeamDays: false,
          })
        : [];
    const playerIds = window
      ? new Set(
          draft
            .filter(inWindow)
            .map((event) => event.playerId)
            .filter(Boolean),
        )
      : args.grouped
        ? activityPlayerIds(draft, inputs.limit, inputs.completeTeamDays)
        : new Set([...contracts, ...playerDays].map((row) => row.playerId));
    const players = (
      await Promise.all(
        [...playerIds].map((id) => ctx.db.get(id as Id<"players">)),
      )
    )
      .filter((row) => row !== null)
      .map((row) => publicModel<"players">(row));
    const activityEvents = buildLeagueActivity({ ...inputs, players });
    return window ? activityEvents.filter(inWindow) : activityEvents;
  },
});

export const updateAuthUserAccess = mutation({
  args: {
    id: v.id("authUsers"),
    role: v.union(
      v.literal("viewer"),
      v.literal("owner"),
      v.literal("commissioner"),
    ),
    status: v.union(v.literal("active"), v.literal("disabled")),
    ownerId: v.optional(v.id("owners")),
  },
  handler: async (ctx, args) => {
    const current = await requireCommissioner(ctx);
    const user = await ctx.db.get(args.id);
    if (!user) throw new Error("User not found");
    if (
      current._id === args.id &&
      (args.role !== "commissioner" || args.status !== "active")
    ) {
      throw new Error("You cannot remove your own commissioner access");
    }
    const ownerId = await validateAuthUserOwnerLink(
      ctx,
      args.id,
      args.role,
      args.ownerId,
    );
    await ctx.db.patch(args.id, {
      role: args.role,
      status: args.status,
      ownerId,
      updatedAt: Date.now(),
    });
    return publicRow((await ctx.db.get(args.id))!);
  },
});

export const createContract = mutation({
  args: {
    teamId: v.id("teams"),
    playerId: v.id("players"),
    contractLength: v.union(v.literal(1), v.literal(2), v.literal(3)),
  },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    const [team, player, seasons, playerContracts] = await Promise.all([
      ctx.db.get(args.teamId),
      ctx.db.get(args.playerId),
      ctx.db.query("seasons").collect(),
      ctx.db
        .query("contracts")
        .withIndex("by_playerId", (q) => q.eq("playerId", args.playerId))
        .collect(),
    ]);
    if (!team || !player) throw new Error("Team or player not found");
    const ordered = selectSeasonScope(seasons).sort(
      (a, b) => Number(a.year) - Number(b.year),
    );
    const signingSeason = ordered.find((season) => season.isActive);
    if (team.seasonId !== signingSeason?._id) {
      throw new Error("The selected team is not in the active signing season");
    }
    const franchise = await ctx.db.get(team.franchiseId);
    if (!franchise?.ownerId) throw new Error("Team owner not found");
    const duplicate = playerContracts.find(
      (contract) => contract.seasonId === signingSeason._id,
    );
    if (duplicate) throw new Error("Player already has a contract");

    // The signing rules read date keys, not stored timestamps.
    const contractSeasons = ordered.map((season) => ({
      ...publicModel<"seasons">(season),
      year: Number(season.year),
    }));
    const contractSigningSeason = contractSeasons.find(
      (season) => season.id === String(signingSeason._id),
    );
    if (!contractSigningSeason) {
      throw new Error("The active signing season could not be resolved");
    }
    const contractRows = playerContracts.map((contract) =>
      publicModel<"contracts">(contract),
    );
    const contractPlayer = publicModel<"players">(player);
    const effectiveSigningStatus = getEffectiveSigningStatus({
      player: contractPlayer,
      signingSeason: contractSigningSeason,
      contracts: contractRows,
      seasons: contractSeasons,
    });
    const terms = deriveContractCreationTerms({
      player: { ...contractPlayer, isResignable: effectiveSigningStatus },
      signingSeason: contractSigningSeason,
      contractLength: args.contractLength,
      contracts: contractRows,
      seasons: contractSeasons,
    });
    const id = await signContract(ctx, {
      playerId: args.playerId,
      franchiseId: team.franchiseId,
      seasonId: signingSeason._id,
      contractLength: args.contractLength,
      contractType: terms.contractType,
      contractSalary: terms.contractSalary,
      signingStatus: terms.signingStatus,
      expiryStatus: terms.expiryStatus,
      startDate: terms.startDate,
      expiryDate: terms.expiryDate,
    });
    return publicRow((await ctx.db.get(id))!);
  },
});

export const jobCatalog = query({
  args: {},
  handler: async (ctx) => {
    await requireCommissioner(ctx);
    return { jobs: JOB_NAMES, statuses: JOB_STATUSES };
  },
});

export const jobRuns = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    return (
      await ctx.db
        .query("jobRuns")
        .order("desc")
        .take(Math.min(Math.max(args.limit ?? 50, 1), 200))
    ).map((row) => publicRow(row));
  },
});

export const startJob = mutation({
  args: {
    jobName: v.string(),
    args: v.optional(v.record(v.string(), v.any())),
    apply: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(
      await startManagedJob(ctx, {
        jobName: args.jobName,
        args: args.args ?? {},
        apply: args.apply === true,
        requestedBy: user.email,
      }),
    );
  },
});

export const cancelJob = mutation({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    return publicRow(await cancelManagedJob(ctx, args.runId));
  },
});

export const retryJob = mutation({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    return publicRow(await retryManagedJob(ctx, args.runId, user.email));
  },
});

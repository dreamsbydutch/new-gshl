import { rosterTalentScores } from "../src/lib/utils/domain/roster-talent";
import {
  matchupCompetitiveness,
  matchupImportance,
} from "../src/lib/utils/domain/matchup-rating";
import { weeklyTalent } from "../src/lib/utils/domain/team-week-power";
import { leagueDay } from "../src/lib/utils/core/league-day";
import {
  GSHL_PERFORMANCE_RATING_VERSION,
  gshlPerformanceRating,
  hasPeriodGrade,
} from "../src/lib/utils/domain/gshl-performance-rating";
import { formatWeekLabel } from "../src/lib/utils/domain/week-label";
import { scheduleAfter } from "./lib/scheduling";
import { isVersionedRating } from "../src/lib/utils/domain/rating-versions";
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/prefer-optional-chain */
import { ConvexError, v } from "convex/values";
import {
  action,
  internalMutation,
  internalAction,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type ActionCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";

import { requireCommissioner, requireServerSecret } from "./lib/auth";
import { buildLeagueActivity } from "../src/lib/utils/features/league-activity";
import { buildOwnerRankingFacts } from "./lib/ownerRankingResearch";
import { calculateDraftRosterTalentPoints } from "../src/lib/utils/features/draft-roster-board";
import type {
  ContractStatus,
  WeeklyEditionArticleCount,
  WeeklyEdition,
  WeeklyEditionContent,
  WeeklyEditionFactPacket,
  WeeklyEditionIssueType,
} from "../src/lib/types";
import { ContractStatus as ContractStatusValues } from "../src/lib/utils/domain/constants";
import {
  buildWeeklyEditionCareerRecordFacts,
  buildWeeklyEditionArchiveSummary,
  buildMilestoneEditionFactPacket,
  buildWeeklyEditionHomeSummary,
  buildWeeklyEditionMilestoneFacts,
  buildWeeklyEditionMilestoneSchedule,
  buildWeeklyEditionCategoryMargins,
  buildWeeklyEditionChatGptPrompt,
  buildWeeklyEditionStoryScoutPrompt,
  buildWeeklyEditionFactPacket,
  buildWeeklyEditionNewsroomSummary,
  buildWeeklyEditionReaderDetail,
  buildWeeklyEditionRevisionSummary,
  buildWeeklyEditionPeriodRecordFacts,
  hashWeeklyEditionSource,
  isWeeklyEditionPlayingContract,
  isWeeklyEditionSummerUfaPoolAvailable,
  selectWeeklyEditionStoryAssignments,
  validateWeeklyEditionImport,
  validateWeeklyEditionStoryAssignments,
  weeklyEditionContractAffectsSeason,
} from "../src/lib/utils/features/weekly-edition";
import {
  buildWeeklyEditionOpenAiRequest,
  buildWeeklyEditionPitchOpenAiRequest,
  extractWeeklyEditionOpenAiText,
  parseWeeklyEditionStorySubmissions,
  buildWeeklyEditionReviewRequest,
  buildWeeklyEditionReviewVerdictRequest,
  applyWeeklyEditionReviewVerdicts,
  parseWeeklyEditionEditorialReview,
  NEWSROOM_MODEL_OPTIONS,
  resolveNewsroomModel,
} from "../src/lib/utils/features/weekly-edition-openai";
import { DEFAULT_WEEKLY_EDITION_ARTICLE_COUNT } from "../src/lib/utils/features/weekly-edition-articles";
import {
  ownerParticipation,
  researchCandidates,
  selectResearchEvidence,
  weeklyStatComparisons,
  teamResultEvidence,
  buildMatchupCategoryComparison,
} from "../src/lib/utils/features/weekly-edition-research";
import { toUtcTimestamp, utcTimestampToDateKey } from "./lib/timestamps";
import { preseasonPower } from "./lib/preseasonPower";
import { buildOwnerRankingMatchupComparison } from "../src/lib/utils/features/owner-ranking-research";
import {
  calculateTeamAwards,
  calculatePlayerTrophyAwards,
} from "./awardCalculations";
import { isLateSeasonAwardWindow } from "../src/lib/utils/features/weekly-edition-highlights";
import { recordNumber } from "../src/lib/utils/features/performance-records";
import { enrichWeeklyEditionRecords } from "./weeklyEditionRecords";
import { isCurrentInjuryEdition } from "../src/lib/utils/features/weekly-edition-injuries";
import {
  prepareEditionInjuryContext,
  addEditionInjuryReporting,
} from "./lib/weeklyEditionInjuries";

import {
  publishTemplateEdition,
  publishAiEdition,
  editEdition,
  restoreEditionRevision,
  setEditionVisibility,
  setEditionHomeActive,
  setEditionSectionActive,
  type TemplatePublicationOptions as GenerationOptions,
} from "./lib/weeklyEditionPublication";

type EditionRow = Doc<"weeklyEditions">;

const PUBLIC_TIMESTAMP_FIELDS = [
  "startDate",
  "endDate",
  "publishedAt",
  "scheduledFor",
  "createdAt",
  "updatedAt",
] as const;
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
function newsroomModel(requested?: string) {
  return resolveNewsroomModel(requested, process.env.OPENAI_NEWSROOM_MODEL);
}

function openAiErrorMessage(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const error = (value as { error?: unknown }).error;
  if (!error || typeof error !== "object") return "";
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" ? message.trim().slice(0, 300) : "";
}

async function requestNewsroomJson({
  apiKey,
  request,
  failureLabel,
  deadlineAt,
}: {
  apiKey: string;
  request: { model: string; text: { format: { name: string } } };
  failureLabel: string;
  deadlineAt: number;
}) {
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 0) {
    throw new ConvexError(
      "The Newsroom reached its generation time limit before validation finished. No edition was published. Please retry.",
    );
  }
  const modelReceipt = {
    stage: request.text.format.name,
    requestedModel: request.model,
  };
  console.info("Newsroom OpenAI request", modelReceipt);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(Math.min(90_000, remainingMs)),
  });
  const payload: unknown = await response.json().catch(() => null);
  const returnedModel =
    payload && typeof payload === "object" && "model" in payload
      ? payload.model
      : undefined;
  console.info("Newsroom OpenAI response", {
    ...modelReceipt,
    returnedModel: typeof returnedModel === "string" ? returnedModel : null,
    status: response.status,
  });
  if (!response.ok) {
    const detail = openAiErrorMessage(payload);
    throw new Error(
      `OpenAI could not ${failureLabel} (${response.status})${
        detail ? `: ${detail}` : ""
      }`,
    );
  }
  return extractWeeklyEditionOpenAiText(payload);
}
type PublicTimestampField = (typeof PUBLIC_TIMESTAMP_FIELDS)[number];
type PublicRow<Row extends { _id: string }> = Omit<
  Row,
  "_id" | "_creationTime" | PublicTimestampField
> & {
  id: string;
} & Record<Extract<keyof Row, PublicTimestampField>, number>;

const isoTimestamp = (value: unknown) => {
  const timestamp = toUtcTimestamp(value);
  return timestamp === null ? "" : new Date(timestamp).toISOString();
};
const dateKey = (value: unknown) => utcTimestampToDateKey(value) ?? "";
const requiredPublicTimestamp = (
  field: PublicTimestampField,
  value: unknown,
) => {
  const timestamp = toUtcTimestamp(value);
  if (timestamp === null) {
    throw new Error(`Weekly edition ${field} is not a valid UTC timestamp`);
  }
  return timestamp;
};
const publicRow = <Row extends { _id: string }>(
  row: Row | null,
): PublicRow<Row> | null => {
  if (!row) return null;
  const output: Record<string, unknown> = { ...row, id: row._id };
  delete output._id;
  delete output._creationTime;
  for (const field of PUBLIC_TIMESTAMP_FIELDS) {
    if (!(field in output)) continue;
    output[field] = requiredPublicTimestamp(field, output[field]);
  }
  return output as PublicRow<Row>;
};
function editionWeekLabel(row: EditionRow) {
  if (!/^Week \d+$/.test(row.issueLabel)) return row.issueLabel;
  const facts = row.facts as WeeklyEditionFactPacket;
  return (
    facts.week?.label ??
    facts.matchups?.find((matchup) =>
      ["QF", "SF", "F"].includes(matchup.gameType ?? ""),
    )?.gameType ??
    row.issueLabel
  );
}
const publicReaderRow = (row: EditionRow | null) => {
  if (!row) return null;
  return buildWeeklyEditionReaderDetail({
    issueType: row.issueType,
    issueLabel: editionWeekLabel(row),
    seasonName: row.seasonName,
    startDate: requiredPublicTimestamp("startDate", row.startDate),
    endDate: requiredPublicTimestamp("endDate", row.endDate),
    scheduledFor: requiredPublicTimestamp("scheduledFor", row.scheduledFor),
    content: row.content as WeeklyEditionContent,
    facts: row.facts as WeeklyEditionFactPacket,
    inactiveSectionIds: row.inactiveSectionIds,
  });
};
function editionPlayerGrade(
  row: Doc<"playerWeekStatLines"> | Doc<"playerTotalStatLines">,
) {
  const period =
    "weekId" in row ? "playerWeekStatLines" : "playerTotalStatLines";
  if (hasPeriodGrade(row, period)) {
    return {
      rating: gshlPerformanceRating(row, period) ?? 0,
      ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
    };
  }
  return {
    rating: asNumber(row.Rating),
    ratingVersion: row.ratingVersion ?? undefined,
  };
}
const asNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const EDITORIAL_STAT_KEYS = [
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "SV",
  "SO",
  "Rating",
] as const;
const EDITORIAL_RECORD_LABELS = Object.fromEntries(
  EDITORIAL_STAT_KEYS.map((key) => [key, key === "Rating" ? "Rating" : key]),
);
const EDITORIAL_CAREER_RECORD_LABELS = Object.fromEntries(
  Object.entries(EDITORIAL_RECORD_LABELS).filter(([key]) => key !== "Rating"),
);
const editorialMetrics = (row: Record<string, unknown>) =>
  Object.fromEntries(
    EDITORIAL_STAT_KEYS.map((key) => [key, asNumber(row[key])]),
  );
function teamEditorialMetrics(
  row: Record<string, unknown>,
  period: "teamWeekStatLines" | "teamSeasonStatLines",
) {
  const metrics: Record<string, number> = editorialMetrics(row);
  delete metrics.Rating;
  const grade = gshlPerformanceRating(row, period);
  return grade === null ? metrics : { ...metrics, Rating: grade };
}
const contractStatuses = new Set<unknown>(Object.values(ContractStatusValues));
const isContractStatus = (value: unknown): value is ContractStatus =>
  contractStatuses.has(value);

async function buildSource(
  ctx: MutationCtx,
  season: Doc<"seasons">,
  week: Doc<"weeks">,
) {
  const [
    teams,
    franchises,
    conferences,
    matchups,
    playerWeekRows,
    currentPower,
    weeks,
  ] = await Promise.all([
    ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db.query("franchises").collect(),
    ctx.db.query("conferences").collect(),
    ctx.db
      .query("matchups")
      .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
      .collect(),
    ctx.db
      .query("playerWeekStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
      .collect(),
    ctx.db
      .query("teamWeekStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
      .collect(),
    ctx.db
      .query("weeks")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
  ]);

  if (matchups.length === 0 || matchups.some((item) => !item.isComplete)) {
    throw new Error("The week still has incomplete matchups");
  }
  if (playerWeekRows.length === 0 || currentPower.length < teams.length) {
    throw new Error("Required weekly statistics are not available yet");
  }

  const orderedWeeks = [...weeks].sort(
    (left, right) => asNumber(left.weekNum) - asNumber(right.weekNum),
  );
  const weekIndex = orderedWeeks.findIndex((item) => item._id === week._id);
  const previousWeek = weekIndex > 0 ? orderedWeeks[weekIndex - 1] : null;
  const nextWeek =
    weekIndex >= 0 && weekIndex + 1 < orderedWeeks.length
      ? orderedWeeks[weekIndex + 1]
      : null;
  const [
    previousPower,
    nextPower,
    nextMatchups,
    playerDays,
    teamDays,
    contracts,
    players,
    playerAwards,
    teamAwards,
    playerTotals,
    teamSeasonRowsForSeason,
  ] = await Promise.all([
    previousWeek
      ? ctx.db
          .query("teamWeekStatLines")
          .withIndex("by_weekId", (q) => q.eq("weekId", previousWeek._id))
          .collect()
      : [],
    nextWeek
      ? ctx.db
          .query("teamWeekStatLines")
          .withIndex("by_weekId", (q) => q.eq("weekId", nextWeek._id))
          .collect()
      : [],
    nextWeek
      ? ctx.db
          .query("matchups")
          .withIndex("by_weekId", (q) => q.eq("weekId", nextWeek._id))
          .collect()
      : [],
    ctx.db
      .query("playerDayStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
      .collect(),
    ctx.db
      .query("teamDayStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
      .collect(),
    ctx.db
      .query("contracts")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db.query("players").collect(),
    ctx.db
      .query("playerAwards")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db
      .query("teamAwards")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db
      .query("playerTotalStatLines")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db
      .query("teamSeasonStatLines")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
  ]);

  const franchiseById = new Map(
    franchises.map((franchise) => [String(franchise._id), franchise]),
  );
  const conferenceById = new Map(
    conferences.map((conference) => [String(conference._id), conference]),
  );
  const teamById = new Map(
    teams.map((team) => {
      const franchise = franchiseById.get(String(team.franchiseId));
      const conference = conferenceById.get(String(team.confId));
      return [
        String(team._id),
        {
          teamId: String(team._id),
          name: franchise?.name ?? "Unknown team",
          abbr: franchise?.abbr ?? "GSHL",
          logoUrl: franchise?.logoUrl ?? undefined,
          conferenceId: String(team.confId),
          conferenceName: conference?.name,
          conferenceLogoUrl: conference?.logoUrl ?? undefined,
          beatWriter: franchise?.beatWriter ?? undefined,
          leadReporter: conference?.leadReporter ?? undefined,
        },
      ];
    }),
  );
  const currentTeamContextById = new Map(
    teams.map((team) => {
      const franchise = franchiseById.get(String(team.franchiseId));
      return [
        String(team._id),
        {
          teamId: String(team._id),
          name: franchise?.name ?? "Unknown team",
          franchiseId: String(team.franchiseId),
          franchiseName: franchise?.name ?? "Unknown team",
          ownerId: String(franchise?.ownerId ?? ""),
        },
      ];
    }),
  );
  const currentTeamByOwnerId = new Map(
    [...currentTeamContextById.values()].map((team) => {
      return [
        team.ownerId,
        {
          teamId: team.teamId,
          name: team.name,
          franchiseId: team.franchiseId,
        },
      ];
    }),
  );
  // The AI action adds historical weekly record comparisons separately.
  // Interactive generation stays on indexed current-week/current-season reads
  // to remain below Convex's one-second mutation limit.
  const allTeamById = currentTeamContextById;
  const allTeamWeeks = currentPower;
  const teamSeasonRows = teamSeasonRowsForSeason;
  const careerTotals: typeof playerTotals = [];
  const allMatchups: typeof matchups = [];
  const playerById = new Map(
    players.map((player) => [String(player._id), player]),
  );
  const liveTeams = [...currentTeamContextById.values()];
  const liveScores = rosterTalentScores(
    liveTeams.map((team) =>
      calculateDraftRosterTalentPoints(
        players.filter(
          (player) =>
            String(player.ownerId ?? "") === team.ownerId && player.isActive,
        ),
      ),
    ),
  );
  const teamTalentById = new Map(
    liveTeams.map((team, i) => [team.teamId, liveScores[i]!.talentRating]),
  );
  const nextPowerByTeam = new Map(
    nextPower.map((row) => [String(row.gshlTeamId), row]),
  );
  const currentPowerByTeam = new Map(
    currentPower.map((row) => [String(row.gshlTeamId), row]),
  );
  const activityRows = buildLeagueActivity({
    contracts: contracts.flatMap((row) =>
      isContractStatus(row.signingStatus)
        ? [
            {
              id: String(row._id),
              playerId: String(row.playerId),
              ownerId: String(row.ownerId),
              seasonId: String(row.seasonId),
              signingDate: dateKey(row.signingDate),
              signingStatus: row.signingStatus,
              contractLength: asNumber(row.contractLength),
              contractSalary: asNumber(row.contractSalary),
            },
          ]
        : [],
    ),
    playerDays: playerDays.map((row) => ({
      id: String(row._id),
      playerId: String(row.playerId),
      gshlTeamId: String(row.gshlTeamId),
      date: String(row.date ?? ""),
      ADD: String(row.ADD ?? ""),
      MS: String(row.MS ?? ""),
    })),
    players: players.map((row) => ({ ...row, id: String(row._id) })),
    teams: teams.map((row) => ({ ...row, id: String(row._id) })),
    franchises: franchises.map((row) => ({
      ...row,
      id: String(row._id),
      logoUrl: row.logoUrl ?? "",
    })),
    limit: 100,
  }).filter(
    (event) =>
      (toUtcTimestamp(event.date) ?? -Infinity) >=
        (toUtcTimestamp(week.startDate) ?? Infinity) &&
      (toUtcTimestamp(event.date) ?? Infinity) <=
        (toUtcTimestamp(week.endDate) ?? -Infinity),
  );
  const activity = activityRows.flatMap((event) =>
    event.type === "missed_start"
      ? []
      : [
          {
            id: event.id,
            kind: event.type,
            date: event.date,
            playerName: event.playerName,
            teamName: event.teamName,
            detail:
              (event.type === "signing" || event.type === "trade") &&
              event.signingStatus
                ? event.signingStatus
                : undefined,
          },
        ],
  );
  const missedStartGroups = new Map();
  activityRows
    .filter((event) => event.type === "missed_start")
    .forEach((event) => {
      const key = `${event.playerId}:${event.teamId ?? "none"}`;
      const existing = missedStartGroups.get(key);
      missedStartGroups.set(key, {
        id: existing?.id ?? event.id,
        date:
          existing?.date && existing.date > event.date
            ? existing.date
            : event.date,
        playerName: event.playerName,
        teamName: event.teamName,
        count: (existing?.count ?? 0) + 1,
      });
    });
  const missedStarts = [...missedStartGroups.values()];
  const performanceStats = (row: Record<string, unknown>) =>
    Object.fromEntries(
      [
        ...new Set<string>([
          ...EDITORIAL_STAT_KEYS,
          ...(season.categories ?? []),
          "GP",
          "MS",
        ]),
      ]
        .filter(
          (key) =>
            key !== "Rating" &&
            row[key] !== null &&
            row[key] !== undefined &&
            row[key] !== "" &&
            Number.isFinite(Number(row[key])),
        )
        .map((key) => [key, asNumber(row[key])]),
    );
  const selectStandouts = <
    Row extends {
      id: string;
      rating: number | null;
      ratingVersion?: string;
      stats: Record<string, number>;
    },
  >(
    candidates: Row[],
  ) => {
    const rows = candidates.filter(
      (row): row is Row & { rating: number } => row.rating !== null,
    );
    const ordered = [...rows].sort(
      (a, b) => b.rating - a.rating || a.id.localeCompare(b.id),
    );
    const selected = new Map(
      ordered
        .filter((row, index) =>
          isVersionedRating(row.ratingVersion)
            ? index < 3
            : row.rating >= 85 || index < 3,
        )
        .map((row) => [row.id, row]),
    );
    // Category specialists can be newsworthy without an elite overall rating.
    for (const key of new Set(rows.flatMap((row) => Object.keys(row.stats)))) {
      const leaders = rows
        .filter((row) => (row.stats[key] ?? 0) > 0)
        .sort(
          (a, b) =>
            (b.stats[key] ?? 0) - (a.stats[key] ?? 0) ||
            a.id.localeCompare(b.id),
        );
      for (const row of leaders.slice(0, 2)) selected.set(row.id, row);
    }
    return [...selected.values()];
  };
  const playerWeekPerformances = selectStandouts(
    playerWeekRows.map((row) => ({
      id: `player-week:${String(row._id)}`,
      entityType: "player" as const,
      scope: "week" as const,
      playerId: String(row.playerId),
      playerName:
        playerById.get(String(row.playerId))?.fullName ?? "Unknown player",
      teamId: String(row.gshlTeamId),
      teamName: teamById.get(String(row.gshlTeamId))?.name ?? "Unknown team",
      ...editionPlayerGrade(row),
      stats: performanceStats(row),
    })),
  );
  const playerDayPerformances = selectStandouts(
    playerDays.map((row) => ({
      id: `player-day:${String(row._id)}`,
      entityType: "player" as const,
      scope: "day" as const,
      occurredAt: dateKey(row.date),
      playerId: String(row.playerId),
      playerName:
        playerById.get(String(row.playerId))?.fullName ?? "Unknown player",
      teamId: String(row.gshlTeamId),
      teamName: teamById.get(String(row.gshlTeamId))?.name ?? "Unknown team",
      rating: gshlPerformanceRating(
        row,
        "playerDayStatLines",
        Number(season.year),
      ),
      ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
      stats: performanceStats(row),
    })),
  );
  const teamWeekPerformances = selectStandouts(
    currentPower.map((row) => ({
      id: `team-week:${String(row._id)}`,
      entityType: "team" as const,
      scope: "week" as const,
      teamId: String(row.gshlTeamId),
      teamName: teamById.get(String(row.gshlTeamId))?.name ?? "Unknown team",
      rating: gshlPerformanceRating(
        row,
        "teamWeekStatLines",
        Number(season.year),
      ),
      ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
      stats: performanceStats(row),
    })),
  );
  const teamDayPerformances = selectStandouts(
    teamDays.map((row) => ({
      id: `team-day:${String(row._id)}`,
      entityType: "team" as const,
      scope: "day" as const,
      occurredAt: dateKey(row.date),
      teamId: String(row.gshlTeamId),
      teamName: teamById.get(String(row.gshlTeamId))?.name ?? "Unknown team",
      rating: gshlPerformanceRating(
        row,
        "teamDayStatLines",
        Number(season.year),
      ),
      ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
      stats: performanceStats(row),
    })),
  );
  const isFinalWeek =
    orderedWeeks.at(-1)?._id === week._id ||
    dateKey(week.endDate) === dateKey(season.endDate);
  const currentPlayerTotals = playerTotals.filter(
    (row) => row.seasonId === season._id && String(row.seasonType) === "RS",
  );
  const currentTeamSeasonRows = teamSeasonRows.filter(
    (row) => row.seasonId === season._id && String(row.seasonType) === "RS",
  );
  const seasonPerformances = isFinalWeek
    ? [
        ...selectStandouts(
          currentPlayerTotals.map((row) => {
            const teamId = String(row.gshlTeamIds?.[0] ?? "");
            return {
              id: `player-season:${String(row._id)}`,
              entityType: "player" as const,
              scope: "season" as const,
              playerId: String(row.playerId),
              playerName:
                playerById.get(String(row.playerId))?.fullName ??
                "Unknown player",
              teamId,
              teamName: teamById.get(teamId)?.name ?? "Unknown team",
              ...editionPlayerGrade(row),
              stats: performanceStats(row),
            };
          }),
        ),
        ...selectStandouts(
          currentTeamSeasonRows.map((row) => ({
            id: `team-season:${String(row._id)}`,
            entityType: "team" as const,
            scope: "season" as const,
            teamId: String(row.gshlTeamId),
            teamName:
              teamById.get(String(row.gshlTeamId))?.name ?? "Unknown team",
            rating: gshlPerformanceRating(
              row,
              "teamSeasonStatLines",
              Number(season.year),
            ),
            ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
            stats: performanceStats(row),
          })),
        ),
      ]
    : [];

  const teamWeekCurrentObservations = currentPower.map((row) => {
    const team = allTeamById.get(String(row.gshlTeamId));
    return {
      id: String(row._id),
      entityType: "team" as const,
      period: "week" as const,
      periodId: String(row.weekId),
      teamId: String(row.gshlTeamId),
      teamName: team?.name ?? "Unknown team",
      franchiseId: team?.franchiseId,
      franchiseName: team?.franchiseName,
      metrics: teamEditorialMetrics(row, "teamWeekStatLines"),
    };
  });
  const teamWeekHistoricalObservations = allTeamWeeks
    .filter((row) => row.weekId !== week._id)
    .map((row) => {
      const team = allTeamById.get(String(row.gshlTeamId));
      return {
        id: String(row._id),
        entityType: "team" as const,
        period: "week" as const,
        periodId: String(row.weekId),
        teamId: String(row.gshlTeamId),
        teamName: team?.name ?? "Unknown team",
        franchiseId: team?.franchiseId,
        franchiseName: team?.franchiseName,
        metrics: teamEditorialMetrics(row, "teamWeekStatLines"),
      };
    });
  const teamWeekRecords = buildWeeklyEditionPeriodRecordFacts({
    current: teamWeekCurrentObservations,
    historical: teamWeekHistoricalObservations,
    metricLabels: EDITORIAL_RECORD_LABELS,
  });

  const playerSeasonRecords = buildWeeklyEditionPeriodRecordFacts({
    current: currentPlayerTotals.map((row) => {
      const teamId = String(row.gshlTeamIds?.[0] ?? "");
      const team = allTeamById.get(teamId);
      const delta = playerWeekRows.find(
        (weekRow) => weekRow.playerId === row.playerId,
      );
      return {
        id: String(row._id),
        entityType: "player" as const,
        period: "season" as const,
        periodId: String(row.seasonId),
        playerId: String(row.playerId),
        playerName:
          playerById.get(String(row.playerId))?.fullName ?? "Unknown player",
        teamId,
        teamName: team?.name,
        franchiseId: team?.franchiseId,
        franchiseName: team?.franchiseName,
        metrics: editorialMetrics(row),
        deltaMetrics: delta ? editorialMetrics(delta) : {},
      };
    }),
    historical: playerTotals
      .filter(
        (row) => row.seasonId !== season._id && String(row.seasonType) === "RS",
      )
      .map((row) => {
        const teamId = String(row.gshlTeamIds?.[0] ?? "");
        const team = allTeamById.get(teamId);
        return {
          id: String(row._id),
          entityType: "player" as const,
          period: "season" as const,
          periodId: String(row.seasonId),
          playerId: String(row.playerId),
          playerName:
            playerById.get(String(row.playerId))?.fullName ?? "Unknown player",
          teamId,
          teamName: team?.name,
          franchiseId: team?.franchiseId,
          franchiseName: team?.franchiseName,
          metrics: editorialMetrics(row),
        };
      }),
    metricLabels: EDITORIAL_RECORD_LABELS,
  });
  const teamSeasonRecords = buildWeeklyEditionPeriodRecordFacts({
    current: currentTeamSeasonRows.map((row) => {
      const team = allTeamById.get(String(row.gshlTeamId));
      const delta = currentPowerByTeam.get(String(row.gshlTeamId));
      return {
        id: String(row._id),
        entityType: "team" as const,
        period: "season" as const,
        periodId: String(row.seasonId),
        teamId: String(row.gshlTeamId),
        teamName: team?.name ?? "Unknown team",
        franchiseId: team?.franchiseId,
        franchiseName: team?.franchiseName,
        metrics: teamEditorialMetrics(row, "teamSeasonStatLines"),
        deltaMetrics: delta ? teamEditorialMetrics(delta, "teamWeekStatLines") : {},
      };
    }),
    historical: teamSeasonRows
      .filter(
        (row) => row.seasonId !== season._id && String(row.seasonType) === "RS",
      )
      .map((row) => {
        const team = allTeamById.get(String(row.gshlTeamId));
        return {
          id: String(row._id),
          entityType: "team" as const,
          period: "season" as const,
          periodId: String(row.seasonId),
          teamId: String(row.gshlTeamId),
          teamName: team?.name ?? "Unknown team",
          franchiseId: team?.franchiseId,
          franchiseName: team?.franchiseName,
          metrics: teamEditorialMetrics(row, "teamSeasonStatLines"),
        };
      }),
    metricLabels: EDITORIAL_RECORD_LABELS,
  });

  const careerDeltaByPlayer = new Map<string, Record<string, number>>();
  for (const row of playerWeekRows) {
    const playerId = String(row.playerId);
    const current = careerDeltaByPlayer.get(playerId) ?? {};
    for (const stat of EDITORIAL_STAT_KEYS) {
      current[stat] = (current[stat] ?? 0) + asNumber(row[stat]);
    }
    careerDeltaByPlayer.set(playerId, current);
  }
  const careerRecords = buildWeeklyEditionCareerRecordFacts({
    snapshots: careerTotals.map((row) => {
      const playerId = String(row.playerId);
      return {
        id: `league:${playerId}`,
        entityType: "player" as const,
        period: "career" as const,
        periodId: "career",
        playerId,
        playerName: playerById.get(playerId)?.fullName ?? "Unknown player",
        metrics: editorialMetrics(row),
        deltaMetrics: careerDeltaByPlayer.get(playerId) ?? {},
      };
    }),
    metricLabels: EDITORIAL_CAREER_RECORD_LABELS,
    recordScopes: ["league"],
  });

  const achievementByFranchise = new Map<
    string,
    {
      id: string;
      teamId?: string;
      teamName: string;
      franchiseId: string;
      franchiseName: string;
      metrics: {
        all_time_wins: number;
        conference_wins: number;
        playoff_wins: number;
        playoff_appearances: number;
      };
      deltaMetrics: {
        all_time_wins: number;
        conference_wins: number;
        playoff_wins: number;
        playoff_appearances: number;
      };
    }
  >();
  const ensureAchievement = (franchiseId: string) => {
    const currentTeam = [...teamById.entries()].find(
      ([teamId]) => allTeamById.get(teamId)?.franchiseId === franchiseId,
    );
    const franchise = franchiseById.get(franchiseId);
    const existing = achievementByFranchise.get(franchiseId) ?? {
      id: franchiseId,
      teamId: currentTeam?.[0],
      teamName: currentTeam?.[1].name ?? franchise?.name ?? "Unknown team",
      franchiseId,
      franchiseName: franchise?.name ?? "Unknown team",
      metrics: {
        all_time_wins: 0,
        conference_wins: 0,
        playoff_wins: 0,
        playoff_appearances: 0,
      },
      deltaMetrics: {
        all_time_wins: 0,
        conference_wins: 0,
        playoff_wins: 0,
        playoff_appearances: 0,
      },
    };
    achievementByFranchise.set(franchiseId, existing);
    return existing;
  };
  const playoffAppearances = new Set<string>();
  const currentWeekPlayoffAppearances = new Set<string>();
  for (const matchup of allMatchups.filter((item) => item.isComplete)) {
    const homeTeam = allTeamById.get(String(matchup.homeTeamId));
    const awayTeam = allTeamById.get(String(matchup.awayTeamId));
    if (!homeTeam || !awayTeam) continue;
    const isCurrentWeek = matchup.weekId === week._id;
    const homeScore = asNumber(matchup.homeScore);
    const awayScore = asNumber(matchup.awayScore);
    const winner =
      homeScore === awayScore
        ? undefined
        : homeScore > awayScore
          ? homeTeam
          : awayTeam;
    if (winner && ["CC", "NC"].includes(String(matchup.gameType))) {
      ensureAchievement(winner.franchiseId).metrics.all_time_wins += 1;
      if (isCurrentWeek) {
        ensureAchievement(winner.franchiseId).deltaMetrics.all_time_wins += 1;
      }
    }
    if (winner && String(matchup.gameType) === "CC") {
      ensureAchievement(winner.franchiseId).metrics.conference_wins += 1;
      if (isCurrentWeek) {
        ensureAchievement(winner.franchiseId).deltaMetrics.conference_wins += 1;
      }
    }
    if (winner && ["QF", "SF", "F"].includes(String(matchup.gameType))) {
      ensureAchievement(winner.franchiseId).metrics.playoff_wins += 1;
      if (isCurrentWeek) {
        ensureAchievement(winner.franchiseId).deltaMetrics.playoff_wins += 1;
      }
    }
    if (["QF", "SF", "F"].includes(String(matchup.gameType))) {
      for (const team of [homeTeam, awayTeam]) {
        const key = `${String(matchup.seasonId)}:${team.franchiseId}`;
        playoffAppearances.add(key);
        if (isCurrentWeek) currentWeekPlayoffAppearances.add(key);
      }
    }
  }
  for (const key of playoffAppearances) {
    const [, franchiseId = ""] = key.split(":");
    if (!franchiseId) continue;
    ensureAchievement(franchiseId).metrics.playoff_appearances += 1;
    if (currentWeekPlayoffAppearances.has(key)) {
      const appearedBeforeThisWeek = allMatchups.some((matchup) => {
        if (
          !matchup.isComplete ||
          matchup.weekId === week._id ||
          String(matchup.seasonId) !== key.split(":")[0] ||
          !["QF", "SF", "F"].includes(String(matchup.gameType))
        ) {
          return false;
        }
        return [matchup.homeTeamId, matchup.awayTeamId].some(
          (teamId) =>
            allTeamById.get(String(teamId))?.franchiseId === franchiseId,
        );
      });
      if (!appearedBeforeThisWeek) {
        ensureAchievement(franchiseId).deltaMetrics.playoff_appearances += 1;
      }
    }
  }
  const achievementSnapshots = [...achievementByFranchise.values()];
  const milestones = buildWeeklyEditionMilestoneFacts(achievementSnapshots);
  const achievementRecords = buildWeeklyEditionCareerRecordFacts({
    snapshots: achievementSnapshots.map((snapshot) => ({
      id: snapshot.id,
      entityType: "team" as const,
      period: "career" as const,
      periodId: "career",
      teamId: snapshot.teamId,
      teamName: snapshot.teamName,
      franchiseId: snapshot.franchiseId,
      franchiseName: snapshot.franchiseName,
      metrics: snapshot.metrics,
      deltaMetrics: snapshot.deltaMetrics,
    })),
    metricLabels: {
      all_time_wins: "All-time wins",
      conference_wins: "Conference wins",
      playoff_wins: "Playoff wins",
      playoff_appearances: "Playoff appearances",
    },
    recordScopes: ["league"],
  });

  const awardsAreFinal = dateKey(week.endDate) >= dateKey(season.endDate);
  const coverAwardRaces =
    !nextMatchups.some((matchup) => matchup.isComplete) &&
    isLateSeasonAwardWindow(
      dateKey(week.endDate),
      weeks.map((row) => ({
        startDate: dateKey(row.startDate),
        endDate: dateKey(row.endDate),
        isPlayoffs: row.isPlayoffs,
      })),
    );
  const raceTeamAwards =
    coverAwardRaces && !awardsAreFinal
      ? calculateTeamAwards({
          seasonId: String(season._id),
          seasonLegacyId: season.legacyId,
          teamSeasonRows: currentTeamSeasonRows,
          teams,
          franchises,
          conferences,
          matchups,
          weeks,
        })
      : [];
  const racePlayerAwards =
    coverAwardRaces && !awardsAreFinal
      ? calculatePlayerTrophyAwards({
          seasonId: String(season._id),
          seasonLegacyId: season.legacyId,
          playerTotalRows: currentPlayerTotals,
        })
      : [];
  const awardCriteria: Record<
    string,
    { label: string; field: string; criteria: string }
  > = {
    rocket: {
      label: "Goals",
      field: "G",
      criteria: "GSHL team regular-season goals",
    },
    artRoss: {
      label: "Points",
      field: "P",
      criteria: "GSHL team regular-season points",
    },
    hart: {
      label: "Hart rank",
      field: "hartRk",
      criteria: "GSHL best-team award, ordered by the existing Hart ranking",
    },
    norris: {
      label: "Norris rank",
      field: "norrisRk",
      criteria:
        "GSHL team defense award, ordered by the existing Norris ranking",
    },
    vezina: {
      label: "Vezina rank",
      field: "vezinaRk",
      criteria:
        "GSHL team goaltending award, ordered by the existing Vezina ranking",
    },
    calder: {
      label: "Calder rank",
      field: "calderRk",
      criteria: "GSHL best-draft award, ordered by the existing Calder ranking",
    },
  };
  const awardName = (key: string) =>
    key
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/^./, (value) => value.toUpperCase());
  const awardFacts = [
    ...(awardsAreFinal ? playerAwards : racePlayerAwards).map((award) => ({
      id: `player:${String(award.award)}`,
      awardKey: String(award.award),
      awardName: awardName(String(award.award)),
      status: awardsAreFinal ? ("won" as const) : ("race" as const),
      leaderId: String(award.playerId),
      leaderName:
        playerById.get(String(award.playerId))?.fullName ?? "Unknown player",
      leaderType: "player" as const,
      nomineeNames: (award.nomineeIds ?? []).map(
        (id) => playerById.get(String(id))?.fullName ?? "Unknown player",
      ),
    })),
    ...(awardsAreFinal ? teamAwards : raceTeamAwards).flatMap((award) => {
      const leader =
        (award.ownerId
          ? currentTeamByOwnerId.get(String(award.ownerId))
          : undefined) ??
        ("teamId" in award && award.teamId
          ? teamById.get(String(award.teamId))
          : undefined);
      if (!leader) return [];
      return [
        {
          id: `team:${String(award.award)}`,
          awardKey: String(award.award),
          awardName: awardName(String(award.award)),
          status: awardsAreFinal ? ("won" as const) : ("race" as const),
          leaderId: leader.teamId,
          leaderName: leader.name,
          leaderType: "team" as const,
          criteria: awardCriteria[String(award.award)]?.criteria,
          contenders: [award.ownerId, ...(award.nomineeIds ?? [])].flatMap(
            (id) => {
              const team =
                currentTeamByOwnerId.get(String(id)) ??
                teamById.get(String(id));
              const stats =
                team &&
                currentTeamSeasonRows.find(
                  (row) => String(row.gshlTeamId) === team.teamId,
                );
              const definition = awardCriteria[String(award.award)];
              const value =
                stats && definition
                  ? recordNumber(stats[definition.field as keyof typeof stats])
                  : null;
              return team && value !== null && definition
                ? [
                    {
                      name: team.name,
                      metrics: [
                        {
                          key: definition.field,
                          label: definition.label,
                          value,
                        },
                      ],
                    },
                  ]
                : [];
            },
          ),
          nomineeNames: (award.nomineeIds ?? []).flatMap((id) => {
            const nominee =
              currentTeamByOwnerId.get(String(id)) ?? teamById.get(String(id));
            return nominee ? [nominee.name] : [];
          }),
        },
      ];
    }),
  ];

  return buildWeeklyEditionFactPacket({
    comparisons: weeklyStatComparisons(
      [...teamById.values()],
      currentPower.map((row) => ({
        gshlTeamId: String(row.gshlTeamId),
        stats: row,
      })),
      previousPower.map((row) => ({
        gshlTeamId: String(row.gshlTeamId),
        stats: row,
      })),
      season.categories ?? [],
    ),
    season: {
      id: String(season._id),
      name: season.name,
      year: String(season.year),
      usesLegacyTies: season.usesLegacyTies,
      endDate: dateKey(season.endDate),
      signingEndDate: dateKey(season.signingEndDate),
      draftStartAt: isoTimestamp(season.draftStartAt),
    },
    week: {
      id: String(week._id),
      number: asNumber(week.weekNum),
      label: formatWeekLabel(week, weeks),
      startDate: dateKey(week.startDate),
      endDate: dateKey(week.endDate),
    },
    teams: [...teamById.values()].map((team) => ({
      ...team,
      talentRating: teamTalentById.get(team.teamId) ?? undefined,
    })),
    matchups: matchups.map((matchup) => ({
      matchupId: String(matchup._id),
      gameType: String(matchup.gameType),
      homeTeamId: String(matchup.homeTeamId),
      homeTeamName:
        teamById.get(String(matchup.homeTeamId))?.name ?? "Unknown team",
      awayTeamId: String(matchup.awayTeamId),
      awayTeamName:
        teamById.get(String(matchup.awayTeamId))?.name ?? "Unknown team",
      homeScore: asNumber(matchup.homeScore),
      awayScore: asNumber(matchup.awayScore),
      homeRank:
        matchup.homeRank === null || matchup.homeRank === undefined
          ? undefined
          : asNumber(matchup.homeRank),
      awayRank:
        matchup.awayRank === null || matchup.awayRank === undefined
          ? undefined
          : asNumber(matchup.awayRank),
      competitiveRating:
        matchupCompetitiveness(matchup, season.categories ?? []) ?? undefined,
      winnerTeamId: undefined,
      winnerTeamName: undefined,
      loserTeamId: undefined,
      loserTeamName: undefined,
      categoryMargins: buildWeeklyEditionCategoryMargins({
        categories: season.categories ?? [],
        homeTeamName:
          teamById.get(String(matchup.homeTeamId))?.name ?? "Unknown team",
        awayTeamName:
          teamById.get(String(matchup.awayTeamId))?.name ?? "Unknown team",
        homeStats: currentPowerByTeam.get(String(matchup.homeTeamId)) ?? {},
        awayStats: currentPowerByTeam.get(String(matchup.awayTeamId)) ?? {},
      }),
    })),
    players: playerWeekRows.map((row) => {
      const player = playerById.get(String(row.playerId));
      const team = teamById.get(String(row.gshlTeamId));
      return {
        playerId: String(row.playerId),
        playerName: player?.fullName ?? "Unknown player",
        teamId: String(row.gshlTeamId),
        teamName: team?.name ?? "Unknown team",
        ...editionPlayerGrade(row),
        points: row.P,
        wins: row.W,
      };
    }),
    power: currentPower.flatMap((row) => {
      // Week N stores entering ranks; its results first appear in Week N+1.
      const next = nextPowerByTeam.get(String(row.gshlTeamId));
      if (!next || asNumber(next.powerRk) <= 0 || asNumber(row.powerRk) <= 0)
        return [];
      return [
        {
          teamId: String(row.gshlTeamId),
          teamName:
            teamById.get(String(row.gshlTeamId))?.name ?? "Unknown team",
          currentRank: next.powerRk,
          previousRank: row.powerRk,
          talentRating: teamTalentById.get(String(row.gshlTeamId)) ?? undefined,
        },
      ];
    }),
    activity,
    missedStarts,
    performances: [
      ...playerWeekPerformances,
      ...playerDayPerformances,
      ...teamWeekPerformances,
      ...teamDayPerformances,
      ...seasonPerformances,
    ],
    records: [
      ...careerRecords,
      ...achievementRecords,
      ...playerSeasonRecords,
      ...teamSeasonRecords,
      ...teamWeekRecords,
    ],
    milestones,
    awards: awardFacts,
    nextMatchups: nextMatchups.map((matchup) => ({
      homeTeamId: String(matchup.homeTeamId),
      awayTeamId: String(matchup.awayTeamId),
      startDate: nextWeek ? dateKey(nextWeek.startDate) : undefined,
      matchupId: String(matchup._id),
      gameType: String(matchup.gameType),
      homeTeamName:
        teamById.get(String(matchup.homeTeamId))?.name ?? "Unknown team",
      awayTeamName:
        teamById.get(String(matchup.awayTeamId))?.name ?? "Unknown team",
      homeRank:
        matchup.homeRank === null || matchup.homeRank === undefined
          ? undefined
          : asNumber(matchup.homeRank),
      awayRank:
        matchup.awayRank === null || matchup.awayRank === undefined
          ? undefined
          : asNumber(matchup.awayRank),
    })),
  });
}

async function generateForWeek(
  ctx: MutationCtx,
  season: Doc<"seasons">,
  week: Doc<"weeks">,
  options: GenerationOptions = {},
) {
  const today = leagueDay();
  const weekStart = toUtcTimestamp(week.startDate);
  const weekEnd = toUtcTimestamp(week.endDate);
  const weekEndDate = dateKey(week.endDate);
  if (
    weekStart === null ||
    weekEnd === null ||
    !weekEndDate ||
    weekEndDate >= today
  )
    throw new Error("The selected week has not ended");

  const facts = await buildSource(ctx, season, week);
  return publishTemplateEdition(
    ctx,
    {
      seasonId: season._id,
      weekId: week._id,
      editionKey: `week:${String(week._id)}`,
      issueType: "weekly",
      issueLabel: facts.issueLabel,
      seasonName: season.name,
      weekNum: asNumber(week.weekNum),
      startDate: weekStart,
      endDate: weekEnd,
      scheduledFor: weekEnd,
      facts,
    },
    options,
  );
}

function milestoneSchedule(season: Doc<"seasons">, finalWeek: Doc<"weeks">) {
  return buildWeeklyEditionMilestoneSchedule({
    finalWeekEnd: dateKey(finalWeek.endDate),
    signingEndDate: dateKey(season.signingEndDate),
    draftStartAt: isoTimestamp(season.draftStartAt),
  });
}

function nextChronologicalSeason(
  seasons: Doc<"seasons">[],
  season: Doc<"seasons">,
) {
  const ordered = [...seasons].sort(
    (left, right) =>
      asNumber(left.year) - asNumber(right.year) ||
      String(left._id).localeCompare(String(right._id)),
  );
  const index = ordered.findIndex((candidate) => candidate._id === season._id);
  return index >= 0 ? (ordered[index + 1] ?? season) : season;
}

// Scheduled milestones are anchored to the season that just ended. Manual
// offseason issues select the season being covered, then reuse that same anchor.
async function manualEditionAnchor(
  ctx: MutationCtx,
  seasons: Doc<"seasons">[],
  selectedSeason: Doc<"seasons">,
  selectedWeek: Doc<"weeks">,
  issueType: WeeklyEditionIssueType,
) {
  if (issueType === "weekly" || issueType === "final_recap") {
    return { season: selectedSeason, week: selectedWeek };
  }
  const previousSeason = [...seasons]
    .filter((season) => asNumber(season.year) < asNumber(selectedSeason.year))
    .sort((left, right) => asNumber(right.year) - asNumber(left.year))[0];
  if (!previousSeason) {
    throw new ConvexError(
      "The selected season has no previous season available for offseason reporting.",
    );
  }
  const weeks = await ctx.db
    .query("weeks")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", previousSeason._id))
    .collect();
  const finalWeek = [...weeks].sort(
    (left, right) => asNumber(right.weekNum) - asNumber(left.weekNum),
  )[0];
  if (!finalWeek) {
    throw new ConvexError(
      "The previous season has no final week available for offseason reporting.",
    );
  }
  return { season: previousSeason, week: finalWeek };
}

async function buildMilestoneSource(
  ctx: MutationCtx,
  season: Doc<"seasons">,
  anchorWeek: Doc<"weeks">,
  issueType: Exclude<WeeklyEditionIssueType, "weekly">,
  triggerDate: string,
) {
  const allSeasons = await ctx.db.query("seasons").collect();
  const analysisSeason = nextChronologicalSeason(allSeasons, season);
  const [
    teams,
    sourceTeams,
    franchises,
    conferences,
    players,
    contracts,
    draftPicks,
    weeks,
    teamWeekRows,
    seasonMatchups,
    finalPlayerRows,
  ] = await Promise.all([
    ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", analysisSeason._id))
      .collect(),
    ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db.query("franchises").collect(),
    ctx.db.query("conferences").collect(),
    ctx.db.query("players").collect(),
    ctx.db.query("contracts").collect(),
    ctx.db
      .query("draftPicks")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", analysisSeason._id))
      .collect(),
    ctx.db
      .query("weeks")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ctx.db
      .query("teamWeekStatLines")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    issueType === "final_recap"
      ? ctx.db
          .query("matchups")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
          .collect()
      : [],
    ctx.db
      .query("playerWeekStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", anchorWeek._id))
      .collect(),
  ]);
  if (teams.length === 0) throw new Error("Season teams are not available");
  if (
    issueType === "final_recap" &&
    (seasonMatchups.length === 0 ||
      seasonMatchups.some((matchup) => !matchup.isComplete))
  ) {
    throw new Error("The final week is not complete");
  }
  if (issueType === "pre_draft" && draftPicks.length === 0) {
    throw new Error("Draft picks are not available");
  }
  if (
    issueType === "preseason" &&
    (draftPicks.length === 0 || draftPicks.some((pick) => !pick.playerId))
  ) {
    throw new ConvexError(
      `The ${analysisSeason.name} draft is not complete. Choose a pre-draft issue until all picks are recorded.`,
    );
  }

  const franchiseById = new Map(
    franchises.map((franchise) => [String(franchise._id), franchise]),
  );
  const conferenceById = new Map(
    conferences.map((conference) => [String(conference._id), conference]),
  );
  const teamById = new Map(
    teams.map((team) => {
      const franchise = franchiseById.get(String(team.franchiseId));
      const conference = conferenceById.get(String(team.confId));
      return [
        String(team._id),
        {
          teamId: String(team._id),
          name: franchise?.name ?? "Unknown team",
          abbr: franchise?.abbr ?? "GSHL",
          logoUrl: franchise?.logoUrl ?? undefined,
          conferenceId: String(team.confId),
          conferenceName: conference?.name,
          conferenceLogoUrl: conference?.logoUrl ?? undefined,
          beatWriter: franchise?.beatWriter ?? undefined,
          leadReporter: conference?.leadReporter ?? undefined,
          ownerId: String(franchise?.ownerId ?? ""),
        },
      ];
    }),
  );
  const sourceTeamById = new Map(
    sourceTeams.map((team) => {
      const franchise = franchiseById.get(String(team.franchiseId));
      const conference = conferenceById.get(String(team.confId));
      return [
        String(team._id),
        {
          teamId: String(team._id),
          name: franchise?.name ?? "Unknown team",
          abbr: franchise?.abbr ?? "GSHL",
          logoUrl: franchise?.logoUrl ?? undefined,
          conferenceId: String(team.confId),
          conferenceName: conference?.name,
          conferenceLogoUrl: conference?.logoUrl ?? undefined,
          beatWriter: franchise?.beatWriter ?? undefined,
          leadReporter: conference?.leadReporter ?? undefined,
          ownerId: String(franchise?.ownerId ?? ""),
        },
      ];
    }),
  );
  const teamByOwnerId = new Map(
    [...teamById.values()].map((team) => [team.ownerId, team]),
  );
  const playerById = new Map(
    players.map((player) => [String(player._id), player]),
  );
  const weekNumById = new Map(
    weeks.map((week) => [String(week._id), asNumber(week.weekNum)]),
  );
  const latestPowerByTeam = new Map();
  teamWeekRows.forEach((row) => {
    const key = String(row.gshlTeamId);
    const previous = latestPowerByTeam.get(key);
    if (
      !previous ||
      (weekNumById.get(String(row.weekId)) ?? 0) >
        (weekNumById.get(String(previous.weekId)) ?? 0)
    ) {
      latestPowerByTeam.set(key, row);
    }
  });

  const seasonEnd = dateKey(season.endDate);
  const signingEnd = dateKey(analysisSeason.signingEndDate);
  const contractSeasons = allSeasons.map((candidate) => ({
    id: String(candidate._id),
    year: candidate.year,
    startDate: candidate.startDate,
    endDate: candidate.endDate,
  }));
  const completedContractSeason = {
    id: String(season._id),
    year: season.year,
    startDate: season.startDate,
    endDate: season.endDate,
  };
  const analysisContractSeason = {
    id: String(analysisSeason._id),
    year: analysisSeason.year,
    startDate: analysisSeason.startDate,
    endDate: analysisSeason.endDate,
  };
  const teamContracts = contracts.filter((contract) =>
    teamByOwnerId.has(String(contract.ownerId)),
  );
  const snapshotContracts = teamContracts.filter((contract) => {
    const signingDate = dateKey(contract.signingDate);
    return !signingDate || signingDate <= triggerDate;
  });
  const relevantContracts = snapshotContracts.filter((contract) =>
    weeklyEditionContractAffectsSeason(
      contract,
      analysisContractSeason,
      contractSeasons,
    ),
  );
  const expiringRows = snapshotContracts.filter(
    (contract) =>
      isWeeklyEditionPlayingContract(contract) &&
      weeklyEditionContractAffectsSeason(
        contract,
        completedContractSeason,
        contractSeasons,
      ) &&
      !weeklyEditionContractAffectsSeason(
        contract,
        analysisContractSeason,
        contractSeasons,
      ),
  );
  const recentRows = snapshotContracts.filter((contract) => {
    const signingDate = dateKey(contract.signingDate);
    return (
      isWeeklyEditionPlayingContract(contract) &&
      weeklyEditionContractAffectsSeason(
        contract,
        analysisContractSeason,
        contractSeasons,
      ) &&
      signingDate > seasonEnd &&
      signingDate <= triggerDate
    );
  });
  const contractFact = (contract: Doc<"contracts">) => {
    const player = playerById.get(String(contract.playerId));
    const salary = asNumber(contract.capHit ?? contract.contractSalary);
    const signingStatus = String(contract.signingStatus ?? "").trim();
    const expiryStatus = String(contract.expiryStatus ?? "").trim();
    const normalizedExpiryStatus = expiryStatus.toUpperCase();
    const updatedSalary = asNumber(player?.salary) || salary;
    const canBeReSigned = normalizedExpiryStatus === "RFA";
    return {
      contractId: String(contract._id),
      playerName: player?.fullName ?? "Unknown player",
      teamName:
        teamByOwnerId.get(String(contract.ownerId))?.name ?? "Unknown team",
      salary,
      signingStatus,
      expiryStatus,
      expiryDate: dateKey(contract.expiryDate),
      updatedSalary,
      signedAt: dateKey(contract.signingDate),
      canBeReSigned,
      requiredReSigningSalary: canBeReSigned
        ? Math.round(updatedSalary * 1.15)
        : undefined,
      returnsToDraft: normalizedExpiryStatus === "UFA",
      playerRating:
        asNumber(player?.overallRating ?? player?.seasonRating) || undefined,
    };
  };
  const draftBoundPlayerIds = new Set(
    expiringRows
      .filter(
        (contract) =>
          String(contract.expiryStatus ?? "")
            .trim()
            .toUpperCase() === "UFA",
      )
      .map((contract) => String(contract.playerId)),
  );
  const summerUfas = isWeeklyEditionSummerUfaPoolAvailable(
    triggerDate,
    signingEnd,
  )
    ? players
        .filter((player) => {
          const playerId = String(player._id);
          return (
            player.isActive &&
            player.isSignable &&
            asNumber(player.salary) > 0 &&
            !draftBoundPlayerIds.has(playerId) &&
            !relevantContracts.some(
              (contract) =>
                String(contract.playerId) === playerId &&
                isWeeklyEditionPlayingContract(contract),
            )
          );
        })
        .map((player) => {
          const updatedSalary = asNumber(player.salary);
          return {
            playerId: String(player._id),
            playerName: player.fullName,
            previousTeamName: player.ownerId
              ? teamByOwnerId.get(String(player.ownerId))?.name
              : undefined,
            updatedSalary,
            requiredUfaSalary: Math.round(updatedSalary * 1.25),
            rosterTalent:
              asNumber(player.overallRating ?? player.seasonRating) ||
              undefined,
          };
        })
        .sort(
          (left, right) =>
            (right.rosterTalent ?? 0) - (left.rosterTalent ?? 0) ||
            right.requiredUfaSalary - left.requiredUfaSalary ||
            left.playerName.localeCompare(right.playerName),
        )
        .slice(0, 24)
    : [];
  const buyoutCharges = relevantContracts
    .filter(
      (contract) =>
        String(contract.expiryStatus ?? "")
          .trim()
          .toUpperCase() === "BUYOUT",
    )
    .map((contract) => ({
      contractId: String(contract._id),
      playerName:
        playerById.get(String(contract.playerId))?.fullName ?? "Unknown player",
      teamName:
        teamByOwnerId.get(String(contract.ownerId))?.name ?? "Unknown team",
      capHit: asNumber(contract.capHit ?? contract.contractSalary),
      capHitEndDate: dateKey(contract.capHitEndDate ?? contract.expiryDate),
    }));
  const draftFacts = draftPicks.map((pick) => ({
    pickId: String(pick._id),
    teamName: teamById.get(String(pick.gshlTeamId))?.name ?? "Unknown team",
    round: asNumber(pick.round),
    pick:
      pick.pick === null || pick.pick === undefined
        ? undefined
        : asNumber(pick.pick),
    selectedPlayerName:
      issueType === "preseason" && pick.playerId
        ? playerById.get(String(pick.playerId))?.fullName
        : undefined,
    selectedPlayerRating:
      issueType === "preseason" && pick.playerId
        ? asNumber(
            playerById.get(String(pick.playerId))?.overallRating ??
              playerById.get(String(pick.playerId))?.seasonRating,
          ) || undefined
        : undefined,
  }));
  const outlookInputs = [...teamById.values()].map((team) => {
    const rosterPlayerIds = new Set(
      relevantContracts
        .filter(
          (contract) =>
            String(contract.ownerId) === team.ownerId &&
            isWeeklyEditionPlayingContract(contract),
        )
        .map((contract) => String(contract.playerId)),
    );
    if (issueType === "preseason") {
      draftPicks
        .filter(
          (pick) =>
            String(pick.gshlTeamId) === team.teamId && Boolean(pick.playerId),
        )
        .forEach((pick) => rosterPlayerIds.add(String(pick.playerId)));
    }
    const roster = [...rosterPlayerIds]
      .map((playerId) => playerById.get(playerId))
      .filter((player) => player !== undefined);
    const ownerContracts = relevantContracts.filter(
      (contract) => String(contract.ownerId) === team.ownerId,
    );
    const playingOwnerContracts = ownerContracts.filter(
      isWeeklyEditionPlayingContract,
    );
    const committedSalary = ownerContracts.reduce(
      (total, contract) =>
        total + asNumber(contract.capHit ?? contract.contractSalary),
      0,
    );
    const teamDraftPicks = draftPicks.filter(
      (pick) => String(pick.gshlTeamId) === team.teamId,
    );
    return {
      teamId: team.teamId,
      teamName: team.name,
      capSpace: 25_000_000 - committedSalary,
      committedSalary,
      rosterSize: roster.length,
      rosterTalent: calculateDraftRosterTalentPoints(roster),
      expiringCount: expiringRows.filter(
        (contract) => String(contract.ownerId) === team.ownerId,
      ).length,
      draftPickCount: teamDraftPicks.length,
      firstRoundPickCount: teamDraftPicks.filter(
        (pick) => asNumber(pick.round) === 1,
      ).length,
      draftSelectionsConsumed: playingOwnerContracts.length,
    };
  });
  const outlookScores = rosterTalentScores(
    outlookInputs.map((team) => team.rosterTalent),
  );
  const teamOutlooks = outlookInputs.map((team, i) => ({
    ...team,
    rosterTalent: outlookScores[i]!.talentRating,
  }));
  const teamWeekByTeamAndWeek = new Map(
    teamWeekRows.map((row) => [
      `${String(row.gshlTeamId)}:${String(row.weekId)}`,
      row,
    ]),
  );
  const recapMatchups =
    issueType === "final_recap"
      ? [
          ...seasonMatchups
            .filter(
              (matchup) =>
                matchup.isComplete &&
                ["F", "SF", "QF"].includes(String(matchup.gameType)),
            )
            .sort(
              (left, right) =>
                (weekNumById.get(String(left.weekId)) ?? 0) -
                  (weekNumById.get(String(right.weekId)) ?? 0) ||
                String(left._id).localeCompare(String(right._id)),
            ),
          ...seasonMatchups
            .filter(
              (matchup) =>
                matchup.isComplete &&
                ["CC", "NC"].includes(String(matchup.gameType)),
            )
            .sort(
              (left, right) =>
                matchupImportance(right.gameType) -
                  matchupImportance(left.gameType) ||
                (matchupCompetitiveness(right, season.categories ?? []) ?? 0) -
                  (matchupCompetitiveness(left, season.categories ?? []) ?? 0),
            )
            .slice(0, 18),
        ]
      : [];
  const finalEditorialCandidates =
    issueType === "final_recap"
      ? (await buildSource(ctx, season, anchorWeek)).editorialCandidates
      : [];
  const gmRankings =
    issueType === "preseason"
      ? await buildOwnerRankingFacts(
          ctx,
          allSeasons.filter(
            (candidate) => asNumber(candidate.year) <= asNumber(season.year),
          ),
          franchises,
          conferences,
        )
      : [];

  return buildMilestoneEditionFactPacket({
    issueType,
    issueLabel:
      milestoneSchedule(analysisSeason, anchorWeek).find(
        (item) => item.issueType === issueType,
      )?.issueLabel ?? issueType,
    triggerDate,
    analysisSeason: {
      id: String(analysisSeason._id),
      name: analysisSeason.name,
      signingEndDate: signingEnd,
      draftStartAt: isoTimestamp(analysisSeason.draftStartAt),
    },
    season: {
      id: String(season._id),
      name: season.name,
      year: String(season.year),
      usesLegacyTies: season.usesLegacyTies,
      endDate: seasonEnd,
      signingEndDate: signingEnd,
      draftStartAt: isoTimestamp(analysisSeason.draftStartAt),
    },
    week: {
      id: String(anchorWeek._id),
      number: asNumber(anchorWeek.weekNum),
      startDate: dateKey(anchorWeek.startDate),
      endDate: dateKey(anchorWeek.endDate),
    },
    teams: [...teamById.values()].map(({ ownerId: _ownerId, ...team }) => team),
    matchups:
      issueType === "final_recap"
        ? recapMatchups.map((matchup) => ({
            matchupId: String(matchup._id),
            gameType: String(matchup.gameType),
            homeTeamId: String(matchup.homeTeamId),
            homeTeamName:
              sourceTeamById.get(String(matchup.homeTeamId))?.name ??
              "Unknown team",
            awayTeamId: String(matchup.awayTeamId),
            awayTeamName:
              sourceTeamById.get(String(matchup.awayTeamId))?.name ??
              "Unknown team",
            homeScore: asNumber(matchup.homeScore),
            awayScore: asNumber(matchup.awayScore),
            homeRank: asNumber(matchup.homeRank),
            awayRank: asNumber(matchup.awayRank),
            competitiveRating:
              matchupCompetitiveness(matchup, season.categories ?? []) ??
              undefined,
            winnerTeamId: undefined,
            winnerTeamName: undefined,
            loserTeamId: undefined,
            loserTeamName: undefined,
            categoryMargins: buildWeeklyEditionCategoryMargins({
              categories: season.categories ?? [],
              homeTeamName:
                sourceTeamById.get(String(matchup.homeTeamId))?.name ??
                "Unknown team",
              awayTeamName:
                sourceTeamById.get(String(matchup.awayTeamId))?.name ??
                "Unknown team",
              homeStats:
                teamWeekByTeamAndWeek.get(
                  `${String(matchup.homeTeamId)}:${String(matchup.weekId)}`,
                ) ?? {},
              awayStats:
                teamWeekByTeamAndWeek.get(
                  `${String(matchup.awayTeamId)}:${String(matchup.weekId)}`,
                ) ?? {},
            }),
          }))
        : [],
    stars:
      issueType === "final_recap"
        ? finalPlayerRows.map((row) => ({
            playerId: String(row.playerId),
            playerName:
              playerById.get(String(row.playerId))?.fullName ??
              "Unknown player",
            teamId: String(row.gshlTeamId),
            teamName:
              sourceTeamById.get(String(row.gshlTeamId))?.name ??
              "Unknown team",
            ...editionPlayerGrade(row),
            points: row.P,
            wins: row.W,
          }))
        : [],
    power: [...latestPowerByTeam.entries()].map(([teamId, row]) => ({
      teamId,
      teamName: sourceTeamById.get(teamId)?.name ?? "Unknown team",
      currentRank: row.powerRk,
      previousRank: row.powerRk,
      talentRating: weeklyTalent(row),
    })),
    teamOutlooks,
    expiringContracts: expiringRows.map(contractFact),
    recentSignings: recentRows.map(contractFact),
    signedPlayers: relevantContracts
      .filter(isWeeklyEditionPlayingContract)
      .map(contractFact),
    summerUfas,
    buyoutCharges,
    gmRankings,
    draftPicks: draftFacts,
    editorialCandidates: finalEditorialCandidates,
  });
}

async function generateMilestoneForSeason(
  ctx: MutationCtx,
  season: Doc<"seasons">,
  anchorWeek: Doc<"weeks">,
  issueType: Exclude<WeeklyEditionIssueType, "weekly">,
  scheduledFor: string,
  options: GenerationOptions = {},
) {
  const facts = await buildMilestoneSource(
    ctx,
    season,
    anchorWeek,
    issueType,
    scheduledFor,
  );
  const scheduledForTimestamp = toUtcTimestamp(scheduledFor);
  const anchorStart = toUtcTimestamp(anchorWeek.startDate);
  const anchorEnd = toUtcTimestamp(anchorWeek.endDate);
  return publishTemplateEdition(
    ctx,
    {
      seasonId: season._id,
      weekId: anchorWeek._id,
      editionKey: `milestone:${issueType}`,
      issueType,
      issueLabel: facts.issueLabel,
      seasonName: season.name,
      weekNum: asNumber(anchorWeek.weekNum),
      startDate: anchorStart,
      endDate: anchorEnd,
      scheduledFor: scheduledForTimestamp,
      facts,
    },
    options,
  );
}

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

async function enrichNewsroomResearch(
  ctx: MutationCtx,
  packet: WeeklyEditionFactPacket,
  seasons: Doc<"seasons">[],
): Promise<WeeklyEditionFactPacket> {
  const analysisSeasonId =
    packet.milestone?.analysisSeasonId ?? packet.season.id;
  const analysisSeason = seasons.find(
    (season) => String(season._id) === analysisSeasonId,
  );
  if (!analysisSeason) throw new Error("Research season not found");
  const asOf = packet.milestone?.triggerDate ?? packet.week.endDate;
  // Recap context must not use the very result it is explaining to rank owners.
  const ownerRankingsAsOf =
    packet.issueType === "weekly" || packet.issueType === "final_recap"
      ? dateKey(Date.parse(packet.week.startDate) - 86400000)
      : asOf;
  const [teams, franchises, owners, weeks, editions, seasonResults] =
    await Promise.all([
      ctx.db
        .query("teams")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", analysisSeason._id))
        .collect(),
      ctx.db.query("franchises").collect(),
      ctx.db.query("owners").collect(),
      ctx.db
        .query("weeks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", analysisSeason._id))
        .collect(),
      ctx.db
        .query("weeklyEditions")
        .withIndex("by_status_publishedAt", (q) => q.eq("status", "published"))
        .order("desc")
        .take(20),
      ctx.db
        .query("matchups")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", analysisSeason._id))
        .collect(),
    ]);
  const franchiseById = new Map(
    franchises.map((row) => [String(row._id), row]),
  );
  const ownerById = new Map(owners.map((row) => [String(row._id), row]));
  const ownerRankings =
    packet.issueType === "preseason" && packet.milestone?.gmRankings?.length
      ? packet.milestone.gmRankings
      : await buildOwnerRankingFacts(
          ctx,
          seasons.filter(
            (season) => asNumber(season.year) <= asNumber(analysisSeason.year),
          ),
          franchises,
          await ctx.db.query("conferences").collect(),
          ownerRankingsAsOf,
        );
  const currentOwnerIds = new Set(
    teams.map((team) =>
      String(franchiseById.get(String(team.franchiseId))?.ownerId ?? ""),
    ),
  );
  const ownerTeams = (
    await Promise.all(
      franchises
        .filter((franchise) => currentOwnerIds.has(String(franchise.ownerId)))
        .map((franchise) =>
          ctx.db
            .query("teams")
            .withIndex("by_franchiseId", (q) =>
              q.eq("franchiseId", franchise._id),
            )
            .collect(),
        ),
    )
  ).flat();
  const seasonFacts = seasons
    .filter((season) => asNumber(season.year) <= asNumber(analysisSeason.year))
    .map((season) => ({
      id: String(season._id),
      name: season.name,
      year: asNumber(season.year),
    }));
  const ownerFacts = teams.flatMap((team) => {
    const franchise = franchiseById.get(String(team.franchiseId));
    const owner = ownerById.get(String(franchise?.ownerId ?? ""));
    if (!owner || !franchise) return [];
    const participation = new Set(
      ownerTeams
        .filter(
          (entry) =>
            franchiseById.get(String(entry.franchiseId))?.ownerId === owner._id,
        )
        .map((entry) => String(entry.seasonId)),
    );
    return [
      {
        ownerId: String(owner._id),
        name: owner.nickName?.trim().length
          ? owner.nickName.trim()
          : `${owner.firstName} ${owner.lastName}`.trim(),
        teamId: String(team._id),
        teamName: franchise.name,
        ...ownerParticipation(seasonFacts, participation, analysisSeasonId),
        ranking: ownerRankings.find(
          (ranking) => ranking.ownerId === String(owner._id),
        ),
      },
    ];
  });
  const upcomingWeeks = [...weeks]
    .filter((week) => dateKey(week.startDate) > asOf)
    .sort((a, b) => asNumber(a.weekNum) - asNumber(b.weekNum))
    .slice(0, 2);
  const upcoming = (
    await Promise.all(
      upcomingWeeks.map(async (week) => {
        const matchups = await ctx.db
          .query("matchups")
          .withIndex("by_weekId", (q) => q.eq("weekId", week._id))
          .collect();
        return matchups
          .filter((row) => row.gameType !== "LT")
          .flatMap((row) => {
            const home = ownerFacts.find(
              (owner) => owner.teamId === String(row.homeTeamId),
            );
            const away = ownerFacts.find(
              (owner) => owner.teamId === String(row.awayTeamId),
            );
            if (!home || !away) return [];
            return [
              {
                matchupId: String(row._id),
                homeTeamId: home.teamId,
                awayTeamId: away.teamId,
                homeTeamName: home.teamName,
                awayTeamName: away.teamName,
                gameType: String(row.gameType),
                startDate: dateKey(week.startDate),
              },
            ];
          });
      }),
    )
  ).flat();
  const research: NonNullable<WeeklyEditionFactPacket["research"]> = {
    asOf,
    ownerRankingsAsOf,
    analysisSeasonId,
    coverage: [
      "Owner participation across stored franchises and seasons",
      `Owner Ladder career rankings through ${ownerRankingsAsOf}, with notable matchup comparisons among this season's owners`,
      "Next two scheduled weeks",
      "Daily and weekly performance candidates",
      "Contracts, cap and draft evidence where included by issue type",
      "Recent published headlines",
    ],
    limitations: [
      "Participation describes stored teams; missing records do not prove a debut or explain an absence.",
      "Owner associations use the stored franchise owner; ownership transfers without historical attribution cannot be reconstructed.",
      "Historical editions can contain current roster ratings or later-updated season aggregates. Do not describe those as contemporaneous or infer historical records from them.",
      "All-time records require an explicitly complete historical baseline; a maximum within the supplied sample is not an all-time record.",
      ...(ownerFacts.some((owner) => !owner.ranking)
        ? ["GM Ladder rankings are unavailable for some owners in this issue."]
        : []),
    ],
    owners: ownerFacts,
    recentCoverage: editions
      .filter(
        (edition) =>
          dateKey(edition.scheduledFor) < asOf &&
          dateKey(edition.publishedAt) <= asOf,
      )
      .slice(0, 6)
      .map((edition) => {
        const content = edition.content as WeeklyEditionContent;
        const priorFacts = edition.facts as WeeklyEditionFactPacket;
        const usedCandidateIds = new Set(
          priorFacts.research?.assignments?.flatMap((assignment) => [
            assignment.leadCandidateId,
            ...assignment.supportingCandidateIds,
          ]) ?? [],
        );
        return {
          editionId: String(edition._id),
          evidenceHashes: (priorFacts.editorialCandidates ?? [])
            .filter((candidate) => usedCandidateIds.has(candidate.id))
            .map(hashWeeklyEditionSource),
          headline: content.headline,
          headlines: content.sections
            .filter(
              (section) => !edition.inactiveSectionIds?.includes(section.id),
            )
            .map((section) => section.headline),
        };
      }),
  };
  const completedWeek = [...weeks]
    .filter(
      (week) =>
        dateKey(week.endDate) &&
        dateKey(week.endDate) <= asOf &&
        seasonResults.some(
          (result) =>
            result.weekId === week._id &&
            result.isComplete &&
            result.gameType !== "LT",
        ),
    )
    .sort((a, b) => dateKey(b.endDate).localeCompare(dateKey(a.endDate)))[0];
  const comparisonRows = completedWeek
    ? await ctx.db
        .query("teamWeekStatLines")
        .withIndex("by_weekId", (q) => q.eq("weekId", completedWeek._id))
        .collect()
    : [];
  // Today's roster projections cannot establish a historical preseason outlook.
  const preseasonRows =
    !completedWeek &&
    packet.issueType === "preseason" &&
    Math.abs(Date.now() - Date.parse(asOf)) <= 7 * 86400000
      ? await preseasonPower(ctx, analysisSeason._id)
      : [];
  const scoutingRows = completedWeek
    ? comparisonRows
        .filter((row) =>
          seasonResults.some(
            (result) =>
              result.weekId === completedWeek._id &&
              result.isComplete &&
              (result.homeTeamId === row.gshlTeamId ||
                result.awayTeamId === row.gshlTeamId),
          ),
        )
        .map((row) => ({ gshlTeamId: String(row.gshlTeamId), stats: row }))
    : preseasonRows.map((row) => ({
        gshlTeamId: row.teamId,
        stats: row.projectedWeeklyStats,
        rosterSize: row.rosterSize,
        goalieQualification: row.goalieQualification,
      }));
  const enriched = {
    ...packet,
    research,
    matchups: packet.matchups.map((matchup) => ({
      ...matchup,
      ownerRankingComparison: buildOwnerRankingMatchupComparison({
        owners: ownerFacts,
        homeTeamId: matchup.homeTeamId,
        awayTeamId: matchup.awayTeamId,
        asOf: ownerRankingsAsOf,
      }),
    })),
    nextMatchups: (upcoming.length ? upcoming : packet.nextMatchups).map(
      (matchup) => ({
        ...matchup,
        ownerRankingComparison:
          matchup.homeTeamId && matchup.awayTeamId
            ? buildOwnerRankingMatchupComparison({
                owners: ownerFacts,
                homeTeamId: matchup.homeTeamId,
                awayTeamId: matchup.awayTeamId,
                asOf: ownerRankingsAsOf,
              })
            : undefined,
        categoryComparison:
          scoutingRows.length && matchup.homeTeamId && matchup.awayTeamId
            ? buildMatchupCategoryComparison({
                ...matchup,
                homeTeamId: matchup.homeTeamId,
                awayTeamId: matchup.awayTeamId,
                basis: completedWeek
                  ? "completed_week"
                  : "preseason_projection",
                startDate: completedWeek
                  ? dateKey(completedWeek.startDate)
                  : asOf,
                endDate: completedWeek ? dateKey(completedWeek.endDate) : asOf,
                rows: scoutingRows,
              })
            : undefined,
      }),
    ),
  };
  const resultEvidence = teamResultEvidence(
    ownerFacts.map((owner) => ({ teamId: owner.teamId, name: owner.teamName })),
    seasonResults.flatMap((row) => {
      const week = weeks.find((week) => week._id === row.weekId);
      if (
        !week ||
        !dateKey(week.endDate) ||
        dateKey(week.endDate) > asOf ||
        !row.isComplete ||
        ["QF", "SF", "F", "LT"].includes(String(row.gameType)) ||
        row.homeScore == null ||
        row.awayScore == null ||
        !Number.isFinite(row.homeScore) ||
        !Number.isFinite(row.awayScore)
      )
        return [];
      return [
        {
          id: String(row._id),
          weekNumber: asNumber(week.weekNum),
          homeTeamId: String(row.homeTeamId),
          awayTeamId: String(row.awayTeamId),
          homeScore: Number(row.homeScore),
          awayScore: Number(row.awayScore),
        },
      ];
    }),
    analysisSeason.usesLegacyTies,
  );
  return {
    ...enriched,
    editorialCandidates: selectResearchEvidence([
      ...packet.editorialCandidates.map((candidate) => {
        const comparison = enriched.matchups.find(
          (matchup) => candidate.id === `matchup:${matchup.matchupId}`,
        )?.ownerRankingComparison;
        return comparison
          ? {
              ...candidate,
              summary: `${candidate.summary} Optional owner-ranking storyline context: ${JSON.stringify(comparison)}`,
            }
          : candidate;
      }),
      ...researchCandidates(enriched, research),
      ...resultEvidence,
    ]),
  };
}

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
      weekNum: asNumber(week.weekNum),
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

async function writeNewsroomEdition(
  ctx: ActionCtx,
  args: {
    seasonId: Id<"seasons">;
    weekId: Id<"weeks">;
    issueType: WeeklyEditionIssueType;
    articleCount?: WeeklyEditionArticleCount;
    model?: string;
  },
  editedBy?: Id<"authUsers">,
): Promise<{
  state: "inserted" | "updated";
  model: string;
  articleCount: WeeklyEditionArticleCount;
  edition: WeeklyEdition;
}> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OpenAI is not configured. Add OPENAI_API_KEY to this Convex deployment.",
    );
  }

  const articleCount =
    args.articleCount ?? DEFAULT_WEEKLY_EDITION_ARTICLE_COUNT;
  const model = newsroomModel(args.model);
  console.info("Newsroom edition model", {
    trigger: editedBy ? "manual" : "automatic",
    requestedModel: args.model ?? null,
    resolvedModel: model,
  });
  const deadlineAt = Date.now() + 8 * 60_000;
  const prepared = await ctx.runMutation(
    internal.weeklyEditions.prepareAiGeneration,
    {
      seasonId: args.seasonId,
      weekId: args.weekId,
      issueType: args.issueType,
      ...(editedBy ? { seasonSelection: "edition" as const } : {}),
    },
  );
  const packet = prepared.facts;
  const injuryContext = isCurrentInjuryEdition(packet, Date.now())
    ? await ctx.runQuery(internal.weeklyEditions.readEditionInjuries, {
        seasonId: (packet.milestone?.analysisSeasonId ??
          packet.season.id) as Id<"seasons">,
        owners: (packet.research?.owners ?? []).map(
          ({ ownerId, teamId, teamName }) => ({
            ownerId,
            teamId,
            teamName,
          }),
        ),
        excludedEditionId: prepared.existingEditionId,
      })
    : null;
  const facts = await addEditionInjuryReporting(
    await enrichWeeklyEditionRecords(ctx, prepared.facts),
    injuryContext,
  );
  const scoutPrompt = buildWeeklyEditionStoryScoutPrompt(facts, articleCount);
  let pitchRaw = await requestNewsroomJson({
    apiKey,
    deadlineAt,
    failureLabel: "run the newsroom pitch meeting",
    request: buildWeeklyEditionPitchOpenAiRequest({
      model,
      prompt: scoutPrompt,
    }),
  });
  let assignments: ReturnType<typeof selectWeeklyEditionStoryAssignments>;
  try {
    assignments = selectWeeklyEditionStoryAssignments(
      facts,
      parseWeeklyEditionStorySubmissions(pitchRaw),
      articleCount,
    );
  } catch (error) {
    const correctionPrompt = [
      scoutPrompt,
      "",
      "PITCH_REVISION_REQUIRED: The pitch desk response failed validation.",
      `Return every supplied writer exactly once, keep each pitch inside that writer's beat, use only exact STORY_LEDGER candidate IDs, and provide enough distinct eligible leads for ${articleCount} different writers.`,
      `VALIDATION_ERROR=${error instanceof Error ? error.message : "Invalid pitch response"}`,
      `REJECTED_PITCHES=${pitchRaw}`,
    ].join("\n");
    pitchRaw = await requestNewsroomJson({
      apiKey,
      deadlineAt,
      failureLabel: "correct the newsroom pitches",
      request: buildWeeklyEditionPitchOpenAiRequest({
        model,
        prompt: correctionPrompt,
      }),
    });
    assignments = selectWeeklyEditionStoryAssignments(
      facts,
      parseWeeklyEditionStorySubmissions(pitchRaw),
      articleCount,
    );
  }
  const prompt = buildWeeklyEditionChatGptPrompt(
    facts,
    assignments,
    articleCount,
  );
  let raw = await requestNewsroomJson({
    apiKey,
    deadlineAt,
    failureLabel: "write the newsletter",
    request: buildWeeklyEditionOpenAiRequest({
      model,
      prompt,
      articleCount,
    }),
  });
  let validation = validateWeeklyEditionImport(raw, facts);
  let validationErrors: string[] = [];
  for (let revision = 0; revision <= 2; revision++) {
    validation = validateWeeklyEditionImport(raw, facts);
    validationErrors =
      validation.valid && validation.content
        ? validateWeeklyEditionStoryAssignments(
            validation.content,
            assignments,
            facts,
          )
        : validation.errors;
    let review:
      | ReturnType<typeof parseWeeklyEditionEditorialReview>
      | undefined;
    if (
      validation.valid &&
      validation.content &&
      validationErrors.length === 0
    ) {
      review = parseWeeklyEditionEditorialReview(
        await requestNewsroomJson({
          apiKey,
          deadlineAt,
          failureLabel: "review the newsletter",
          request: buildWeeklyEditionReviewRequest({
            model,
            facts,
            content: validation.content,
          }),
        }),
        validation.content,
      );
      if (review.errors.length) {
        review = applyWeeklyEditionReviewVerdicts(
          await requestNewsroomJson({
            apiKey,
            deadlineAt,
            failureLabel: "verify the editorial objections",
            request: buildWeeklyEditionReviewVerdictRequest({
              model,
              facts,
              content: validation.content,
              review,
            }),
          }),
          review,
        );
      }
      validationErrors = review.errors;
    }
    if (validation.valid && validationErrors.length === 0) break;
    if (revision === 2) break;

    const priorContent = validation.content;
    if (review?.replacementArticleIds.length) {
      const replacements = new Set(review.replacementArticleIds);
      const retainedAssignments = assignments.filter(
        (assignment) => !replacements.has(assignment.id),
      );
      const excludedLeadCandidateIds = [
        ...new Set(
          assignments.flatMap((assignment) =>
            replacements.has(assignment.id)
              ? [assignment.leadCandidateId]
              : [
                  assignment.leadCandidateId,
                  ...assignment.supportingCandidateIds,
                ],
          ),
        ),
      ];
      const replacementPitches = await requestNewsroomJson({
        apiKey,
        deadlineAt,
        failureLabel: "find distinct replacement stories",
        request: buildWeeklyEditionPitchOpenAiRequest({
          model,
          prompt: [
            scoutPrompt,
            "STORY_REASSIGNMENT_REQUIRED: The copy editor found stories that need different subjects, not cosmetic rewrites.",
            "Keep the retained assignments. Find materially distinct developments in the remaining evidence for the replacement slots. Never merely rephrase a rejected angle or repeat a retained story's central facts. Return every supplied writer exactly once; retained writers can submit zero pitches. Replacement writers must stay within their beats and cannot use any excluded candidate as a lead.",
            `REPLACEMENT_ARTICLE_IDS=${JSON.stringify(review.replacementArticleIds)}`,
            `RETAINED_ASSIGNMENTS=${JSON.stringify(retainedAssignments)}`,
            `EXCLUDED_LEAD_CANDIDATE_IDS=${JSON.stringify(excludedLeadCandidateIds)}`,
            `EDITORIAL_ERRORS=${JSON.stringify(validationErrors)}`,
            `REJECTED_DRAFT=${raw}`,
          ].join("\n"),
        }),
      });
      assignments = selectWeeklyEditionStoryAssignments(
        facts,
        parseWeeklyEditionStorySubmissions(replacementPitches),
        articleCount,
        { retainedAssignments, excludedLeadCandidateIds },
      );
    }
    const correctionPrompt = [
      buildWeeklyEditionChatGptPrompt(facts, assignments, articleCount),
      "",
      "REVISION_REQUIRED: The draft below failed the newsroom validator.",
      `Correct every listed error without changing supported facts, adding claims, or changing the required ${articleCount}-article structure. Return only the corrected JSON object.`,
      "The current EDITOR_ASSIGNMENTS supersede the rejected draft. Write genuinely new stories for replaced assignments. Keep articles without listed errors verbatim; correct the front-page headline/deck if the revised stories require it.",
      `VALIDATION_ERRORS=${JSON.stringify(validationErrors)}`,
      `REJECTED_DRAFT=${raw}`,
    ].join("\n");
    raw = await requestNewsroomJson({
      apiKey,
      deadlineAt,
      failureLabel: "correct the newsletter",
      request: buildWeeklyEditionOpenAiRequest({
        model,
        prompt: correctionPrompt,
        articleCount,
      }),
    });
    // Preserve already accepted copy even if the model rewrites it unnecessarily.
    const revised = validateWeeklyEditionImport(raw, facts);
    if (review && priorContent && revised.valid && revised.content) {
      const affected = new Set(review.affectedArticleIds);
      const priorSections = new Map(
        priorContent.sections.map((section) => [section.id, section]),
      );
      raw = JSON.stringify({
        ...revised.content,
        sections: revised.content.sections.map((section) =>
          affected.has(section.id)
            ? section
            : (priorSections.get(section.id) ?? section),
        ),
      });
    }
  }

  if (!validation.valid || validationErrors.length > 0) {
    throw new ConvexError(
      `OpenAI returned a newsletter that failed validation:\n${validationErrors.join(
        "\n",
      )}`,
    );
  }

  const publicationFacts = facts.research
    ? { ...facts, research: { ...facts.research, assignments, model } }
    : facts;
  const edition = await ctx.runMutation(
    internal.weeklyEditions.finalizeAiGeneration,
    {
      ...prepared,
      facts: publicationFacts,
      sourceHash: hashWeeklyEditionSource(publicationFacts),
      raw,
      editedBy,
      automatic: !editedBy,
    },
  );
  if (!edition) throw new Error("The generated newsletter could not be saved");
  return {
    state: prepared.existingEditionId ? "updated" : "inserted",
    model,
    articleCount,
    edition: edition as unknown as WeeklyEdition,
  };
}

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
        (left, right) => asNumber(right.weekNum) - asNumber(left.weekNum),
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
      .sort((a, b) => asNumber(a.weekNum) - asNumber(b.weekNum))
      .find((row) => asNumber(row.weekNum) > asNumber(week.weekNum));
    const power = await ctx.db
      .query("teamWeekStatLines")
      .withIndex("by_weekId", (q) => q.eq("weekId", nextWeek?._id ?? week._id))
      .collect();
    if (
      !teams.length ||
      teams.some(
        (team) =>
          power.filter(
            (row) => row.gshlTeamId === team._id && asNumber(row.powerRk) > 0,
          ).length !== 1 ||
          power.filter((row) => row.gshlTeamId === team._id).length !== 1 ||
          standings.filter(
            (row) =>
              row.gshlTeamId === team._id &&
              asNumber(row.overallRk) > 0 &&
              asNumber(row.overallRk) <= teams.length,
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
          .sort((a, b) => asNumber(b.weekNum) - asNumber(a.weekNum));
        const finalWeek = [...weeks].sort(
          (a, b) => asNumber(b.weekNum) - asNumber(a.weekNum),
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
        (left, right) => asNumber(right.weekNum) - asNumber(left.weekNum),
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

async function queueAutomaticEdition(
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

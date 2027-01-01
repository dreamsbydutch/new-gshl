
import type { MutationCtx } from "../_generated/server";
import type {
  WeeklyEditionContent,
  WeeklyEditionFactPacket,
} from "../../src/lib/types";
import type { Doc } from "../_generated/dataModel";

import { buildOwnerRankingFacts } from "./ownerRankingResearch";
import {
  buildMatchupCategoryComparison,
  ownerParticipation,
  researchCandidates,
  selectResearchEvidence,
  teamResultEvidence,
} from "../../src/lib/utils/features/weekly-edition-research";
import { hashWeeklyEditionSource } from "../../src/lib/utils/features/weekly-edition";
import { preseasonPower } from "./preseasonPower";
import { buildOwnerRankingMatchupComparison } from "../../src/lib/utils/features/owner-ranking-research";
import { finiteNumber } from "../../src/lib/utils/core/data";
import { dateKey } from "./timestamps";

export async function enrichNewsroomResearch(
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
            (season) =>
              finiteNumber(season.year) <= finiteNumber(analysisSeason.year),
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
    .filter(
      (season) =>
        finiteNumber(season.year) <= finiteNumber(analysisSeason.year),
    )
    .map((season) => ({
      id: String(season._id),
      name: season.name,
      year: finiteNumber(season.year),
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
    .sort((a, b) => finiteNumber(a.weekNum) - finiteNumber(b.weekNum))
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
          weekNumber: finiteNumber(week.weekNum),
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

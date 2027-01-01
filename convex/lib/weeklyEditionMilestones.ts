/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
import type { Doc } from "../_generated/dataModel";
import {
  buildMilestoneEditionFactPacket,
  buildWeeklyEditionCategoryMargins,
  buildWeeklyEditionMilestoneSchedule,
  isWeeklyEditionPlayingContract,
  isWeeklyEditionSummerUfaPoolAvailable,
  weeklyEditionContractAffectsSeason,
} from "../../src/lib/utils/features/weekly-edition";
import { editionPlayerGrade, isoTimestamp } from "./weeklyEditionRows";
import type { MutationCtx } from "../_generated/server";
import type { WeeklyEditionIssueType } from "../../src/lib/types";
import { ConvexError } from "convex/values";
import { calculateDraftRosterTalentPoints } from "../../src/lib/utils/features/draft-roster-board";
import { rosterTalentScores } from "../../src/lib/utils/domain/roster-talent";
import {
  matchupCompetitiveness,
  matchupImportance,
} from "../../src/lib/utils/domain/matchup-rating";
import { buildSource } from "./weeklyEditionSource";
import { buildOwnerRankingFacts } from "./ownerRankingResearch";
import { weeklyTalent } from "../../src/lib/utils/domain/team-week-power";
import type { TemplatePublicationOptions as GenerationOptions } from "./types/weeklyEditionPublication";
import { toUtcTimestamp } from "./timestamps";
import { publishTemplateEdition } from "./weeklyEditionPublication";
import { finiteNumber } from "../../src/lib/utils/core/data";
import { dateKey } from "./timestamps";

export function milestoneSchedule(
  season: Doc<"seasons">,
  finalWeek: Doc<"weeks">,
) {
  return buildWeeklyEditionMilestoneSchedule({
    finalWeekEnd: dateKey(finalWeek.endDate),
    signingEndDate: dateKey(season.signingEndDate),
    draftStartAt: isoTimestamp(season.draftStartAt),
  });
}

export function nextChronologicalSeason(
  seasons: Doc<"seasons">[],
  season: Doc<"seasons">,
) {
  const ordered = [...seasons].sort(
    (left, right) =>
      finiteNumber(left.year) - finiteNumber(right.year) ||
      String(left._id).localeCompare(String(right._id)),
  );
  const index = ordered.findIndex((candidate) => candidate._id === season._id);
  return index >= 0 ? (ordered[index + 1] ?? season) : season;
}

// Scheduled milestones are anchored to the season that just ended. Manual
// offseason issues select the season being covered, then reuse that same anchor.
export async function manualEditionAnchor(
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
    .filter(
      (season) => finiteNumber(season.year) < finiteNumber(selectedSeason.year),
    )
    .sort(
      (left, right) => finiteNumber(right.year) - finiteNumber(left.year),
    )[0];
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
    (left, right) => finiteNumber(right.weekNum) - finiteNumber(left.weekNum),
  )[0];
  if (!finalWeek) {
    throw new ConvexError(
      "The previous season has no final week available for offseason reporting.",
    );
  }
  return { season: previousSeason, week: finalWeek };
}

export async function buildMilestoneSource(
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
    weeks.map((week) => [String(week._id), finiteNumber(week.weekNum)]),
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
    const salary = finiteNumber(contract.capHit ?? contract.contractSalary);
    const signingStatus = String(contract.signingStatus ?? "").trim();
    const expiryStatus = String(contract.expiryStatus ?? "").trim();
    const normalizedExpiryStatus = expiryStatus.toUpperCase();
    const updatedSalary = finiteNumber(player?.salary) || salary;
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
      playerRating: finiteNumber(player?.currentRating) || undefined,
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
            finiteNumber(player.salary) > 0 &&
            !draftBoundPlayerIds.has(playerId) &&
            !relevantContracts.some(
              (contract) =>
                String(contract.playerId) === playerId &&
                isWeeklyEditionPlayingContract(contract),
            )
          );
        })
        .map((player) => {
          const updatedSalary = finiteNumber(player.salary);
          return {
            playerId: String(player._id),
            playerName: player.fullName,
            previousTeamName: player.ownerId
              ? teamByOwnerId.get(String(player.ownerId))?.name
              : undefined,
            updatedSalary,
            requiredUfaSalary: Math.round(updatedSalary * 1.25),
            rosterTalent: finiteNumber(player.currentRating) || undefined,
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
      capHit: finiteNumber(contract.capHit ?? contract.contractSalary),
      capHitEndDate: dateKey(contract.capHitEndDate ?? contract.expiryDate),
    }));
  const draftFacts = draftPicks.map((pick) => ({
    pickId: String(pick._id),
    teamName: teamById.get(String(pick.gshlTeamId))?.name ?? "Unknown team",
    round: finiteNumber(pick.round),
    pick:
      pick.pick === null || pick.pick === undefined
        ? undefined
        : finiteNumber(pick.pick),
    selectedPlayerName:
      issueType === "preseason" && pick.playerId
        ? playerById.get(String(pick.playerId))?.fullName
        : undefined,
    selectedPlayerRating:
      issueType === "preseason" && pick.playerId
        ? finiteNumber(playerById.get(String(pick.playerId))?.currentRating) ||
          undefined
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
        total + finiteNumber(contract.capHit ?? contract.contractSalary),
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
        (pick) => finiteNumber(pick.round) === 1,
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
            (candidate) =>
              finiteNumber(candidate.year) <= finiteNumber(season.year),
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
      number: finiteNumber(anchorWeek.weekNum),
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
            homeScore: finiteNumber(matchup.homeScore),
            awayScore: finiteNumber(matchup.awayScore),
            homeRank: finiteNumber(matchup.homeRank),
            awayRank: finiteNumber(matchup.awayRank),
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

export async function generateMilestoneForSeason(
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
      weekNum: finiteNumber(anchorWeek.weekNum),
      startDate: anchorStart,
      endDate: anchorEnd,
      scheduledFor: scheduledForTimestamp,
      facts,
    },
    options,
  );
}

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import {
  EDITORIAL_CAREER_RECORD_LABELS,
  EDITORIAL_RECORD_LABELS,
  EDITORIAL_STAT_KEYS,
  editionPlayerGrade,
  editorialMetrics,
  isContractStatus,
  isoTimestamp,
  teamEditorialMetrics,
} from "./weeklyEditionRows";
import { rosterTalentScores } from "../../src/lib/utils/domain/roster-talent";
import { calculateDraftRosterTalentPoints } from "../../src/lib/utils/features/draft-roster-board";
import { buildLeagueActivity } from "../../src/lib/utils/features/league-activity";
import { toUtcTimestamp } from "./timestamps";
import { isVersionedRating } from "../../src/lib/utils/domain/rating-versions";
import {
  GSHL_PERFORMANCE_RATING_VERSION,
  gshlPerformanceRating,
} from "../../src/lib/utils/domain/gshl-performance-rating";
import {
  buildWeeklyEditionCareerRecordFacts,
  buildWeeklyEditionCategoryMargins,
  buildWeeklyEditionFactPacket,
  buildWeeklyEditionMilestoneFacts,
  buildWeeklyEditionPeriodRecordFacts,
} from "../../src/lib/utils/features/weekly-edition";
import { isLateSeasonAwardWindow } from "../../src/lib/utils/features/weekly-edition-highlights";
import {
  calculatePlayerTrophyAwards,
  calculateTeamAwards,
} from "./awardCalculations";
import { recordNumber } from "../../src/lib/utils/features/performance-records";
import { weeklyStatComparisons } from "../../src/lib/utils/features/weekly-edition-research";
import { formatWeekLabel } from "../../src/lib/utils/domain/week-label";
import { matchupCompetitiveness } from "../../src/lib/utils/domain/matchup-rating";
import type { TemplatePublicationOptions as GenerationOptions } from "./types/weeklyEditionPublication";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import { publishTemplateEdition } from "./weeklyEditionPublication";
import { finiteNumber } from "../../src/lib/utils/core/data";
import { dateKey } from "./timestamps";

export async function buildSource(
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
    (left, right) => finiteNumber(left.weekNum) - finiteNumber(right.weekNum),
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
              contractLength: finiteNumber(row.contractLength),
              contractSalary: finiteNumber(row.contractSalary),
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
        .map((key) => [key, finiteNumber(row[key])]),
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
        deltaMetrics: delta
          ? teamEditorialMetrics(delta, "teamWeekStatLines")
          : {},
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
      current[stat] = (current[stat] ?? 0) + finiteNumber(row[stat]);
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
    const homeScore = finiteNumber(matchup.homeScore);
    const awayScore = finiteNumber(matchup.awayScore);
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
      number: finiteNumber(week.weekNum),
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
      homeScore: finiteNumber(matchup.homeScore),
      awayScore: finiteNumber(matchup.awayScore),
      homeRank:
        matchup.homeRank === null || matchup.homeRank === undefined
          ? undefined
          : finiteNumber(matchup.homeRank),
      awayRank:
        matchup.awayRank === null || matchup.awayRank === undefined
          ? undefined
          : finiteNumber(matchup.awayRank),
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
      if (
        !next ||
        finiteNumber(next.powerRk) <= 0 ||
        finiteNumber(row.powerRk) <= 0
      )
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
          : finiteNumber(matchup.homeRank),
      awayRank:
        matchup.awayRank === null || matchup.awayRank === undefined
          ? undefined
          : finiteNumber(matchup.awayRank),
    })),
  });
}

export async function generateForWeek(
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
      weekNum: finiteNumber(week.weekNum),
      startDate: weekStart,
      endDate: weekEnd,
      scheduledFor: weekEnd,
      facts,
    },
    options,
  );
}

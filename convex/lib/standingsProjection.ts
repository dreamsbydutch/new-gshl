import { displayPositions } from "../../src/lib/utils/domain/player-positions";
import {
  calculateMatchupStreak,
  resolveTeamMatchupOutcome,
} from "../../src/lib/utils/domain/matchup-outcome";
import { matchupWindow } from "../../src/lib/utils/domain/matchup-window";
import {
  weeklyForm,
  weeklyTalent,
} from "../../src/lib/utils/domain/team-week-power";
import { formatWeekLabel } from "../../src/lib/utils/domain/week-label";
import type {
  StandingsPowerHistory,
  StandingsTeamCardViewModel,
  StandingsTeamGameContext,
  StandingsTopPlayer,
} from "../../src/lib/types";
import { utcTimestampToDateKey } from "./timestamps";

type NumericStat = number | string | null | undefined;

type StandingsTeamStatSource = {
  gshlTeamId: string;
  overallRk?: NumericStat;
  powerRk?: NumericStat;
  G?: NumericStat;
  A?: NumericStat;
  P?: NumericStat;
  PM?: NumericStat;
  PIM?: NumericStat;
  GA?: NumericStat;
  SV?: NumericStat;
  SA?: NumericStat;
  SO?: NumericStat;
  PPP?: NumericStat;
  SOG?: NumericStat;
  HIT?: NumericStat;
  BLK?: NumericStat;
  W?: NumericStat;
  GAA?: NumericStat;
  SVP?: NumericStat;
};

type StandingsMatchupSource = {
  _id: string;
  weekId: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType?: string | null;
  homeRank?: number | null;
  awayRank?: number | null;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete?: boolean | null;
};

type StandingsWeekSource = {
  startDate?: string | number | null;
  endDate?: string | number | null;
  _id: string;
  weekNum: number | string;
  weekType?: string | null;
};

type StandingsOpponentSource = {
  id: string;
  name: string;
  logoUrl?: string | null;
};

type StandingsPlayerTotalSource = {
  gshlTeamIds?: readonly string[] | null;
  playerId: string;
  nhlPos?: readonly string[] | null;
  posGroup: string;
  Rating?: NumericStat;
  P?: NumericStat;
  W?: NumericStat;
};

type StandingsPlayerSplitSource = {
  seasonId: string;
  playerId: string;
  seasonType: string;
};

type StandingsPlayerSource = {
  _id: string;
  fullName: string;
  nhlPos?: string[] | null;
  defenseSides?: string[] | null;
};

type StandingsOwnerSource = {
  firstName: string;
  lastName: string;
  nickName?: string | null;
};

type StandingsConferenceSource = {
  name: string;
  abbr: string;
};

type StandingsPowerWeekSource = {
  [key: string]: unknown;
  _id: string;
  weekNum: number | string;
  weekType: string;
  startDate?: string | number | null;
};

type StandingsPowerStatSource = {
  [key: string]: unknown;
  gshlTeamId: string;
  weekId: string;
  formRating?: NumericStat;
  talentRating?: NumericStat;
  powerTalentModel?: string | null;
  powerTalentDetails?: StandingsPowerHistory["weeklyStats"][number]["powerTalentDetails"];
  powerRating?: NumericStat;
  powerRk?: NumericStat;
};

const CATEGORY_FIELDS = [
  { key: "G", label: "G", direction: "desc" },
  { key: "A", label: "A", direction: "desc" },
  { key: "P", label: "P", direction: "desc" },
  { key: "PM", label: "+/-", direction: "desc" },
  { key: "PIM", label: "PIM", direction: "desc" },
  { key: "PPP", label: "PPP", direction: "desc" },
  { key: "SOG", label: "SOG", direction: "desc" },
  { key: "HIT", label: "HIT", direction: "desc" },
  { key: "BLK", label: "BLK", direction: "desc" },
  { key: "W", label: "W", direction: "desc" },
  { key: "GA", label: "GA", direction: "asc" },
  { key: "GAA", label: "GAA", direction: "asc" },
  { key: "SV", label: "SV", direction: "desc" },
  { key: "SA", label: "SA", direction: "desc" },
  { key: "SVP", label: "SV%", direction: "desc" },
  { key: "SO", label: "SO", direction: "desc" },
] as const;

function numeric(value: NumericStat): number | null {
  if (value == null || (typeof value === "string" && !value.trim())) {
    return null;
  }
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function normalizedNumeric(value: NumericStat): number | null {
  const result = Number(value);
  return value !== null && value !== "" && Number.isFinite(result)
    ? result
    : null;
}

export function powerDisplayFields(
  stat: Pick<
    StandingsPowerStatSource,
    "formRating" | "talentRating" | "powerTalentModel" | "powerTalentDetails"
  >,
) {
  return {
    formRating: weeklyForm(stat),
    talentRating: weeklyTalent(stat),
    powerTalentModel: stat.powerTalentModel ?? null,
    powerTalentDetails: stat.powerTalentDetails
      ? {
          rosterSize: stat.powerTalentDetails.rosterSize,
          unprovenPlayers: stat.powerTalentDetails.unprovenPlayers,
          unavailablePlayers: stat.powerTalentDetails.unavailablePlayers,
          snapshotDate: stat.powerTalentDetails.snapshotDate,
          reference: stat.powerTalentDetails.reference,
        }
      : null,
  };
}

/** Projects the exact week and power fields consumed by the standings chart. */
export function projectStandingsPowerHistory(options: {
  weeks: readonly StandingsPowerWeekSource[];
  weeklyStats: readonly StandingsPowerStatSource[];
}): StandingsPowerHistory {
  return {
    weeks: options.weeks.map((week) => ({
      id: String(week._id),
      weekNum: Number(week.weekNum),
      weekType:
        week.weekType as StandingsPowerHistory["weeks"][number]["weekType"],
      startDate: utcTimestampToDateKey(week.startDate) ?? "",
    })),
    weeklyStats: options.weeklyStats.flatMap((stat) => {
      const powerRk = normalizedNumeric(stat.powerRk);
      if (powerRk === null || powerRk <= 0) return [];

      return [
        {
          gshlTeamId: String(stat.gshlTeamId),
          weekId: String(stat.weekId),
          ...powerDisplayFields(stat),
          powerRating: normalizedNumeric(stat.powerRating),
          powerRk,
        },
      ];
    }),
  };
}

function statLabelValue(value: NumericStat): number | string {
  return value === null || value === undefined || value === "" ? 0 : value;
}

function weekNumber(
  weekNumById: ReadonlyMap<string, number>,
  weekId: string,
): number {
  return weekNumById.get(weekId) ?? Number.MAX_SAFE_INTEGER;
}

function includesDay(week: StandingsWeekSource, today?: string) {
  const start = utcTimestampToDateKey(week.startDate);
  const end = utcTimestampToDateKey(week.endDate);
  return Boolean(today && start && end && start <= today && today <= end);
}

/** Select the recent finals, active week and next scheduled opponents. */
export function selectStandingsDetailMatchups<T extends StandingsMatchupSource>(
  teamId: string,
  matchups: readonly T[],
  weeks: readonly StandingsWeekSource[],
  today?: string,
): T[] {
  const weekNumById = new Map(
    weeks.map((week) => [String(week._id), Number(week.weekNum)] as const),
  );
  const ordered = [...matchups]
    .filter(
      (matchup) =>
        String(matchup.homeTeamId) === teamId ||
        String(matchup.awayTeamId) === teamId,
    )
    .sort(
      (left, right) =>
        weekNumber(weekNumById, String(left.weekId)) -
        weekNumber(weekNumById, String(right.weekId)),
    );

  const active = weeks.find((week) => includesDay(week, today));
  const expired = new Set(
    weeks
      .filter(
        (week) =>
          today && (utcTimestampToDateKey(week.endDate) ?? today) < today,
      )
      .map((week) => String(week._id)),
  );
  const current = ordered.find((m) => m.weekId === active?._id);
  const { recent, upcoming } = matchupWindow(
    ordered.filter((m) => m.isComplete && m !== current),
    current,
    ordered.filter(
      (m) => !m.isComplete && m !== current && !expired.has(m.weekId),
    ),
    7,
  );
  return [...recent, ...(current ? [current] : []), ...upcoming];
}

/** Selects the same three rating-first player totals used by the snapshot. */
export function selectStandingsTopPlayerTotals<
  T extends StandingsPlayerTotalSource,
>(teamId: string, franchiseId: string, playerTotals: readonly T[]): T[] {
  const acceptedTeamIds = new Set([teamId, franchiseId]);

  return [...playerTotals]
    .filter((total) =>
      (total.gshlTeamIds ?? []).some((candidateId) =>
        acceptedTeamIds.has(String(candidateId)),
      ),
    )
    .sort((left, right) => {
      const ratingDifference =
        Number(right.Rating ?? 0) - Number(left.Rating ?? 0);
      return ratingDifference !== 0
        ? ratingDifference
        : Number(right.P ?? 0) - Number(left.P ?? 0);
    })
    .slice(0, 3);
}

/**
 * Selects the distinct indexed total-stat lookups represented by one team's
 * season split rows. First-seen order stays stable for deterministic reads.
 */
export function selectStandingsPlayerTotalLookupSplits<
  T extends StandingsPlayerSplitSource,
>(seasonId: string, playerSplits: readonly T[]): T[] {
  const seen = new Set<string>();

  return playerSplits.filter((split) => {
    if (String(split.seasonId) !== seasonId) return false;

    const key = JSON.stringify([String(split.playerId), split.seasonType]);
    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

function buildCategoryRanks(
  teamId: string,
  teamStats: readonly StandingsTeamStatSource[],
) {
  const selectedStats = teamStats.find(
    (row) => String(row.gshlTeamId) === teamId,
  );
  if (!selectedStats) return [];

  return CATEGORY_FIELDS.flatMap(({ direction, key, label }) => {
    const value = selectedStats[key];
    const selectedValue = numeric(value);
    if (selectedValue === null) return [];

    // Equal totals share a rank; missing values never outrank valid stats.
    let rankedTeams = 1;
    let rank = 1;
    let isTied = false;
    let hasLowerRankedTeam = false;
    for (const row of teamStats) {
      if (String(row.gshlTeamId) === teamId) continue;
      const candidate = numeric(row[key]);
      if (candidate === null) continue;
      rankedTeams++;
      if (candidate === selectedValue) isTied = true;
      else if (
        direction === "asc"
          ? candidate < selectedValue
          : candidate > selectedValue
      )
        rank++;
      else hasLowerRankedTeam = true;
    }
    const isLast = rank > 1 && !hasLowerRankedTeam;
    return [{ label, value, rank, rankedTeams, isTied, isLast }];
  });
}

function projectGame(
  teamId: string,
  matchup: StandingsMatchupSource,
  weekLabel: string,
  opponentById: ReadonlyMap<string, StandingsOpponentSource>,
  teamStats: readonly StandingsTeamStatSource[],
  currentWeekId?: string,
  usesLegacyTies = false,
): StandingsTeamGameContext {
  const isHome = String(matchup.homeTeamId) === teamId;
  const opponentId = String(isHome ? matchup.awayTeamId : matchup.homeTeamId);
  const opponent = opponentById.get(opponentId);
  const teamScore = isHome ? matchup.homeScore : matchup.awayScore;
  const opponentScore = isHome ? matchup.awayScore : matchup.homeScore;
  const hasScore = teamScore != null && opponentScore != null;
  let resultLabel = isHome ? "vs" : "@";
  let resultTone: StandingsTeamGameContext["resultTone"] = "upcoming";

  if (matchup.isComplete) {
    const outcome = resolveTeamMatchupOutcome({
      isHome,
      teamScore,
      opponentScore,
      gameType: matchup.gameType,
      usesLegacyTies,
      homeWin: matchup.homeWin,
      awayWin: matchup.awayWin,
      tie: matchup.tie,
    });
    resultTone = outcome.resultTone;
    resultLabel =
      hasScore && outcome.code
        ? `${outcome.code} ${teamScore}-${opponentScore}`
        : (outcome.code ?? "Final");
  }

  const rank = matchup.isComplete
    ? isHome
      ? matchup.awayRank
      : matchup.homeRank
    : numeric(
        teamStats.find((row) => String(row.gshlTeamId) === opponentId)?.powerRk,
      );
  if (!matchup.isComplete && matchup.weekId === currentWeekId) {
    resultLabel = hasScore ? `${teamScore}-${opponentScore}` : "Pending";
  }
  return {
    opponentRank: rank && rank > 0 ? rank : null,
    id: String(matchup._id),
    isComplete: Boolean(matchup.isComplete),
    venueLabel: isHome ? "v" : "@",
    opponentLogoUrl: opponent?.logoUrl ?? null,
    opponentName: opponent?.name ?? "Opponent",
    resultLabel,
    resultTone,
    weekLabel,
  };
}

function projectTopPlayers(
  playerTotals: readonly StandingsPlayerTotalSource[],
  players: readonly StandingsPlayerSource[],
): StandingsTopPlayer[] {
  const playerById = new Map(
    players.map((player) => [String(player._id), player] as const),
  );

  return playerTotals.map((total) => {
    const player = playerById.get(String(total.playerId));
    const isGoalie = String(total.posGroup) === "G";
    return {
      id: String(total.playerId),
      name: player?.fullName ?? "Unknown player",
      position: player?.nhlPos?.length
        ? displayPositions(player).join("/")
        : total.nhlPos?.length
          ? total.nhlPos.join("/")
          : String(total.posGroup ?? ""),
      ratingLabel: Number.isFinite(Number(total.Rating))
        ? `${Number(total.Rating).toFixed(1)} RTG`
        : "—",
      statLabel: isGoalie
        ? `${statLabelValue(total.W)} W`
        : `${statLabelValue(total.P)} PTS`,
    };
  });
}

function calculateStandingsTeamStreak(
  teamId: string,
  matchups: readonly StandingsMatchupSource[],
  weeks: readonly StandingsWeekSource[],
  usesLegacyTies = false,
): string | null {
  const weekById = new Map(weeks.map((week) => [String(week._id), week]));
  const completedRegularSeason = matchups
    .filter((matchup) => {
      if (!matchup.isComplete) return false;
      if (
        String(matchup.homeTeamId) !== teamId &&
        String(matchup.awayTeamId) !== teamId
      ) {
        return false;
      }
      const week = weekById.get(String(matchup.weekId));
      if (week?.weekType === "PO") return false;
      if (
        matchup.gameType === "QF" ||
        matchup.gameType === "SF" ||
        matchup.gameType === "F" ||
        matchup.gameType === "LT"
      ) {
        return false;
      }
      return true;
    })
    .sort((left, right) => {
      const leftWeekNum =
        Number(weekById.get(String(left.weekId))?.weekNum) ||
        Number.MAX_SAFE_INTEGER;
      const rightWeekNum =
        Number(weekById.get(String(right.weekId))?.weekNum) ||
        Number.MAX_SAFE_INTEGER;
      return leftWeekNum - rightWeekNum || left._id.localeCompare(right._id);
    });

  const results = completedRegularSeason.flatMap((matchup) => {
    const isHome = String(matchup.homeTeamId) === teamId;
    const outcome = resolveTeamMatchupOutcome({
      isHome,
      teamScore: isHome ? matchup.homeScore : matchup.awayScore,
      opponentScore: isHome ? matchup.awayScore : matchup.homeScore,
      gameType: matchup.gameType,
      usesLegacyTies,
      homeWin: matchup.homeWin,
      awayWin: matchup.awayWin,
      tie: matchup.tie,
    });
    return outcome.streakResult ? [outcome.streakResult] : [];
  });

  const streak = calculateMatchupStreak(results);
  return streak || null;
}

export function projectStandingsTeamDetail(options: {
  teamId: string;
  today?: string;
  seasonEnd?: string | number | null;
  usesLegacyTies?: boolean | null;
  seasonMatchups?: readonly StandingsMatchupSource[];
  owner: StandingsOwnerSource | null;
  conference: StandingsConferenceSource | null;
  teamStats: readonly StandingsTeamStatSource[];
  matchups: readonly StandingsMatchupSource[];
  weeks: readonly StandingsWeekSource[];
  opponents: readonly StandingsOpponentSource[];
  playerTotals: readonly StandingsPlayerTotalSource[];
  players: readonly StandingsPlayerSource[];
}): StandingsTeamCardViewModel {
  const {
    conference,
    matchups,
    opponents,
    owner,
    players,
    playerTotals,
    teamId,
    teamStats,
    weeks,
  } = options;
  const usesLegacyTies = options.usesLegacyTies === true;
  const selectedStats = teamStats.find(
    (row) => String(row.gshlTeamId) === teamId,
  );
  const powerRank = Number(selectedStats?.powerRk);
  const ownerName =
    [
      owner?.nickName,
      [owner?.firstName, owner?.lastName].filter(Boolean).join(" "),
    ].find((value) => value?.trim()) ?? "Owner unavailable";
  const selectedMatchups = selectStandingsDetailMatchups(
    teamId,
    matchups,
    weeks,
    options.today,
  );
  const weekById = new Map(weeks.map((week) => [String(week._id), week]));
  const opponentById = new Map(
    opponents.map((opponent) => [String(opponent.id), opponent] as const),
  );
  const currentWeek = weeks.find((week) => includesDay(week, options.today));
  const currentId = selectedMatchups.find(
    (m) => m.weekId === currentWeek?._id,
  )?._id;
  const games = selectedMatchups.map((matchup) =>
    projectGame(
      teamId,
      matchup,
      formatWeekLabel(
        weekById.get(String(matchup.weekId)) ?? { weekNum: "-" },
        weeks,
        "W",
        matchup.gameType,
      ),
      opponentById,
      teamStats,
      currentWeek?._id,
      usesLegacyTies,
    ),
  );
  const streak = calculateStandingsTeamStreak(
    teamId,
    options.seasonMatchups ?? matchups,
    weeks,
    usesLegacyTies,
  );

  return {
    scheduleWindowSize: 7,
    ...(options.today ? { asOfDay: options.today } : {}),
    awardRaces:
      options.today &&
      (utcTimestampToDateKey(options.seasonEnd) ?? "") >= options.today
        ? (
            [
              ["G", "Rocket Richard"],
              ["P", "Art Ross"],
            ] as const
          ).flatMap(([key, label]) => {
            const contenders = teamStats
              .filter((row) => (numeric(row[key]) ?? 0) > 0)
              .sort(
                (a, b) =>
                  Number(b[key]) - Number(a[key]) ||
                  (numeric(a.overallRk) ?? Infinity) -
                    (numeric(b.overallRk) ?? Infinity) ||
                  a.gshlTeamId.localeCompare(b.gshlTeamId),
              )
              .slice(0, 4);
            return contenders.some((row) => row.gshlTeamId === teamId)
              ? [label]
              : [];
          })
        : [],
    currentGame: games.find((game) => game.id === currentId) ?? null,
    categoryRanks: buildCategoryRanks(teamId, teamStats),
    conferenceLabel: conference?.name ?? conference?.abbr ?? "Independent",
    ownerName,
    powerRank: Number.isFinite(powerRank) && powerRank > 0 ? powerRank : null,
    previousGames: games.filter(
      (game) => game.isComplete && game.id !== currentId,
    ),
    streak,
    topPlayers: projectTopPlayers(playerTotals, players),
    upcomingGames: games.filter(
      (game) => !game.isComplete && game.id !== currentId,
    ),
  };
}

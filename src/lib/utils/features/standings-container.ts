import { displayPositions } from "../domain/player-positions";
import { leagueDay } from "../core/league-day";
/**
 * Standings Container Utility Functions
 *
 * Contains constants, grouping logic, and helper functions for the StandingsContainer component.
 * Type definitions are sourced from @gshl-types
 */

import {
  normalizeStandingsGameContext,
  resolveTeamMatchupOutcome,
} from "../domain/matchup-outcome";
import { formatWeekLabel } from "../domain/week-label";
import type {
  GSHLTeam,
  Matchup,
  Player,
  PlayerTotalStatLine,
  StandingsCategoryRank,
  StandingsGroup,
  StandingsTeamCardViewModel,
  StandingsTeamGameContext,
  StandingsTeamRow,
  StandingsTopPlayer,
  Season,
  TeamSeasonStatLine,
  Week,
} from "@gshl-types";
import { keyBy } from "../core";
import { normalizeDateOnlyValue } from "../core/date";
import { calculateStandingsPoints } from "../domain/season";

// Re-export types for backward compatibility
export type {
  StandingsType,
  StandingsOption,
  StandingsGroup,
  StandingsContainerProps,
  StandingsItemProps,
  StandingsTeamInfoProps as TeamInfoProps,
  PlayoffProbType,
} from "@gshl-types";

const CONFERENCE_ABBREVIATIONS = {
  SUNVIEW: "SV",
  HICKORY_HOTEL: "HH",
} as const;

const CONFERENCE_TITLES = {
  SUNVIEW: "Sunview",
  HICKORY_HOTEL: "Hickory Hotel",
} as const;

const STANDINGS_TYPES = {
  OVERALL: "overall",
  CONFERENCE: "conference",
  WILDCARD: "wildcard",
  PLAYOFF: "playoff",
} as const;

export function getStandingsViewDataRequirements(
  standingsType: string,
  allowMatchups = true,
) {
  const isPower = standingsType === "power";
  const isPlayoff = standingsType === "playoff";
  const isAwards = standingsType === "awards";
  const isTeamStandings = ["overall", "conference", "wildcard"].includes(
    standingsType,
  );

  return {
    includeMatchups: allowMatchups && isPlayoff,
    includeSeasonStats: isAwards || isTeamStandings || isPower || isPlayoff,
    includeWeeklyStats: isPower,
    includeWeeks: isPower,
  };
}

export const OVERALL_SEED_FIELDS = [
  "OneSeed",
  "TwoSeed",
  "ThreeSeed",
  "FourSeed",
  "FiveSeed",
  "SixSeed",
  "SevenSeed",
  "EightSeed",
  "NineSeed",
  "TenSeed",
  "ElevenSeed",
  "TwelveSeed",
  "ThirteenSeed",
  "FourteenSeed",
  "FifteenSeed",
  "SixteenSeed",
] as const;

export const CONFERENCE_SEED_FIELDS = [
  "OneConf",
  "TwoConf",
  "ThreeConf",
  "FourConf",
  "FiveConf",
  "SixConf",
  "SevenConf",
  "EightConf",
] as const;

export const WILDCARD_FIELDS = [
  "PlayoffsPer",
  "LoserPer",
  "SFPer",
  "FinalPer",
  "CupPer",
] as const;

export const LOSERS_TOURNEY_FIELDS = [
  "1stPickPer",
  "3rdPickPer",
  "4thPickPer",
  "8thPickPer",
] as const;

type StandingsDisplayValue = string | number | boolean | null | undefined;
type StandingsTeamWithStats = GSHLTeam & { seasonStats?: TeamSeasonStatLine };

/** Matchup appearances, rather than individual NHL player games. */
export function standingsMatchupSummary(
  stats?: Partial<
    Pick<TeamSeasonStatLine, "teamW" | "teamL" | "teamT" | "teamHW" | "teamHL">
  >,
  season?: Pick<Season, "usesLegacyTies"> | null,
) {
  if (!stats) {
    return { played: "-", winPercentage: "-", pointsPercentage: "-" };
  }
  const wins = Number(stats.teamW ?? 0);
  const played = wins + Number(stats.teamL ?? 0) + Number(stats.teamT ?? 0);
  const points = calculateStandingsPoints(
    {
      teamW: wins,
      teamHW: Number(stats.teamHW ?? 0),
      teamHL: Number(stats.teamHL ?? 0),
      teamT: Number(stats.teamT ?? 0),
    },
    season,
  );
  return {
    played,
    winPercentage: played > 0 ? `${((wins / played) * 100).toFixed(1)}%` : "-",
    pointsPercentage:
      played > 0 ? `${((points / (played * 3)) * 100).toFixed(1)}%` : "-",
  };
}
type GroupTeamsOptions = {
  includeContext?: boolean;
  allTeams?: GSHLTeam[];
  allTeamStats?: TeamSeasonStatLine[];
};

/**
 * Attaches season stats to teams using a keyed stat lookup.
 */
function enrichTeamsWithSeasonStats(
  teams: GSHLTeam[],
  statsByTeamId: Map<string, TeamSeasonStatLine>,
): StandingsTeamWithStats[] {
  return teams.map((team) => ({
    ...team,
    seasonStats: statsByTeamId.get(team.id)
      ? { ...statsByTeamId.get(team.id)! }
      : undefined,
  }));
}

/**
 * Adds shared standings context to grouped teams when requested.
 */
function withStandingsContext(
  groups: StandingsGroup[],
  teams: GSHLTeam[],
  teamStats: TeamSeasonStatLine[],
  includeContext = false,
): StandingsGroup[] {
  if (!includeContext) {
    return groups;
  }

  const teamById = keyBy(teams, (team) => team.id);

  return groups.map((group) => ({
    ...group,
    teams: group.teams.map((groupTeam) => {
      const baseTeam = teamById.get(groupTeam.id) ?? groupTeam;
      return {
        ...baseTeam,
        ...groupTeam,
        __allTeamSeasonStats: teamStats,
        __allTeams: teams,
      };
    }),
  }));
}

/**
 * Returns numeric stat.
 *
 * @param row - The row to use.
 * @param key - The key to use for the operation.
 * @returns The requested numeric stat.
 */
function getNumericStat(
  row: TeamSeasonStatLine,
  key: keyof TeamSeasonStatLine,
): number | null {
  const value = row[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Groups teams by standings type.
 *
 * @param teams - The teams to use.
 * @param stats - The stats to use.
 * @param standingsType - The standings type to use.
 * @returns The grouped teams by standings type.
 */
export const groupTeamsByStandingsType = (
  teams: GSHLTeam[],
  stats: TeamSeasonStatLine[],
  standingsType: string,
  options: GroupTeamsOptions = {},
): StandingsGroup[] => {
  const statsByTeamId = keyBy(stats, (stat) => stat.gshlTeamId);
  const teamsWithStats = enrichTeamsWithSeasonStats(teams, statsByTeamId);

  let groups: StandingsGroup[];
  switch (standingsType) {
    case STANDINGS_TYPES.OVERALL:
      groups = [
        {
          title: "Overall",
          teams: teamsWithStats.sort(
            (a, b) =>
              +(a.seasonStats?.overallRk ?? 0) -
              +(b.seasonStats?.overallRk ?? 0),
          ),
        },
      ];
      break;

    case STANDINGS_TYPES.CONFERENCE:
      groups = [
        {
          title: CONFERENCE_TITLES.SUNVIEW,
          teams: filterTeamsByConference(
            teamsWithStats,
            CONFERENCE_ABBREVIATIONS.SUNVIEW,
          ).sort(
            (a, b) =>
              +(a.seasonStats?.conferenceRk ?? 0) -
              +(b.seasonStats?.conferenceRk ?? 0),
          ),
        },
        {
          title: CONFERENCE_TITLES.HICKORY_HOTEL,
          teams: filterTeamsByConference(
            teamsWithStats,
            CONFERENCE_ABBREVIATIONS.HICKORY_HOTEL,
          ).sort(
            (a, b) =>
              +(a.seasonStats?.conferenceRk ?? 0) -
              +(b.seasonStats?.conferenceRk ?? 0),
          ),
        },
      ];
      break;

    case STANDINGS_TYPES.PLAYOFF:
    case STANDINGS_TYPES.WILDCARD:
      {
        const sunviewTeams = filterTeamsByConference(
          teamsWithStats,
          CONFERENCE_ABBREVIATIONS.SUNVIEW,
        )
          .sort(
            (a, b) =>
              +(a.seasonStats?.conferenceRk ?? 0) -
              +(b.seasonStats?.conferenceRk ?? 0),
          )
          .slice(0, 3);
        const hickoryHotelTeams = filterTeamsByConference(
          teamsWithStats,
          CONFERENCE_ABBREVIATIONS.HICKORY_HOTEL,
        )
          .sort(
            (a, b) =>
              +(a.seasonStats?.conferenceRk ?? 0) -
              +(b.seasonStats?.conferenceRk ?? 0),
          )
          .slice(0, 3);
        const conferencePlayoffTeamIds = new Set(
          [...sunviewTeams, ...hickoryHotelTeams].map((team) => team.id),
        );
        const wildcardPool = teamsWithStats
          .filter((team) => !conferencePlayoffTeamIds.has(team.id))
          .sort(
            (a, b) =>
              +(a.seasonStats?.overallRk ?? 0) -
              +(b.seasonStats?.overallRk ?? 0),
          );

        groups = [
          { title: CONFERENCE_TITLES.SUNVIEW, teams: sunviewTeams },
          {
            title: CONFERENCE_TITLES.HICKORY_HOTEL,
            teams: hickoryHotelTeams,
          },
          { title: "Wildcard", teams: wildcardPool },
        ];
      }
      break;

    default:
      groups = [];
  }

  return withStandingsContext(
    groups,
    options.allTeams ?? teams,
    options.allTeamStats ?? stats,
    options.includeContext ?? false,
  );
};

/**
 * Filters teams by conference.
 *
 * @param teams - The teams to use.
 * @param stats - The stats to use.
 * @param conferenceAbbr - The conference abbr to use.
 * @returns The filtered teams by conference.
 */
export const filterTeamsByConference = (
  teams: StandingsTeamWithStats[],
  conferenceAbbr: string,
): StandingsTeamWithStats[] => {
  return teams.filter((team) => team.confAbbr === conferenceAbbr);
};

/**
 * Returns ordinal suffix.
 *
 * @param num - The num to use.
 * @returns The requested ordinal suffix.
 */
const getOrdinalSuffix = (num: number): string => {
  if (num === 1) return "st";
  if (num === 2) return "nd";
  if (num === 3) return "rd";
  return "th";
};

/**
 * Calculates percentage.
 *
 * @param probability - The probability to use.
 * @returns The calculated percentage.
 */
export const calculatePercentage = (probability: number): string => {
  return Math.round(probability * 1000) / 10 + "%";
};

/**
 * Formats seed position for display.
 *
 * @param index - The index to use.
 * @param suffix - The suffix to use.
 * @returns The formatted seed position.
 */
export const formatSeedPosition = (index: number, suffix: string): string => {
  const position = index + 1;
  return position + getOrdinalSuffix(position) + " " + suffix;
};

/**
 * Formats ordinal for display.
 *
 * @param value - The source value to process.
 * @returns The formatted ordinal.
 */
const formatOrdinal = (value: number): string => {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;

  switch (value % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
};

/**
 * Formats standings rank for display.
 *
 * @param rank - The rank to use.
 * @returns The formatted standings rank.
 */
export const formatStandingsRank = (
  rank: string | number | null | undefined,
): string => {
  const num = Number(rank);
  return Number.isFinite(num) && num > 0 ? `(${formatOrdinal(num)})` : "";
};

/**
 * Creates a comparison result for numeric.
 *
 * @param left - The left to use.
 * @param right - The right to use.
 * @returns The comparison callback result.
 */
const compareNumeric = (
  left: number | null | undefined,
  right: number | null | undefined,
): number => {
  const leftValue = left ?? -Infinity;
  const rightValue = right ?? -Infinity;
  return rightValue - leftValue;
};

/**
 * Creates a comparison result for numeric asc.
 *
 * @param left - The left to use.
 * @param right - The right to use.
 * @returns The comparison callback result.
 */
const compareNumericAsc = (
  left: number | null | undefined,
  right: number | null | undefined,
): number => {
  const leftValue = left ?? Infinity;
  const rightValue = right ?? Infinity;
  return leftValue - rightValue;
};

/**
 * Formats standings detail stat for display.
 *
 * @param value - The source value to process.
 * @param fallback - The fallback to use.
 * @returns The formatted standings detail stat.
 */
export const formatStandingsDetailStat = (
  value: StandingsDisplayValue,
  fallback = "-",
): string | number => {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return fallback;
};

/**
 * Formats standings gaa for display.
 *
 * @param value - The source value to process.
 * @returns The formatted standings gaa.
 */
export const formatStandingsGaa = (
  value: string | number | null | undefined,
): string => {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : "-";
};

/**
 * Formats standings svp for display.
 *
 * @param value - The source value to process.
 * @returns The formatted standings svp.
 */
export const formatStandingsSvp = (
  value: string | number | null | undefined,
): string => {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(3).slice(1) : "-";
};

/**
 * Builds standings categories.
 *
 * @param teamId - The team id to use.
 * @param seasonStats - The season stats to use.
 * @param allTeamsStats - The all teams stats to use.
 * @returns The assembled standings categories.
 */
export function buildStandingsCategories(
  teamId: string,
  seasonStats: TeamSeasonStatLine | undefined,
  allTeamsStats?: TeamSeasonStatLine[],
): StandingsCategoryRank[] {
  const categories: StandingsCategoryRank[] = [];

  /**
   * Add.
   *
   * @param label - The label to use.
   * @param value - The source value to process.
   * @param rank - The rank to use.
   */
  const add = (
    label: string,
    value: number | null | undefined,
    rank: number | null,
  ) => {
    categories.push({ label, value, rank });
  };

  if (!seasonStats) {
    return categories;
  }

  if (Array.isArray(allTeamsStats) && allTeamsStats.length > 0) {
    /**
     * Rank map desc.
     *
     * @param key - The key to use for the operation.
     */
    const rankMapDesc = (key: keyof TeamSeasonStatLine) => {
      const sorted = [...allTeamsStats].sort((left, right) =>
        compareNumeric(getNumericStat(left, key), getNumericStat(right, key)),
      );
      const map = new Map<string, number>();
      sorted.forEach((row, index) => map.set(row.gshlTeamId, index + 1));
      return map;
    };

    /**
     * Rank map asc.
     *
     * @param key - The key to use for the operation.
     */
    const rankMapAsc = (key: keyof TeamSeasonStatLine) => {
      const sorted = [...allTeamsStats].sort((left, right) =>
        compareNumericAsc(
          getNumericStat(left, key),
          getNumericStat(right, key),
        ),
      );
      const map = new Map<string, number>();
      sorted.forEach((row, index) => map.set(row.gshlTeamId, index + 1));
      return map;
    };

    const rankG = rankMapDesc("G");
    const rankA = rankMapDesc("A");
    const rankP = rankMapDesc("P");
    const rankPPP = rankMapDesc("PPP");
    const rankSOG = rankMapDesc("SOG");
    const rankHIT = rankMapDesc("HIT");
    const rankBLK = rankMapDesc("BLK");
    const rankW = rankMapDesc("W");
    const rankGAA = rankMapAsc("GAA");
    const rankSVP = rankMapDesc("SVP");

    add("G", seasonStats.G, rankG.get(teamId) ?? null);
    add("A", seasonStats.A, rankA.get(teamId) ?? null);
    add("P", seasonStats.P, rankP.get(teamId) ?? null);
    add("PPP", seasonStats.PPP, rankPPP.get(teamId) ?? null);
    add("SOG", seasonStats.SOG, rankSOG.get(teamId) ?? null);
    add("HIT", seasonStats.HIT, rankHIT.get(teamId) ?? null);
    add("BLK", seasonStats.BLK, rankBLK.get(teamId) ?? null);
    add("W", seasonStats.W, rankW.get(teamId) ?? null);
    add("GAA", seasonStats.GAA, rankGAA.get(teamId) ?? null);
    add("SV%", seasonStats.SVP, rankSVP.get(teamId) ?? null);
    return categories;
  }

  add("G", seasonStats.G ?? null, null);
  add("A", seasonStats.A ?? null, null);
  add("P", seasonStats.P ?? null, null);
  add("PPP", seasonStats.PPP ?? null, null);
  add("SOG", seasonStats.SOG ?? null, null);
  add("HIT", seasonStats.HIT ?? null, null);
  add("BLK", seasonStats.BLK ?? null, null);
  add("W", seasonStats.W ?? null, null);
  add("GAA", seasonStats.GAA ?? null, null);
  add("SV%", seasonStats.SVP ?? null, null);

  return categories;
}

/**
 * Builds standings opponent lookup.
 *
 * @param allTeams - The all teams to use.
 * @returns The assembled standings opponent lookup.
 */
export function buildStandingsOpponentLookup(
  allTeams: Array<{ id: string; name: string; logoUrl: string }> | undefined,
): Map<string, { name: string; logoUrl: string }> {
  const byId = new Map<string, { name: string; logoUrl: string }>();

  if (!Array.isArray(allTeams)) {
    return byId;
  }

  allTeams.forEach((team) =>
    byId.set(team.id, { name: team.name, logoUrl: team.logoUrl }),
  );

  return byId;
}

/**
 * Returns standings matchup window.
 *
 * @param teamId - The team id to use.
 * @param matchups - The matchups to use.
 * @param weeks - The weeks to use.
 */
export function getStandingsMatchupWindow(
  teamId: string,
  matchups: Matchup[],
  weeks: Week[],
) {
  const weekNumById = new Map<string, number>();
  weeks.forEach((week) => weekNumById.set(week.id, week.weekNum));

  const teamMatchups = matchups
    .filter(
      (matchup) =>
        matchup.homeTeamId === teamId || matchup.awayTeamId === teamId,
    )
    .map((matchup) => ({
      matchup,
      weekNum: weekNumById.get(matchup.weekId) ?? null,
    }))
    .filter((entry) => entry.weekNum !== null)
    .sort((left, right) => (left.weekNum ?? 0) - (right.weekNum ?? 0));

  const today = leagueDay();
  const activeWeekId = weeks.find(
    (week) => week.startDate <= today && week.endDate >= today,
  )?.id;
  const firstUpcomingIndex = teamMatchups.findIndex(
    (entry) => entry.matchup.weekId === activeWeekId,
  );
  const pivotIndex =
    firstUpcomingIndex === -1 ? teamMatchups.length : firstUpcomingIndex;

  return teamMatchups.slice(Math.max(0, pivotIndex - 4), pivotIndex + 2);
}

function formatMatchupContext(
  teamId: string,
  matchup: Matchup,
  weekLabel: string,
  teamById: Map<string, GSHLTeam>,
  usesLegacyTies = false,
): StandingsTeamGameContext {
  const isHome = matchup.homeTeamId === teamId;
  const opponentId = isHome ? matchup.awayTeamId : matchup.homeTeamId;
  const opponent = teamById.get(opponentId);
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

  return {
    id: matchup.id,
    isComplete: matchup.isComplete,
    venueLabel: isHome ? "v" : "@",
    opponentLogoUrl: opponent?.logoUrl ?? null,
    opponentName: opponent?.name ?? opponent?.abbr ?? "Opponent",
    resultLabel,
    resultTone,
    weekLabel,
  };
}

export { normalizeStandingsGameContext };

export function restoreStandingsGameVenues(
  games: StandingsTeamGameContext[],
  matchups: Matchup[],
  teamId: string,
): StandingsTeamGameContext[] {
  const matchupById = keyBy(matchups, (matchup) => matchup.id);
  return games.map((game) => {
    if (game.venueLabel) return game;
    const matchup = matchupById.get(game.id);
    const venueLabel =
      matchup?.homeTeamId === teamId
        ? "v"
        : matchup?.awayTeamId === teamId
          ? "@"
          : undefined;
    return { ...game, venueLabel };
  });
}

export function buildStandingsTeamGames(
  teamId: string,
  matchups: Matchup[],
  weeks: Week[],
  allTeams: GSHLTeam[],
  today?: string,
  stats: TeamSeasonStatLine[] = [],
  usesLegacyTies = false,
): Pick<
  StandingsTeamCardViewModel,
  "previousGames" | "currentGame" | "upcomingGames"
> {
  const weekNumById = new Map(
    weeks.map((week) => [week.id, week.weekNum] as const),
  );
  const teamById = keyBy(allTeams, (team) => team.id);
  const games = matchups
    .filter(
      (matchup) =>
        matchup.homeTeamId === teamId || matchup.awayTeamId === teamId,
    )
    .sort(
      (left, right) =>
        (weekNumById.get(left.weekId) ?? Number.MAX_SAFE_INTEGER) -
        (weekNumById.get(right.weekId) ?? Number.MAX_SAFE_INTEGER),
    );

  const activeWeek =
    today &&
    weeks.find(
      (week) =>
        (normalizeDateOnlyValue(week.startDate) ?? "9999") <= today &&
        (normalizeDateOnlyValue(week.endDate) ?? "") >= today,
    );
  const current = games.find(
    (game) => activeWeek && game.weekId === activeWeek.id,
  );
  const expired = new Set(
    weeks
      .filter(
        (week) =>
          today && (normalizeDateOnlyValue(week.endDate) ?? today) < today,
      )
      .map((week) => week.id),
  );
  const ranks = new Map(stats.map((row) => [row.gshlTeamId, row.powerRk]));
  function project(game: Matchup): StandingsTeamGameContext {
    const context = formatMatchupContext(
      teamId,
      game,
      formatWeekLabel(
        weeks.find((week) => week.id === game.weekId) ?? { weekNum: "-" },
        weeks,
        "W",
        game.gameType,
      ),
      teamById,
      usesLegacyTies,
    );
    const home = game.homeTeamId === teamId;
    const opponentRank = game.isComplete
      ? home
        ? game.awayRank
        : game.homeRank
      : ranks.get(home ? game.awayTeamId : game.homeTeamId);
    if (game === current && !game.isComplete) {
      context.resultLabel =
        game.homeScore != null && game.awayScore != null
          ? home
            ? game.homeScore + "-" + game.awayScore
            : game.awayScore + "-" + game.homeScore
          : "Pending";
    }
    return { ...context, opponentRank: Number(opponentRank) || null };
  }
  return {
    previousGames: games
      .filter((game) => game.isComplete && game !== current)
      .slice(-7)
      .map(project),
    currentGame: current ? project(current) : null,
    upcomingGames: games
      .filter(
        (game) =>
          !game.isComplete && game !== current && !expired.has(game.weekId),
      )
      .slice(0, 7)
      .map(project),
  };
}

function buildStandingsTopPlayers(
  team: StandingsTeamRow,
  players: Player[],
  playerTotals: PlayerTotalStatLine[],
): StandingsTopPlayer[] {
  const playerById = keyBy(players, (player) => player.id);
  const teamIds = new Set([String(team.id), String(team.franchiseId)]);

  return playerTotals
    .filter((total) =>
      total.gshlTeamIds.some((teamId) => teamIds.has(String(teamId))),
    )
    .sort((left, right) => {
      const ratingDifference =
        Number(right.Rating ?? 0) - Number(left.Rating ?? 0);
      return ratingDifference !== 0
        ? ratingDifference
        : Number(right.P ?? 0) - Number(left.P ?? 0);
    })
    .slice(0, 3)
    .map((total) => {
      const player = playerById.get(total.playerId);
      const isGoalie = String(total.posGroup) === "G";
      return {
        id: total.playerId,
        name: player?.fullName ?? "Unknown player",
        position: player?.nhlPos?.length
          ? displayPositions(player).join("/")
          : total.nhlPos.join("/") || String(total.posGroup),
        ratingLabel: Number.isFinite(Number(total.Rating))
          ? `${Number(total.Rating).toFixed(1)} RTG`
          : "—",
        statLabel: isGoalie ? `${total.W || 0} W` : `${total.P || 0} PTS`,
      };
    });
}

export function buildStandingsTeamCardViewModel(
  team: StandingsTeamRow,
  matchups: Matchup[],
  weeks: Week[],
  allTeams: GSHLTeam[],
  allTeamStats: TeamSeasonStatLine[],
  players: Player[],
  playerTotals: PlayerTotalStatLine[],
): StandingsTeamCardViewModel {
  const games = buildStandingsTeamGames(team.id, matchups, weeks, allTeams);
  const ownerName =
    [
      team.ownerNickname,
      [team.ownerFirstName, team.ownerLastName].filter(Boolean).join(" "),
    ].find((value) => value?.trim()) ?? "Owner unavailable";
  const powerRank = Number(team.seasonStats?.powerRk);
  const categoryRanks = buildStandingsCategories(
    team.id,
    team.seasonStats,
    allTeamStats,
  )
    .filter((category) => category.value != null && category.rank != null)
    .sort(
      (left, right) =>
        (left.rank ?? Number.MAX_SAFE_INTEGER) -
        (right.rank ?? Number.MAX_SAFE_INTEGER),
    )
    .slice(0, 6);

  return {
    ...games,
    categoryRanks,
    conferenceLabel: team.confName ?? team.confAbbr ?? "Independent",
    ownerName,
    powerRank: Number.isFinite(powerRank) && powerRank > 0 ? powerRank : null,
    topPlayers: buildStandingsTopPlayers(team, players, playerTotals),
  };
}

export function getStandingsDisplayRank(
  team: StandingsTeamRow,
  standingsType: string,
  groupTitle: string,
  fallbackRank: number,
): number | string {
  if (
    standingsType === "conference" ||
    (standingsType === "playoff" && groupTitle !== "Wildcard")
  ) {
    return fallbackRank;
  }

  const stats = team.seasonStats;
  if (!stats) return fallbackRank;

  const rank =
    standingsType === "playoff" && groupTitle === "Wildcard"
      ? stats.wildcardRk
      : stats.overallRk;
  const numericRank = Number(rank);
  return Number.isFinite(numericRank) && numericRank > 0
    ? numericRank
    : fallbackRank;
}

export function getStandingValue(
  key: "wins" | "losses" | "ties" | "points",
  team: StandingsTeamRow,
  season: Season,
): string | number {
  const stats = team.seasonStats;
  if (!stats) return "-";

  if (key === "wins") return formatStandingsDetailStat(stats.teamW);
  if (key === "losses") return formatStandingsDetailStat(stats.teamL);
  if (key === "ties") return formatStandingsDetailStat(stats.teamT);

  return formatStandingsDetailStat(calculateStandingsPoints(stats, season));
}

export function getStandingRecord(
  team: StandingsTeamRow,
  season: Season,
): string {
  const wins = getStandingValue("wins", team, season);
  const losses = getStandingValue("losses", team, season);

  if (wins === "-" || losses === "-") return "–";

  const ties = season.usesLegacyTies
    ? `–${getStandingValue("ties", team, season)}`
    : "";
  return `${wins}–${losses}${ties}`;
}

export function getStandingsGroupDescription(
  standingsType: string,
  groupTitle: string,
) {
  if (standingsType === "playoff") {
    if (groupTitle === "Wildcard") return "Top two qualify for the playoffs";
    return "Top three playoff seeds";
  }

  if (standingsType === "conference") return "Conference standings";
  return "League standings";
}

export function isTopEight(rank: number | null | undefined): rank is number {
  return rank != null && Number.isInteger(rank) && rank >= 1 && rank <= 8;
}

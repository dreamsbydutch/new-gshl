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
  StandingsGroup,
  StandingsTeamCardViewModel,
  StandingsTeamGameContext,
  StandingsTeamRow,
  Season,
  TeamSeasonStatLine,
  Week,
} from "@gshl-types";
import { keyBy } from "../core";
import { normalizeDateOnlyValue } from "../core/date";
import { calculateStandingsPoints } from "../domain/season";

// Re-export types for backward compatibility
export type { StandingsGroup } from "@gshl-types";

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

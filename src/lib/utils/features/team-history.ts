import type {
  AwardsList as AwardKey,
  TeamSeasonStatLine,
  GSHLTeam,
  Matchup,
  Season,
  TeamHistoryMatchupSummary,
  TeamHistoryTeamSummary,
  Week,
} from "@gshl-types";
import { AwardsList, MatchupType } from "../domain/constants";
import { getMatchupOutcomeClass } from "../domain/schedule";
import type {
  TeamHistoryGameType,
  WinLoss,
  MatchupDataType,
  TeamHistoryProps,
  FilterDropdownsProps,
  RecordDisplayProps,
  MatchupListProps,
  TeamHistoryMatchupLineProps,
} from "@gshl-types";

// Re-export types for backward compatibility
export type {
  TeamHistoryGameType as GameType,
  WinLoss,
  MatchupDataType,
  TeamHistoryProps,
  FilterDropdownsProps,
  RecordDisplayProps,
  MatchupListProps,
  TeamHistoryMatchupLineProps,
};

export const GAME_TYPE_OPTIONS = [
  ["All", ""],
  ["Regular Season", "RS"],
  ["Conference", "CC"],
  ["Non-Conference", "NC"],
  ["Playoffs", "PO"],
  ["Quarterfinals", "QF"],
  ["Semifinals", "SF"],
  ["Cup final", "F"],
  ["Losers Tourney", "LT"],
] as string[][];

export const SEASON_OPTIONS = [
  ["2014-15", "2015"],
  ["2015-16", "2016"],
  ["2016-17", "2017"],
  ["2017-18", "2018"],
  ["2018-19", "2019"],
  ["2019-20", "2020"],
  ["2020-21", "2021"],
  ["2021-22", "2022"],
  ["2022-23", "2023"],
  ["2023-24", "2024"],
  ["2024-25", "2025"],
  ["2025-26", "2026"],
  ["All", ""],
] as string[][];

export const SEASON_SPLIT_INITIAL = "2015";

export const PLAYOFF_TRANSITION_YEAR = 2017;

/**
 * Remove duplicates.
 *
 * @param arr - The arr to use.
 * @returns The resulting remove duplicates.
 */
const removeDuplicates = (arr: string[][]): string[][] => {
  const uniqueItems = new Set<string>();

  return arr.filter((item) => {
    const key = item.join("|");
    return uniqueItems.has(key) ? false : (uniqueItems.add(key), true);
  });
};

/**
 * Parses delimited value.
 *
 * @param value - The source value to process.
 * @returns The parsed delimited value.
 */
function parseDelimitedValue(value: string): string {
  return value.split(",")[1] ?? "";
}

/**
 * Calculates win loss record.
 *
 * @param schedule - The schedule to use.
 * @param teamOwnerId - The team owner id to use.
 * @param teams - The teams to use.
 * @returns The calculated win loss record.
 */
export const calculateWinLossRecord = (
  schedule: TeamHistoryMatchupSummary[],
  teamOwnerId: string,
  teams: TeamHistoryTeamSummary[],
): [number, number, number] => {
  const winLossRecord: [number, number, number] = [0, 0, 0];
  const teamsById = new Map(teams.map((team) => [team.id, team]));

  for (const game of schedule) {
    const home = teamsById.get(game.homeTeamId)?.ownerId === teamOwnerId;
    if (!home && teamsById.get(game.awayTeamId)?.ownerId !== teamOwnerId)
      continue;
    const result = historyResult(game, home);
    if (result === "Win") winLossRecord[0]++;
    if (result === "Loss") winLossRecord[1]++;
    if (result === "Tie") winLossRecord[2]++;
  }
  return winLossRecord;
};

/**
 * Calculates win percentage.
 *
 * @param winLossRecord - The win loss record to use.
 * @returns The calculated win percentage.
 */
export const calculateWinPercentage = (
  winLossRecord: [number, number, number],
): number => {
  const totalGames = winLossRecord.reduce((sum, games) => sum + games, 0);
  if (totalGames === 0) return 0;

  const points = winLossRecord[0] * 2 + winLossRecord[2];
  const possiblePoints = totalGames * 2;

  return Math.round((points / possiblePoints) * 1000) / 10;
};

/**
 * Parses game type value.
 *
 * @param gameTypeValue - The game type value to use.
 * @returns The parsed game type value.
 */
export const parseGameTypeValue = (
  gameTypeValue: string,
): string | undefined => {
  const parsedValue = parseDelimitedValue(gameTypeValue);
  return parsedValue === "" ? undefined : parsedValue;
};

/**
 * Parses an ID from a delimited filter value.
 *
 * @param value - The source value to process.
 * @returns The parsed ID.
 */
export const parseIdValue = (value: string): string | undefined =>
  parseDelimitedValue(value) || undefined;

/**
 * Builds owner options.
 *
 * @param fullSchedule - The full schedule to use.
 * @param teams - The teams to use.
 * @param teamInfo - The team info to use.
 * @returns The assembled owner options.
 */
export const buildOwnerOptions = (
  fullSchedule: TeamHistoryMatchupSummary[],
  teams: TeamHistoryTeamSummary[],
  teamInfo: GSHLTeam,
): string[][] => {
  const teamsById = new Map(teams.map((team) => [team.id, team]));
  const options = fullSchedule
    .map((matchup) => {
      const homeTeam = teamsById.get(matchup.homeTeamId);
      const awayTeam = teamsById.get(matchup.awayTeamId);
      const opp =
        homeTeam?.ownerId === teamInfo.ownerId
          ? awayTeam
          : awayTeam?.ownerId === teamInfo.ownerId
            ? homeTeam
            : undefined;

      return opp
        ? [
            opp.ownerFirstName + " " + opp.ownerLastName || "",
            String(opp.ownerId ?? ""),
          ]
        : ["", ""];
    })
    .filter((option) => option[0] !== "")
    .filter((option): option is string[] =>
      option.every((item) => typeof item === "string"),
    );

  return [
    ["All", ""],
    ...removeDuplicates(options).sort((a, b) =>
      (a[0] ?? "").localeCompare(b[0] ?? ""),
    ),
  ];
};

/**
 * Returns matchup header text.
 *
 * @param matchup - The matchup to use.
 * @returns The requested matchup header text.
 */
export const getMatchupHeaderText = (
  matchup: Matchup & { week: Week | undefined; season: Season | undefined },
): string => {
  let header = matchup.season?.name + " - ";

  switch (matchup.gameType) {
    case MatchupType.QUARTER_FINAL:
      header +=
        Number(matchup.seasonId) <= 2017
          ? "Quarterfinals"
          : "Conference Semifinals";
      break;
    case MatchupType.SEMI_FINAL:
      header +=
        Number(matchup.seasonId) <= 2017 ? "Semifinals" : "Conference Finals";
      break;
    case MatchupType.FINAL:
      header += "GSHL Cup Final";
      break;
    case MatchupType.LOSERS_TOURNAMENT:
      header += "Loser's Tournament";
      break;
    default:
      header += "Week " + matchup.week?.weekNum;
      break;
  }

  return header;
};

/**
 * Returns matchup background color.
 *
 * @param winLoss - The win loss to use.
 * @returns The requested matchup background color.
 */
export const getMatchupBackgroundColor = (winLoss: string): string => {
  return getMatchupOutcomeClass({
    defaultClass: "bg-slate-100",
    lossClass: "bg-red-100",
    result: winLoss,
    winClass: "bg-green-100",
  });
};

/**
 * Returns score color.
 *
 * @param result - The result to use.
 * @returns The requested score color.
 */
export const getScoreColor = (result: string): string => {
  return getMatchupOutcomeClass({
    lossClass: "text-rose-800",
    result,
    winClass: "text-emerald-700 font-bold",
  });
};

/** Selects local history seasons without changing the shared league context. */
export function filterTeamHistorySeasons<T extends { seasonId: string }>(
  rows: T[],
  seasonIds: readonly string[],
): T[] {
  const selected = new Set(seasonIds);
  return rows.filter((row) => selected.has(row.seasonId));
}

export function historyResult(game: TeamHistoryMatchupSummary, home: boolean) {
  if (game.tie) return "Tie";
  if (game.homeWin === true) return home ? "Win" : "Loss";
  if (game.awayWin === true) return home ? "Loss" : "Win";
  return "Pending";
}

export function seasonHasStarted(startDate: string, today: string) {
  const start = startDate?.slice(0, 10);
  return Boolean(start && start <= today);
}

export function postseason(
  teamId: string,
  games: TeamHistoryMatchupSummary[],
  teams: TeamHistoryTeamSummary[],
  season: Pick<Season, "year" | "endDate">,
  today: string,
  cupAward: boolean,
  stats?: Pick<TeamSeasonStatLine, "overallRk" | "conferenceRk" | "wildcardRk">,
) {
  const conference = Number(season.year) > 2020;
  const stages = ["QF", "SF", "F"];
  const rounds = games
    .filter(
      (g) =>
        stages.includes(g.gameType) &&
        (g.homeTeamId === teamId || g.awayTeamId === teamId),
    )
    .sort((a, b) => stages.indexOf(a.gameType) - stages.indexOf(b.gameType))
    .map((g) => {
      const home = g.homeTeamId === teamId;
      const opponent = teams.find(
        (t) => t.id === (home ? g.awayTeamId : g.homeTeamId),
      );
      const score = home
        ? [g.homeScore, g.awayScore]
        : [g.awayScore, g.homeScore];
      const result = historyResult(g, home);
      const name =
        g.gameType === "F"
          ? "Cup final"
          : g.gameType === "SF"
            ? conference
              ? "Conference final"
              : "Semifinal"
            : conference
              ? "Conference semifinal"
              : "Quarterfinal";
      const scoreText =
        result !== "Pending" && score.every((n) => n != null)
          ? score.join("-")
          : "";
      return {
        id: g.id,
        code: g.gameType,
        logoUrl: opponent?.logoUrl,
        name,
        result,
        scoreText,
        opponent: opponent?.name,
        final: g.gameType === "F",
      };
    });
  const last = rounds.at(-1);
  const champion = cupAward || Boolean(last?.final && last.result === "Win");
  if (champion || last)
    return {
      champion,
      rounds,
      qualified: true,
      label: champion
        ? "GSHL Cup champion"
        : last?.result === "Loss"
          ? "Eliminated"
          : "Playoffs",
    };
  const unknown = { champion: false, rounds, qualified: false };
  if (!season.endDate || season.endDate.slice(0, 10) >= today)
    return { ...unknown, label: "Pending" };
  if (!stats || !(stats.overallRk > 0) || Number(season.year) === 2020)
    return { ...unknown, label: "No result recorded" };
  const qualified = conference
    ? (stats.conferenceRk > 0 && stats.conferenceRk <= 3) ||
      stats.wildcardRk === 1 ||
      stats.wildcardRk === 2
    : stats.overallRk <= 8;
  return {
    ...unknown,
    qualified,
    label: qualified ? "Qualified*" : "Missed playoffs*",
  };
}

export function seasonLeaders(
  rows: ReadonlyArray<{
    gp: number;
    w: number;
    t: number;
    points: number;
    season: { name: string };
  }>,
) {
  const played = rows
    .filter((r) => r.gp > 0)
    .map((r) => ({ ...r, winPct: (r.w + 0.5 * r.t) / r.gp }));
  if (!played.length) return [];
  return (
    [
      ["w", "Most wins"],
      ["points", "Most points"],
      ["winPct", "Best win %"],
    ] as const
  ).map(([key, label]) => {
    const value = Math.max(0, ...played.map((r) => r[key]));
    return {
      label,
      value: key === "winPct" ? (value * 100).toFixed(1) + "%" : value,
      years: played
        .filter((r) => r[key] === value)
        .map((r) => r.season.name)
        .join(", "),
    };
  });
}

/** The first honor sets the row color. Keep every other honor visible too. */
export function seasonMilestones(
  awards: ReadonlyArray<AwardKey>,
  playoffs?: ReturnType<typeof postseason>,
) {
  const honors: ("cup" | "final" | "president" | "conference")[] = [];
  if (playoffs?.champion || awards.includes(AwardsList.GSHL_CUP))
    honors.push("cup");
  else if (playoffs?.rounds.some((round) => round.final)) honors.push("final");
  if (awards.includes(AwardsList.PRESIDENT)) honors.push("president");
  if (
    awards.includes(AwardsList.SUNVIEW) ||
    awards.includes(AwardsList.HICKORY)
  )
    honors.push("conference");
  return honors;
}

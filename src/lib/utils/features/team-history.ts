import type {
  AwardsList as AwardKey,
  HistoryFilters,
  HistoryFilterGroup,
  HistoryMatchupResult,
  MatchupType as MatchupTypeValue,
  SeasonMilestoneKey,
  SeasonPostseasonSummary,
  TeamHistorySeasonSummary,
  TeamSeasonStatLine,
  GSHLTeam,
  Matchup,
  Season,
  TeamHistoryMatchupSummary,
  TeamHistoryTeamSummary,
  Week,
} from "@gshl-types";
import { normalizeDateOnlyValue } from "../core/date";
import { AwardsList, MatchupType } from "../domain/constants";
import { isPlayoffMatchupType } from "../domain/matchup";
import { getMatchupOutcomeClass } from "../domain/schedule";
import { formatOwnerName } from "./locker-room-header";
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

const PLAYOFF_STAGES: readonly MatchupTypeValue[] = [
  MatchupType.QUARTER_FINAL,
  MatchupType.SEMI_FINAL,
  MatchupType.FINAL,
];

const HISTORY_GAME_TYPE_OPTIONS: [MatchupTypeValue, string][] = [
  [MatchupType.CONFERENCE, "Conference"],
  [MatchupType.NON_CONFERENCE, "Non-conference"],
  [MatchupType.QUARTER_FINAL, "Quarterfinals"],
  [MatchupType.SEMI_FINAL, "Semifinals"],
  [MatchupType.FINAL, "Cup final"],
  [MatchupType.LOSERS_TOURNAMENT, "Losers tournament"],
];

export function historyResult(
  game: TeamHistoryMatchupSummary,
  home: boolean,
): HistoryMatchupResult {
  if (game.tie) return "Tie";
  if (game.homeWin === true) return home ? "Win" : "Loss";
  if (game.awayWin === true) return home ? "Loss" : "Win";
  return "Pending";
}

export function seasonHasStarted(
  startDate: string | null | undefined,
  today: string,
): boolean {
  const start = normalizeDateOnlyValue(startDate);
  const reference = normalizeDateOnlyValue(today) ?? today;
  return Boolean(start && start <= reference);
}

export function postseason(
  teamId: string,
  games: TeamHistoryMatchupSummary[],
  teams: TeamHistoryTeamSummary[],
  season: Pick<Season, "year" | "endDate">,
  today: string,
  cupAward: boolean,
  stats?: Pick<TeamSeasonStatLine, "overallRk" | "conferenceRk" | "wildcardRk">,
): SeasonPostseasonSummary {
  const conference = Number(season.year) > 2020;
  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const rounds = games
    .filter(
      (g) =>
        isPlayoffMatchupType(g.gameType) &&
        (g.homeTeamId === teamId || g.awayTeamId === teamId),
    )
    .sort(
      (a, b) =>
        PLAYOFF_STAGES.indexOf(a.gameType) -
          PLAYOFF_STAGES.indexOf(b.gameType) || a.id.localeCompare(b.id),
    )
    .map((g) => {
      const home = g.homeTeamId === teamId;
      const opponent = teamsById.get(home ? g.awayTeamId : g.homeTeamId);
      const score = home
        ? [g.homeScore, g.awayScore]
        : [g.awayScore, g.homeScore];
      const result = historyResult(g, home);
      const name =
        g.gameType === MatchupType.FINAL
          ? "Cup final"
          : g.gameType === MatchupType.SEMI_FINAL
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
        final: g.gameType === MatchupType.FINAL,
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
  const endDate = normalizeDateOnlyValue(season.endDate);
  const reference = normalizeDateOnlyValue(today) ?? today;
  if (!endDate || endDate >= reference) return { ...unknown, label: "Pending" };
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
    label: qualified ? "Qualified*" : "DNP",
  };
}

/** The first honor sets the row color. Keep every other honor visible too. */
export function seasonMilestones(
  awards: ReadonlyArray<AwardKey>,
  playoffs?: SeasonPostseasonSummary,
): SeasonMilestoneKey[] {
  const honors: SeasonMilestoneKey[] = [];
  if (playoffs?.champion || awards.includes(AwardsList.GSHL_CUP))
    honors.push(AwardsList.GSHL_CUP);
  else if (playoffs?.rounds.some((round) => round.final)) honors.push("final");
  for (const trophy of [
    AwardsList.PRESIDENT,
    AwardsList.SUNVIEW,
    AwardsList.HICKORY,
  ] as const) {
    if (awards.includes(trophy)) honors.push(trophy);
  }
  return honors;
}

export const emptyHistoryFilters: HistoryFilters = {
  season: [],
  opponent: [],
  type: [],
  venue: [],
  result: [],
};

/** Count each option with the other groups applied, so adding a second option stays discoverable. */
export function filterOwnerMatchups<T extends TeamHistoryMatchupSummary>(
  games: T[],
  teams: TeamHistoryTeamSummary[],
  seasons: TeamHistorySeasonSummary[],
  ownerId: string,
  filters: HistoryFilters,
  directory: ReadonlyArray<
    Pick<
      GSHLTeam,
      | "ownerId"
      | "ownerFirstName"
      | "ownerLastName"
      | "name"
      | "ownerIsActive"
      | "logoUrl"
    >
  > = [],
) {
  const byId = new Map(teams.map((t) => [t.id, t]));
  const opponents = new Map<string, string>();
  const catalog = new Map(
    directory
      .filter((t): t is typeof t & { ownerId: string } =>
        Boolean(t.ownerId && t.ownerId !== ownerId),
      )
      .map((t) => [t.ownerId, t]),
  );
  for (const [id, team] of catalog) {
    opponents.set(id, formatOwnerName(team, "Unknown opponent"));
  }
  const indexed = !ownerId
    ? []
    : games.flatMap((game) => {
        const home = byId.get(game.homeTeamId)?.ownerId === ownerId;
        if (!home && byId.get(game.awayTeamId)?.ownerId !== ownerId) return [];
        const other = byId.get(home ? game.awayTeamId : game.homeTeamId);
        const opponent = other?.ownerId ?? other?.id ?? "";
        if (other && opponent && !opponents.has(opponent))
          opponents.set(opponent, formatOwnerName(other, "Unknown opponent"));
        return [
          {
            game,
            season: game.seasonId,
            opponent,
            type: game.gameType,
            venue: home ? "Home" : "Away",
            result: historyResult(game, home),
          },
        ];
      });
  const opponentsWithGames = new Set(indexed.map((row) => row.opponent));
  const keys = Object.keys(emptyHistoryFilters) as (keyof HistoryFilters)[];
  const filterSets = Object.fromEntries(
    keys.map((key) => [key, new Set(filters[key])]),
  ) as Record<keyof HistoryFilters, Set<string>>;
  const matched = indexed.map((row) => ({
    row,
    failed: keys.filter(
      (k) => filterSets[k].size > 0 && !filterSets[k].has(row[k]),
    ),
  }));
  const groups: HistoryFilterGroup[] = [];
  function group(
    key: keyof HistoryFilters,
    label: string,
    options: [string, string][],
  ) {
    const counts = new Map<string, number>();
    const records =
      key === "opponent"
        ? new Map<string, [number, number, number]>()
        : undefined;
    for (const { row, failed } of matched) {
      if (failed.length && !(failed.length === 1 && failed[0] === key))
        continue;
      const value = row[key];
      counts.set(value, (counts.get(value) ?? 0) + 1);
      if (records) {
        const record = records.get(value) ?? [0, 0, 0];
        if (row.result === "Win") record[0]++;
        else if (row.result === "Loss") record[1]++;
        else if (row.result === "Tie") record[2]++;
        records.set(value, record);
      }
    }
    groups.push({
      key,
      label,
      options: options.map(([value, name]) => {
        const count = counts.get(value) ?? 0;
        if (key === "opponent") {
          const team = catalog.get(value);
          const record = records?.get(value);
          return {
            value,
            label: name,
            count,
            team: team?.name,
            logoUrl: team?.logoUrl,
            active: team?.ownerIsActive,
            record: record?.some(Boolean) ? record.join("-") : undefined,
            hasGames: opponentsWithGames.has(value),
          };
        }
        return { value, label: name, count };
      }),
    });
  }
  group(
    "season",
    "Season",
    [...seasons]
      .sort((a, b) => Number(b.year) - Number(a.year))
      .map((s) => [s.id, s.name]),
  );
  group(
    "opponent",
    "Opponent",
    [...opponents].sort((a, b) => a[1].localeCompare(b[1])),
  );
  group("type", "Game type", HISTORY_GAME_TYPE_OPTIONS);
  group("venue", "Venue", [
    ["Home", "Home"],
    ["Away", "Away"],
  ]);
  group(
    "result",
    "Result",
    ["Win", "Loss", "Tie", "Pending"].map((v) => [v, v]),
  );
  return {
    groups,
    schedule: matched.filter((m) => !m.failed.length).map((m) => m.row.game),
  };
}

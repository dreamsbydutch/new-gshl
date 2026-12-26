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
  TeamHistoryPayload,
  HistoryRecord,
  HistoryFilterKey,
  Season,
  TeamHistoryMatchupSummary,
  TeamHistoryTeamSummary,
} from "@gshl-types";
import { normalizeDateOnlyValue } from "../core/date";
import { AwardsList, MatchupType } from "../domain/constants";
import { isPlayoffMatchupType, PLAYOFF_MATCHUP_TYPES } from "../domain/matchup";
import { formatOwnerName } from "./locker-room-header";

export const calculateWinPercentage = (
  winLossRecord: HistoryRecord,
): number => {
  const totalGames = winLossRecord.reduce((sum, games) => sum + games, 0);
  if (totalGames === 0) return 0;

  const points = winLossRecord[0] * 2 + winLossRecord[2];
  const possiblePoints = totalGames * 2;

  return Math.round((points / possiblePoints) * 1000) / 10;
};

export function buildHistorySchedule({
  matchups,
  weeks,
  seasons,
}: TeamHistoryPayload) {
  const byWeek = new Map(weeks.map((w) => [w.id, w]));
  const bySeason = new Map(seasons.map((s) => [s.id, s]));
  const order = (value?: string | number) =>
    String(value ?? "").trim() && Number.isFinite(Number(value))
      ? Number(value)
      : Infinity;
  return matchups
    .map((game) => ({
      ...game,
      week: byWeek.get(game.weekId),
      season: bySeason.get(game.seasonId),
    }))
    .sort(
      (a, b) =>
        order(a.season?.year) - order(b.season?.year) ||
        order(a.week?.weekNum) - order(b.week?.weekNum) ||
        a.id.localeCompare(b.id),
    );
}

function countResult(record: HistoryRecord, result: HistoryMatchupResult) {
  if (result === "Win") record[0]++;
  else if (result === "Loss") record[1]++;
  else if (result === "Tie") record[2]++;
}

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
  const reference = normalizeDateOnlyValue(today);
  return Boolean(start && reference && start <= reference);
}

export function ownerHistoryScope(
  teams: GSHLTeam[],
  seasons: Season[],
  ownerId: GSHLTeam["ownerId"],
  today: string,
) {
  const owned = teams.filter((team) => ownerId && team.ownerId === ownerId);
  const ids = new Set(owned.map((team) => team.seasonId));
  const started = seasons
    .filter(
      (season) =>
        ids.has(season.id) && seasonHasStarted(season.startDate, today),
    )
    .sort((a, b) => b.year - a.year);
  const seasonById = new Map(started.map((s) => [s.id, s]));
  return {
    seasons: started,
    seasonById,
    teams: owned.filter((team) => seasonById.has(team.seasonId)),
  };
}

export function indexPlayoffs({
  matchups,
  teams,
}: Pick<TeamHistoryPayload, "matchups" | "teams">) {
  const games = new Map<string, TeamHistoryMatchupSummary[]>();
  for (const game of matchups) {
    if (!isPlayoffMatchupType(game.gameType)) continue;
    for (const id of new Set([game.homeTeamId, game.awayTeamId])) {
      const list = games.get(id) ?? [];
      list.push(game);
      games.set(id, list);
    }
  }
  return { games, teamsById: new Map(teams.map((t) => [t.id, t])) };
}

export function postseason(
  teamId: string,
  { games, teamsById }: ReturnType<typeof indexPlayoffs>,
  season: Pick<Season, "year" | "endDate">,
  today: string,
  cupAward: boolean,
  stats?: Pick<TeamSeasonStatLine, "overallRk" | "conferenceRk" | "wildcardRk">,
): SeasonPostseasonSummary {
  const conference = Number(season.year) > 2020;
  const rounds = [...(games.get(teamId) ?? [])]
    .sort(
      (a, b) =>
        PLAYOFF_MATCHUP_TYPES.indexOf(a.gameType) -
          PLAYOFF_MATCHUP_TYPES.indexOf(b.gameType) || a.id.localeCompare(b.id),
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
  const reference = normalizeDateOnlyValue(today);
  if (!reference || !endDate || endDate >= reference)
    return { ...unknown, label: "Pending" };
  const inTop = (rank: number | null | undefined, limit: number) =>
    rank != null && Number.isInteger(rank) && rank > 0 && rank <= limit;
  const qualified = conference
    ? inTop(stats?.conferenceRk, 3) || inTop(stats?.wildcardRk, 2)
    : inTop(stats?.overallRk, 8);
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
  else if (
    playoffs?.rounds.some((round) => round.final && round.result === "Loss")
  )
    honors.push("final");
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
  const schedule: T[] = [];
  const winLossRecord: HistoryRecord = [0, 0, 0];
  const opponentsWithGames = new Set<string>();
  const records = new Map<string, HistoryRecord>();
  const keys = Object.keys(emptyHistoryFilters) as HistoryFilterKey[];
  const counts = new Map(keys.map((key) => [key, new Map<string, number>()]));
  const active = keys
    .filter((key) => filters[key].length)
    .map((key) => ({ key, values: new Set(filters[key]) }));

  for (const game of ownerId ? games : []) {
    const home = byId.get(game.homeTeamId)?.ownerId === ownerId;
    if (!home && byId.get(game.awayTeamId)?.ownerId !== ownerId) continue;
    const other = byId.get(home ? game.awayTeamId : game.homeTeamId);
    const opponent = other?.ownerId ?? other?.id ?? "";
    if (other && opponent && !opponents.has(opponent))
      opponents.set(opponent, formatOwnerName(other, "Unknown opponent"));
    opponentsWithGames.add(opponent);
    const result = historyResult(game, home);
    const row = {
      season: game.seasonId,
      opponent,
      type: game.gameType,
      venue: home ? "Home" : "Away",
      result,
    };
    // A game missing one filter can still contribute to that group's options.
    const failed = active.filter(({ key, values }) => !values.has(row[key]));
    if (failed.length > 1) continue;
    const missed = failed[0]?.key;
    if (!missed) {
      schedule.push(game);
      countResult(winLossRecord, result);
    }
    if (!missed || missed === "opponent") {
      const record = records.get(opponent) ?? [0, 0, 0];
      countResult(record, result);
      records.set(opponent, record);
    }
    for (const [key, totals] of counts) {
      if (missed && missed !== key) continue;
      totals.set(row[key], (totals.get(row[key]) ?? 0) + 1);
    }
  }
  const groups: HistoryFilterGroup[] = [];
  function group(
    key: HistoryFilterKey,
    label: string,
    options: [string, string][],
  ) {
    const totals = counts.get(key);
    groups.push({
      key,
      label,
      options: options.map(([value, name]) => {
        const count = totals?.get(value) ?? 0;
        if (key === "opponent") {
          const team = catalog.get(value);
          const record = records.get(value);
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
    schedule,
    winLossRecord,
  };
}

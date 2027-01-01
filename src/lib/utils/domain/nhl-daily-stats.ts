import accountingExceptions from "../../../../scripts/src/domains/aggregation/current-goalie-accounting-exceptions.json";
import countCorrections from "../../../../scripts/src/domains/aggregation/goalie-count-corrections.json";
import reviewedGoalieGames from "../../../../scripts/src/domains/aggregation/reviewed-goalie-games.json";

/** Reads one NHL web API resource, such as `schedule/2026-12-31`. */
export type NhlJsonReader = (resource: string) => Promise<unknown>;

type Json = Record<string, unknown>;

export type NhlDailyPlayerStat = Record<
  | "date"
  | "gameId"
  | "season"
  | "gameType"
  | "nhlPlayerId"
  | "fullName"
  | "nhlTeam"
  | "nhlTeamId"
  | "opponentAbbr"
  | "opp"
  | "score"
  | "positionCode"
  | "posGroup"
  | "GP"
  | "G"
  | "A"
  | "P"
  | "PM"
  | "PIM"
  | "PPP"
  | "SOG"
  | "HIT"
  | "BLK"
  | "W"
  | "GA"
  | "GAA"
  | "SV"
  | "SA"
  | "SVP"
  | "SO"
  | "TOI",
  string
>;

export type NhlTeamGame = Record<
  | "date"
  | "gameId"
  | "gameState"
  | "gameScheduleState"
  | "teamAbbr"
  | "opponentAbbr"
  | "opp"
  | "score",
  string
>;

export type NhlSeasonRosterPlayer = Record<
  "nhlPlayerId" | "nhlTeam" | "positionCode" | "posGroup",
  string
>;

export type NhlGameRosterPlayer = NhlSeasonRosterPlayer &
  Record<"date" | "gameId", string>;

export type NhlDailyStats = {
  dates: string[];
  gamesByDate: Record<string, number>;
  players: NhlDailyPlayerStat[];
  teamGames: NhlTeamGame[];
  rosterPlayers: NhlGameRosterPlayer[];
  seasonRosterPlayers: NhlSeasonRosterPlayer[];
};

type GoalieGame = {
  date: string;
  gameId: number;
  team: string;
  opponent: string;
};
type GoalieTuple = Record<"GP" | "W" | "GA" | "SV" | "SA" | "TOI", number>;
type GoalieCounts = { shots: number; saves: number; goals: number };

/** The NHL answers bursts with 429, so read few games or rosters at once. */
const CONCURRENT_READS = 2;

const object = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.map(object) : [];
const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
const count = (value: unknown) => Math.trunc(Number(value ?? 0)) || 0;
const abbreviation = (team: Json) => text(team.abbrev).toUpperCase();

function playerIdOf(row: Json): number | null {
  return Number.isInteger(row.playerId) ? (row.playerId as number) : null;
}

/** A missing stat is zero; an explicitly unknown one stays blank. */
function stat(value: unknown): string {
  if (value === undefined) return "0";
  if (value === null || value === "") return "";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? String(numeric) : "";
}

function minutesPlayed(value: unknown): number {
  const raw = text(value);
  if (!raw.includes(":")) return Number(raw) || 0;
  const [minutes = "", seconds = ""] = raw.split(":", 2);
  if (!/^\d+$/.test(minutes) || !/^\d+$/.test(seconds)) return 0;
  return Number((Number(minutes) + Number(seconds) / 60).toFixed(2));
}

function position(value: unknown) {
  const raw = text(value).toUpperCase();
  const positionCode = raw === "L" ? "LW" : raw === "R" ? "RW" : raw;
  return {
    positionCode,
    posGroup: positionCode === "G" || positionCode === "D" ? positionCode : "F",
  };
}

function fullName(row: Json, rosterSpot: Json): string {
  const name = [rosterSpot.firstName, rosterSpot.lastName]
    .map((part) => text(object(part).default))
    .filter(Boolean)
    .join(" ");
  return name || text(object(row.name).default).replaceAll(".", "").trim();
}

const opponentDisplay = (opponent: string, isAway: boolean) =>
  opponent ? `${isAway ? "@" : ""}${opponent.toUpperCase()}` : "";

function scoreDisplay(own: number, other: number, started: boolean): string {
  if (!started) return "";
  const result = own > other ? "W" : own < other ? "L" : "T";
  return `${result},${own}-${other}`;
}

export function isPowerPlayGoal(
  play: Json,
  awayTeamId: number,
  homeTeamId: number,
): boolean {
  if (play.typeDescKey !== "goal") return false;
  const owner = object(play.details).eventOwnerTeamId;
  const code = text(play.situationCode).replace(/\D/g, "");
  if (code.length !== 4 || (owner !== awayTeamId && owner !== homeTeamId))
    return false;
  // An extra attacker replaces a goalie; it does not create a power play.
  // Count goalies, so 6-on-5 is even strength and 6-on-4 is a power play.
  const away = Number(code[0]) + Number(code[1]);
  const home = Number(code[2]) + Number(code[3]);
  return owner === awayTeamId ? away > home : home > away;
}

export function powerPlayPoints(
  playByPlay: Json,
  awayTeamId: number,
  homeTeamId: number,
): Map<number, number> {
  const points = new Map<number, number>();
  for (const play of list(playByPlay.plays)) {
    if (!isPowerPlayGoal(play, awayTeamId, homeTeamId)) continue;
    const details = object(play.details);
    for (const id of [
      details.scoringPlayerId,
      details.assist1PlayerId,
      details.assist2PlayerId,
    ])
      if (typeof id === "number") points.set(id, (points.get(id) ?? 0) + 1);
  }
  return points;
}

const sameTuple = (left: GoalieTuple, right: GoalieTuple) =>
  (["GP", "W", "GA", "SV", "SA", "TOI"] as const).every(
    (key) => left[key] === right[key],
  );

/** Saves agreed by all three strength splits and the published percentage. */
function corroboratedSaves(row: Json, shots: number, goals: number) {
  let splitSaves = 0;
  let splitShots = 0;
  for (const value of [
    row.evenStrengthShotsAgainst,
    row.powerPlayShotsAgainst,
    row.shorthandedShotsAgainst,
  ]) {
    const match = /^(\d+)\/(\d+)$/.exec(text(value));
    if (!match || Number(match[1]) > Number(match[2])) return null;
    splitSaves += Number(match[1]);
    splitShots += Number(match[2]);
  }
  const percentage = Number(text(row.savePctg) || NaN);
  return shots > 0 &&
    splitShots === shots &&
    splitSaves + goals === shots &&
    Math.abs(percentage - splitSaves / shots) <= 0.0000005
    ? splitSaves
    : null;
}

export function reconcileGoalieCounts(
  row: Json,
  game?: GoalieGame,
): GoalieCounts {
  const shots = count(row.shotsAgainst);
  const saves = count(row.saves);
  const goals = count(row.goalsAgainst);
  if (saves + goals === shots) return { shots, saves, goals };

  if (game) {
    const source: GoalieTuple = {
      GP: 1,
      W: text(row.decision).toUpperCase() === "W" ? 1 : 0,
      GA: goals,
      SV: saves,
      SA: shots,
      TOI: minutesPlayed(row.toi),
    };
    const sameGame = (fact: GoalieGame & { nhlPlayerId: number }) =>
      fact.nhlPlayerId === row.playerId &&
      fact.date === game.date &&
      fact.gameId === game.gameId &&
      fact.team === game.team &&
      fact.opponent === game.opponent;
    const correction = countCorrections.find(
      (fact) => sameGame(fact) && sameTuple(source, fact.sourceTuple),
    )?.correctedTuple;
    if (correction) {
      if (correction.SV + correction.GA !== correction.SA)
        throw new Error("Invalid reviewed goalie correction");
      return {
        shots: correction.SA,
        saves: correction.SV,
        goals: correction.GA,
      };
    }
    if (
      [...accountingExceptions, ...reviewedGoalieGames].some(
        (fact) => sameGame(fact) && sameTuple(source, fact.tuple),
      )
    )
      return { shots, saves, goals };
  }

  // Some box scores publish a wrong saves total. Replace it only when every
  // other published figure agrees; never repair it by subtraction alone.
  const agreed = corroboratedSaves(row, shots, goals);
  if (agreed !== null) return { shots, saves: agreed, goals };
  // Keep reported saves and goals when the only remaining issue is too few shots.
  if (
    shots < saves + goals &&
    [row.shotsAgainst, row.saves, row.goalsAgainst].every(
      (value) => Number.isInteger(value) && (value as number) >= 0,
    )
  )
    return { shots: saves + goals, saves, goals };
  throw new Error(
    `Uncorroborated NHL goalie counts for player ${text(row.playerId)}: saves + goalsAgainst differs from shotsAgainst`,
  );
}

const BLANK_STATS = {
  G: "",
  A: "",
  P: "",
  PM: "",
  PIM: "",
  PPP: "",
  SOG: "",
  HIT: "",
  BLK: "",
  W: "",
  GA: "",
  GAA: "",
  SV: "",
  SA: "",
  SVP: "",
  SO: "",
};

function skaterStats(row: Json, playByPlayPoints: number) {
  const published = [row.powerPlayPoints, row.powerPlayGoals].find(
    (value) => typeof value === "number",
  );
  return {
    ...BLANK_STATS,
    G: stat(row.goals),
    A: stat(row.assists),
    P: stat(row.points),
    PM: stat(row.plusMinus),
    PIM: stat(row.pim),
    PPP: String(Math.max(playByPlayPoints, count(published))),
    SOG: stat(row.sog),
    HIT: stat(row.hits),
    BLK: stat(row.blockedShots),
  };
}

function goalieStats(
  row: Json,
  game: GoalieGame,
  minutes: number,
  wasSoleGoalie: boolean,
  teamGoalsAgainst: number,
) {
  const { shots, saves, goals } = reconcileGoalieCounts(row, game);
  return {
    ...BLANK_STATS,
    W: text(row.decision).toUpperCase() === "W" ? "1" : "0",
    GA: String(goals),
    GAA: ((goals / minutes) * 60).toFixed(5),
    SV: String(saves),
    SA: String(shots),
    SVP: shots > 0 ? (saves / shots).toFixed(5) : "",
    SO: teamGoalsAgainst === 0 && wasSoleGoalie ? "1" : "",
  };
}

type GameStats = Pick<NhlDailyStats, "players" | "teamGames" | "rosterPlayers">;

function teamGameRows(
  identity: Pick<
    NhlTeamGame,
    "date" | "gameId" | "gameState" | "gameScheduleState"
  >,
  away: Json,
  home: Json,
  started: boolean,
): NhlTeamGame[] {
  return [
    { own: away, other: home, isAway: true },
    { own: home, other: away, isAway: false },
  ].map(({ own, other, isAway }) => ({
    ...identity,
    teamAbbr: abbreviation(own),
    opponentAbbr: abbreviation(other),
    opp: opponentDisplay(abbreviation(other), isAway),
    score: scoreDisplay(count(own.score), count(other.score), started),
  }));
}

/** Converts one game's official box score and play-by-play into stat rows. */
export function parseNhlGameStats(
  date: string,
  game: Json,
  boxscore: Json,
  playByPlay: Json,
): GameStats {
  const gameId = count(game.id);
  for (const [source, payload] of [
    ["boxscore", boxscore],
    ["play-by-play", playByPlay],
  ] as const)
    if (
      payload.id !== gameId ||
      payload.gameDate !== date ||
      payload.gameType !== game.gameType
    )
      throw new Error(
        `NHL ${source} disagrees with schedule for ${gameId} on ${date}`,
      );

  const away = object(boxscore.awayTeam);
  const home = object(boxscore.homeTeam);
  const awayId = count(away.id);
  const homeId = count(home.id);
  const teamStats = object(boxscore.playerByGameStats);
  const awayStats = object(teamStats.awayTeam);
  const homeStats = object(teamStats.homeTeam);
  const started =
    [awayStats, homeStats].some((stats) =>
      [stats.forwards, stats.defense, stats.goalies].some(
        (rows) => list(rows).length > 0,
      ),
    ) || [away.score, home.score].some((score) => (score ?? null) !== null);
  const points = powerPlayPoints(playByPlay, awayId, homeId);
  const rosterSpots = new Map(
    list(playByPlay.rosterSpots).flatMap((spot) => {
      const id = playerIdOf(spot);
      return id === null ? [] : [[id, spot] as const];
    }),
  );

  const players = [
    { own: away, other: home, stats: awayStats, isAway: true },
    { own: home, other: away, stats: homeStats, isAway: false },
  ].flatMap(({ own, other, stats, isAway }) => {
    const team = text(own.abbrev);
    const opponent = text(other.abbrev);
    const goalies = list(stats.goalies);
    const activeGoalies = goalies.filter((row) => minutesPlayed(row.toi) > 0);
    const build = (row: Json, isGoalie: boolean): NhlDailyPlayerStat[] => {
      const id = playerIdOf(row);
      const minutes = minutesPlayed(row.toi);
      if (id === null || minutes <= 0) return [];
      const rosterSpot = rosterSpots.get(id) ?? {};
      return [
        {
          date,
          gameId: String(gameId),
          season: String(count(boxscore.season)),
          gameType: String(count(boxscore.gameType)),
          nhlPlayerId: String(id),
          fullName: fullName(row, rosterSpot),
          nhlTeam: team,
          nhlTeamId: String(count(own.id)),
          opponentAbbr: opponent,
          opp: opponentDisplay(opponent, isAway),
          score: scoreDisplay(count(own.score), count(other.score), started),
          ...position(
            isGoalie ? "G" : text(rosterSpot.positionCode) || row.position,
          ),
          GP: "1",
          ...(isGoalie
            ? goalieStats(
                row,
                { date, gameId, team, opponent },
                minutes,
                activeGoalies.length === 1,
                count(other.score),
              )
            : skaterStats(row, points.get(id) ?? 0)),
          TOI: String(minutes),
        },
      ];
    };
    return [
      ...[...list(stats.forwards), ...list(stats.defense)].flatMap((row) =>
        build(row, false),
      ),
      ...goalies.flatMap((row) => build(row, true)),
    ];
  });

  return {
    players,
    teamGames: teamGameRows(
      {
        date,
        gameId: String(gameId),
        gameState: text(boxscore.gameState) || text(game.gameState),
        gameScheduleState: text(game.gameScheduleState),
      },
      away,
      home,
      started,
    ),
    rosterPlayers: [...rosterSpots].flatMap(([id, spot]) => {
      const teamId = count(spot.teamId);
      const nhlTeam = !teamId
        ? ""
        : teamId === awayId
          ? abbreviation(away)
          : teamId === homeId
            ? abbreviation(home)
            : "";
      return nhlTeam
        ? [
            {
              date,
              gameId: String(gameId),
              nhlPlayerId: String(id),
              nhlTeam,
              ...position(spot.positionCode),
            },
          ]
        : [];
    }),
  };
}

/** Keeps input order and a small request limit against the public NHL API. */
async function mapLimited<T, R>(
  items: readonly T[],
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += CONCURRENT_READS)
    results.push(
      ...(await Promise.all(
        items.slice(start, start + CONCURRENT_READS).map(run),
      )),
    );
  return results;
}

/** Any missing or inconsistent game rejects the date; partial days never pass. */
export async function readNhlDate(
  readJson: NhlJsonReader,
  date: string,
): Promise<GameStats & { gameCount: number }> {
  const schedule = object(await readJson(`schedule/${date}`));
  const day = list(schedule.gameWeek).find((row) => row.date === date);
  if (!Array.isArray(day?.games))
    throw new Error(
      `Missing NHL schedule coverage for ${date}; refusing partial stats`,
    );
  const scheduled = list(day.games);
  if (scheduled.some((game) => !Number.isInteger(game.gameType)))
    throw new Error(
      `Missing NHL game type for ${date}; refusing partial stats`,
    );
  // GSHL playoffs still use NHL regular-season games only.
  const games = scheduled.filter((game) => game.gameType === 2);
  const results = await mapLimited(games, async (game): Promise<GameStats> => {
    const gameId = text(game.id);
    try {
      const scheduleState = text(game.gameScheduleState);
      if (scheduleState === "PPD" || scheduleState === "CNCL")
        return {
          players: [],
          rosterPlayers: [],
          teamGames: teamGameRows(
            {
              date,
              gameId,
              gameState: text(game.gameState),
              gameScheduleState: scheduleState,
            },
            object(game.awayTeam),
            object(game.homeTeam),
            false,
          ),
        };
      const [boxscore, playByPlay] = await Promise.all([
        readJson(`gamecenter/${gameId}/boxscore`),
        readJson(`gamecenter/${gameId}/play-by-play`),
      ]);
      return parseNhlGameStats(
        date,
        game,
        object(boxscore),
        object(playByPlay),
      );
    } catch (cause) {
      throw new Error(
        `Incomplete NHL source for game ${gameId} on ${date}; refusing partial stats`,
        { cause },
      );
    }
  });
  return {
    gameCount: games.length,
    players: results.flatMap((result) => result.players),
    teamGames: results.flatMap((result) => result.teamGames),
    rosterPlayers: results.flatMap((result) => result.rosterPlayers),
  };
}

export async function readNhlSeasonRosters(
  readJson: NhlJsonReader,
  season: string,
  referenceDate: string,
): Promise<NhlSeasonRosterPlayer[]> {
  const standings = object(await readJson(`standings/${referenceDate}`));
  const teams = list(standings.standings)
    .map((team) => text(object(team.teamAbbrev).default).toUpperCase())
    .filter(Boolean);
  const rosters = await mapLimited(teams, async (nhlTeam) => {
    const roster = object(await readJson(`roster/${nhlTeam}/${season}`));
    return [roster.forwards, roster.defensemen, roster.goalies]
      .flatMap(list)
      .filter((player) => Number.isInteger(player.id))
      .map((player) => ({
        nhlPlayerId: text(player.id),
        nhlTeam,
        ...position(player.positionCode),
      }));
  });
  return rosters.flat();
}

export async function readNhlDailyStats(
  readJson: NhlJsonReader,
  dates: string[],
  season: string,
): Promise<NhlDailyStats> {
  const stats: NhlDailyStats = {
    dates,
    gamesByDate: {},
    players: [],
    teamGames: [],
    rosterPlayers: [],
    seasonRosterPlayers: [],
  };
  for (const date of dates) {
    const day = await readNhlDate(readJson, date);
    stats.gamesByDate[date] = day.gameCount;
    stats.players.push(...day.players);
    stats.teamGames.push(...day.teamGames);
    stats.rosterPlayers.push(...day.rosterPlayers);
  }
  const lastDate = dates.at(-1);
  if (season && lastDate)
    stats.seasonRosterPlayers = await readNhlSeasonRosters(
      readJson,
      season,
      lastDate,
    );
  return stats;
}

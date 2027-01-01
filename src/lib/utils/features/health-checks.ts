import type {
  HealthDay,
  HealthGame,
  HealthIssue,
  HealthReport,
  OfficialLine,
  RosterGrid,
  RosterState,
  StandingsDifference,
  StatDifference,
  StoredLine,
  StoredTeamDay,
  TeamTotalDifference,
} from "@gshl-types";
import { resolveTeamMatchupOutcome } from "../domain/matchup-outcome";
import type { DayRuns } from "./roster-tenure";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** From puck drop: a long game, one hourly refresh and the refresh itself. */
const SETTLE_MS = 4.5 * HOUR;
/** Player rows are written before their team row in the same refresh. */
const PUBLISH_MS = 20 * MINUTE;
const MAX_DIFFERENCES = 60;
/** Two empty regular spots. One is an ordinary open spot. */
const ROSTER_SHORTFALL = 2;

// NHL box scores have no power-play points, so PPP cannot be compared here.
const SKATER_STATS = ["G", "A", "P", "SOG", "HIT", "BLK"];
const GOALIE_STATS = ["W", "GA", "SV", "SA"];
export const HEALTH_STATS = [...SKATER_STATS, "PPP", ...GOALIE_STATS, "SO"];
const STARTING_SPOTS = new Set(["C", "LW", "RW", "D", "G", "UTIL"]);
const RESERVE_SPOTS = new Set(["IR", "IRPLUS", "IL", "ILPLUS", "NA"]);

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" ? (value as Json) : {};
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.map(object) : [];
const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Stored statistics are strings, and an empty string means not recorded. */
export function statNumber(value: unknown): number | null {
  if (typeof value === "string" && !value.trim()) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function isStartingSpot(position: unknown) {
  return STARTING_SPOTS.has(text(position).trim().toUpperCase());
}

/** GAA and SVP are scored from their stored components. */
function scoredStats(goalie: boolean, categories: readonly string[]) {
  const active = new Set(categories);
  if (!goalie) return SKATER_STATS.filter((stat) => active.has(stat));
  return GOALIE_STATS.filter(
    (stat) =>
      active.has(stat) ||
      (stat === "GA" && active.has("GAA")) ||
      (["SV", "SA"].includes(stat) && active.has("SVP")),
  );
}

export function parseScoreboard(value: unknown, date: string): HealthGame[] {
  const board = object(value);
  if (board.currentDate !== date || !Array.isArray(board.games))
    throw new Error(`NHL scoreboard did not return ${date}`);
  return list(board.games)
    .filter(
      (game) =>
        (game.gameType === 2 || game.gameType === 3) &&
        !["PPD", "CNCL", "SUSP"].includes(text(game.gameScheduleState)),
    )
    .map((game) => {
      const state = text(game.gameState);
      return {
        id: Number(game.id),
        label: `${text(object(game.awayTeam).abbrev)} @ ${text(object(game.homeTeam).abbrev)}`,
        startsAt: Date.parse(text(game.startTimeUTC)),
        phase: ["FINAL", "OFF"].includes(state)
          ? ("final" as const)
          : ["LIVE", "CRIT"].includes(state)
            ? ("live" as const)
            : ("upcoming" as const),
      };
    });
}

export function parseBoxScore(value: unknown, game: HealthGame) {
  const box = object(value);
  if (box.id !== game.id)
    throw new Error(`NHL box score mismatch for ${game.id}`);
  const sides = object(box.playerByGameStats);
  const lines: OfficialLine[] = [];
  for (const side of [object(sides.awayTeam), object(sides.homeTeam)])
    for (const group of ["forwards", "defense", "goalies"])
      for (const row of list(side[group])) {
        const goalie = group === "goalies";
        // Dressed backups and scratches have a line but no ice time.
        if (!/[1-9]/.test(text(row.toi))) continue;
        const read = (field: string) => Number(row[field] ?? 0);
        const stats: Record<string, number> = goalie
          ? {
              W: Number(row.decision === "W"),
              GA: read("goalsAgainst"),
              SV: read("saves"),
              SA: read("shotsAgainst"),
            }
          : {
              G: read("goals"),
              A: read("assists"),
              P: read("points"),
              SOG: read("sog"),
              HIT: read("hits"),
              BLK: read("blockedShots"),
            };
        // The importer reconciles these known NHL tallying errors itself.
        if (goalie && stats.SV! + stats.GA! !== stats.SA) {
          delete stats.SV;
          delete stats.SA;
        }
        lines.push({
          nhlId: String(row.playerId),
          name: text(object(row.name).default),
          goalie,
          game,
          stats,
        });
      }
  return lines;
}

/** Team rows add up starters only. */
function teamTotalDifferences(
  rows: readonly StoredLine[],
  teams: readonly StoredTeamDay[],
  categories: readonly string[],
  now: number,
): TeamTotalDifference[] {
  const stored = new Map(teams.map((team) => [team.teamId, team]));
  const byTeam = new Map<string, StoredLine[]>();
  for (const row of rows) {
    const team = byTeam.get(row.teamId);
    if (team) team.push(row);
    else byTeam.set(row.teamId, [row]);
  }
  const fields = [
    ...scoredStats(false, categories),
    ...(categories.includes("PPP") ? ["PPP"] : []),
    ...scoredStats(true, categories),
  ];
  return [...byTeam].flatMap(([teamId, players]) => {
    const team = stored.get(teamId);
    const newest = Math.max(...players.map((player) => player.updatedAt));
    if ((!team || newest > team.updatedAt) && now - newest < PUBLISH_MS)
      return [];
    const starters = players.filter((player) => player.starter);
    return fields.flatMap((stat) => {
      const goalieStat = GOALIE_STATS.includes(stat);
      const expected = starters
        .filter((player) => player.goalie === goalieStat)
        .reduce((sum, player) => sum + (player.stats[stat] ?? 0), 0);
      const value = team?.stats[stat] ?? null;
      return Math.abs((value ?? 0) - expected) < 0.001
        ? []
        : [{ teamId, stat, stored: value, expected }];
    });
  });
}

/** Compare one stored league day with the NHL's box scores. */
export function compareDay(input: {
  date: string;
  now: number;
  closed: boolean;
  categories: readonly string[];
  games: readonly HealthGame[];
  lines: readonly OfficialLine[];
  rows: readonly StoredLine[];
  teams: readonly StoredTeamDay[];
}): HealthDay {
  const { games, now, categories } = input;
  const settled = (game: HealthGame) =>
    game.phase === "final" && now >= game.startsAt + SETTLE_MS;
  const allSettled = games.every(settled);
  const official = new Map(input.lines.map((line) => [line.nhlId, line]));
  const differences: StatDifference[] = [];
  const unlinked: string[] = [];
  const inPlay: HealthDay["inPlay"] = { players: 0, stored: 0, since: null };
  let players = 0;
  let checked = 0;
  let differing = 0;
  let missingLines = 0;

  for (const row of input.rows) {
    if (!row.nhlId) {
      unlinked.push(row.name);
      continue;
    }
    const line = official.get(row.nhlId);
    const subject = {
      playerId: row.playerId,
      name: row.name,
      teamId: row.teamId,
      game: line?.game.label ?? "",
    };
    if (!line) {
      if (row.played && allSettled) {
        checked++;
        differing++;
        differences.push({
          ...subject,
          stat: "Stat line",
          stored: 1,
          official: 0,
        });
      }
      continue;
    }
    if (!settled(line.game)) {
      inPlay.players++;
      if (row.played) inPlay.stored++;
      else
        inPlay.since = Math.min(inPlay.since ?? Infinity, line.game.startsAt);
      continue;
    }
    players++;
    const fields = scoredStats(line.goalie, categories).filter(
      (stat) => stat in line.stats,
    );
    checked += fields.length;
    if (!row.played) {
      missingLines++;
      differing += fields.length;
      differences.push({
        ...subject,
        stat: "Stat line",
        stored: 0,
        official: 1,
      });
      continue;
    }
    for (const stat of fields) {
      const value = row.stats[stat] ?? null;
      if (value === line.stats[stat]) continue;
      differing++;
      differences.push({
        ...subject,
        stat,
        stored: value,
        official: line.stats[stat]!,
      });
    }
  }
  return {
    date: input.date,
    checkedAt: now,
    closed: input.closed,
    games: games.length,
    finals: games.filter((game) => game.phase === "final").length,
    live: games.filter((game) => game.phase === "live").length,
    players,
    checked,
    differing,
    differences: differences.slice(0, MAX_DIFFERENCES),
    missingLines,
    unlinked,
    inPlay,
    totals: teamTotalDifferences(input.rows, input.teams, categories, now),
  };
}

/** Regular spots, excluding injured reserve. */
export function rosterCapacity(spots: readonly string[]): number | null {
  const regular = spots.filter(
    (spot) =>
      !RESERVE_SPOTS.has(
        spot
          .toUpperCase()
          .replace("+", "PLUS")
          .replace(/[\s_-]/g, ""),
      ),
  );
  return regular.length || null;
}

export function rosterState(
  count: number | null | undefined,
  capacity: number | null,
): RosterState {
  if (count === null || count === undefined) return "none";
  if (count === 0) return "missing";
  return capacity !== null && count <= capacity - ROSTER_SHORTFALL
    ? "short"
    : "ok";
}

type HealthWeek = {
  id: string;
  start: string;
  end: string;
  playoffs: boolean;
};
/** Daily roster sizes, from saved roster runs unless the day was read directly. */
export function rosterGrid(input: {
  dates: readonly string[];
  capacity: number | null;
  teams: readonly { id: string; name: string }[];
  weeks: readonly HealthWeek[];
  /** Teams still playing in each playoff week. */
  playoffTeams: ReadonlyMap<string, ReadonlySet<string>>;
  tenures: readonly { teamId: string; runs: DayRuns[] }[];
  /** Last day covered by the saved runs. */
  through: string;
  counted: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Today's rosters arrive with the morning Yahoo capture. */
  pendingDate: string | null;
}): RosterGrid {
  const runs = new Map(input.tenures.map((row) => [row.teamId, row.runs]));
  return {
    dates: [...input.dates],
    capacity: input.capacity,
    teams: input.teams.map((team) => ({
      ...team,
      counts: input.dates.map((date) => {
        const week = input.weeks.find(
          (row) => row.start <= date && date <= row.end,
        );
        const bracket = week && input.playoffTeams.get(week.id);
        if (!week || (week.playoffs && bracket?.size && !bracket.has(team.id)))
          return null;
        const direct = input.counted.get(date);
        if (direct) {
          const count = direct.get(team.id) ?? 0;
          return count === 0 && date === input.pendingDate ? null : count;
        }
        if (date > input.through) return null;
        return (runs.get(team.id) ?? []).filter((player) =>
          player.some(([from, to]) => from! <= date && date <= to!),
        ).length;
      }),
    })),
  };
}

type HealthMatchup = {
  weekId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  gameType?: string | null;
  isComplete?: boolean | null;
};
const record = (wins: number, losses: number, ties: number) =>
  [wins, losses, ...(ties ? [ties] : [])].join("-");

/** Compare stored regular-season records with completed matchup results. */
export function standingsDifferences(input: {
  weekIds: ReadonlySet<string>;
  usesLegacyTies: boolean;
  matchups: readonly HealthMatchup[];
  standings: readonly {
    teamId: string;
    wins: number;
    losses: number;
    ties: number;
  }[];
}): StandingsDifference[] {
  const played = input.matchups.filter(
    (matchup) => matchup.isComplete && input.weekIds.has(matchup.weekId),
  );
  return input.standings.flatMap(({ teamId, wins, losses, ties }) => {
    const totals = { W: 0, L: 0, T: 0 };
    for (const matchup of played) {
      const isHome = matchup.homeTeamId === teamId;
      if (!isHome && matchup.awayTeamId !== teamId) continue;
      const { code } = resolveTeamMatchupOutcome({
        ...matchup,
        isHome,
        usesLegacyTies: input.usesLegacyTies,
        teamScore: isHome ? matchup.homeScore : matchup.awayScore,
        opponentScore: isHome ? matchup.awayScore : matchup.homeScore,
      });
      if (code) totals[code]++;
    }
    const stored = record(wins, losses, ties);
    const expected = record(totals.W, totals.L, totals.T);
    return stored === expected ? [] : [{ teamId, stored, expected }];
  });
}

export function accuracy(days: readonly HealthDay[]) {
  const checked = days.reduce((sum, day) => sum + day.checked, 0);
  const differing = days.reduce((sum, day) => sum + day.differing, 0);
  return {
    checked,
    differing,
    share: checked ? (checked - differing) / checked : null,
  };
}

export function shortDate(date: string) {
  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(Date.parse(date));
}

/** Rounds down so a single difference never reads as 100%. */
export function percent(share: number | null, digits = 1) {
  if (share === null) return "-";
  const scale = 10 ** digits;
  return (
    (Math.floor(share * 100 * scale + 1e-9) / scale).toFixed(
      share === 1 ? 0 : digits,
    ) + "%"
  );
}

export const plural = (count: number, one: string, many = one + "s") =>
  `${count.toLocaleString("en-CA")} ${count === 1 ? one : many}`;

/** Data problems found by one check. Keys are stable while a problem lasts. */
export function dataIssues(
  days: readonly HealthDay[],
  report: HealthReport,
): HealthIssue[] {
  const issues: HealthIssue[] = [];
  const name = (teamId: string) =>
    report.rosters.teams.find((team) => team.id === teamId)?.name ?? "A team";
  for (const day of days) {
    if (day.differing && !day.closed)
      issues.push({
        key: `stats:${day.date}`,
        area: "stats",
        severity:
          day.missingLines >= 3 || day.differing > day.checked * 0.02
            ? "critical"
            : "warning",
        title: `Stats for ${shortDate(day.date)} differ from the NHL`,
        detail:
          `${day.differing} of ${plural(day.checked, "value")} differ` +
          (day.missingLines
            ? `, including ${plural(day.missingLines, "missing stat line")}.`
            : "."),
      });
    if (
      day.inPlay.since !== null &&
      day.checkedAt - day.inPlay.since > HOUR &&
      day.inPlay.stored < day.inPlay.players / 2
    )
      issues.push({
        key: `live:${day.date}`,
        area: "stats",
        severity: "warning",
        title: "Live stats are behind",
        detail: `${day.inPlay.stored} of ${plural(day.inPlay.players, "rostered player")} in today's games had stats an hour after puck drop.`,
      });
    if (day.unlinked.length)
      issues.push({
        key: `unlinked:${day.date}`,
        area: "stats",
        severity: "warning",
        title: `${plural(day.unlinked.length, "rostered player")} without an NHL ID`,
        detail: `${day.unlinked.slice(0, 5).join(", ")}. Their stats cannot be imported.`,
      });
    if (day.totals.length) {
      const teams = [...new Set(day.totals.map((row) => name(row.teamId)))];
      issues.push({
        key: `totals:${day.date}`,
        area: "totals",
        severity: "warning",
        title: `Team totals for ${shortDate(day.date)} do not add up`,
        detail: `${plural(day.totals.length, "total")} differ from the starters' stats: ${teams.join(", ")}.`,
      });
    }
  }
  const { rosters } = report;
  for (const state of ["missing", "short"] as const) {
    const found = rosters.teams.flatMap((team) =>
      team.counts.flatMap((count, index) =>
        rosterState(count, rosters.capacity) === state
          ? [`${team.name} ${shortDate(rosters.dates[index]!)}`]
          : [],
      ),
    );
    if (found.length)
      issues.push({
        key: `rosters:${state}`,
        area: "rosters",
        severity: state === "missing" ? "critical" : "warning",
        title:
          state === "missing"
            ? `${plural(found.length, "team roster")} missing`
            : `${plural(found.length, "team roster")} two or more players short`,
        detail:
          found.slice(0, 6).join(", ") +
          (found.length > 6 ? ` and ${found.length - 6} more.` : "."),
      });
  }
  if (report.standings?.differences.length)
    issues.push({
      key: "standings",
      area: "standings",
      severity: "critical",
      title: "Standings do not match the results",
      detail: report.standings.differences
        .map(
          (row) =>
            `${name(row.teamId)} shows ${row.stored}, results give ${row.expected}`,
        )
        .join("; "),
    });
  if (report.unscored.length)
    issues.push({
      key: "unscored",
      area: "standings",
      severity: "critical",
      title: "Finished matchups without a result",
      detail: report.unscored.join(", "),
    });
  return issues;
}

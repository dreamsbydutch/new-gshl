import type { Doc } from "../_generated/dataModel";

export const juniorsFeed =
  "https://api.thescore.com/wjhc/events?game_date.in=2026-12-26,2027-01-07";
const names: Record<string, string> = {
  CZE: "Czechia",
  NOR: "Norway",
  SWE: "Sweden",
  FIN: "Finland",
  CAN: "Canada",
  SUI: "Switzerland",
  USA: "USA",
  GER: "Germany",
  LAT: "Latvia",
  SVK: "Slovakia",
};
// IIHF order, independent of the provider's ordering and publication times.
const groups =
  "CZE-NOR SWE-FIN CAN-SUI USA-GER LAT-CZE SVK-SWE SUI-NOR GER-FIN SVK-USA CAN-LAT SUI-CZE FIN-USA NOR-CAN SWE-GER NOR-LAT GER-SVK LAT-SUI FIN-SVK CZE-CAN USA-SWE".split(
    " ",
  );
type Game = Omit<Doc<"intlGames">, "_id" | "_creationTime">;
type EventRow = {
  id: number;
  league: { slug: string };
  game_date: string;
  game_description?: string;
  status: string;
  event_status?: string;
  home_team: { abbreviation: string; api_uri: string };
  away_team: { abbreviation: string; api_uri: string };
  box_score?: {
    under_review: boolean;
    progress: {
      status: string;
      overtime: boolean;
      shootout: boolean;
      clock_label?: string;
      event_status?: string;
    };
    score: {
      home: { score: number };
      away: { score: number };
      winning_team: string;
    };
  };
};
function side(team: string, score: number, against: number, extra: boolean) {
  const won = score > against;
  return {
    team,
    score,
    result: won ? ("W" as const) : ("L" as const),
    points: extra ? (won ? 2 : 1) : won ? 3 : 0,
  };
}
export function juniorFinals(input: unknown): Game[] {
  if (!Array.isArray(input) || !input.length || input.length > 60)
    throw Error("Invalid World Juniors feed");
  const games: Game[] = [];
  for (const e of input as EventRow[]) {
    const b = e.box_score;
    if (
      e.status !== "final" ||
      b?.progress?.status !== "final" ||
      // The 2026 gold game retained a stale review flag after the official final.
      (b.under_review !== false &&
        (e.event_status !== "final" ||
          b.progress.event_status !== "final" ||
          !/^Final\b/.test(b.progress.clock_label ?? "")))
    )
      continue;
    const date = Date.parse(e.game_date);
    if (
      e.league.slug !== "wjhc" ||
      !(date >= Date.UTC(2026, 11, 26) && date < Date.UTC(2027, 0, 7))
    )
      continue;
    const home = e.home_team.abbreviation,
      away = e.away_team.abbreviation;
    const a = b.score.home.score,
      c = b.score.away.score;
    const ot = b.progress.shootout ? "SO" : b.progress.overtime ? "OT" : null;
    if (
      !Object.hasOwn(names, home) ||
      !Object.hasOwn(names, away) ||
      home === away ||
      ![a, c].every((x) => Number.isSafeInteger(x) && x >= 0) ||
      a === c ||
      typeof b.progress.shootout !== "boolean" ||
      typeof b.progress.overtime !== "boolean" ||
      (ot && Math.abs(a - c) !== 1) ||
      !b.score.winning_team ||
      b.score.winning_team !== (a > c ? e.home_team : e.away_team).api_uri
    )
      continue;
    const label = (e.game_description ?? "")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
    const phase =
      date < Date.UTC(2027, 0, 1, 12)
        ? "group"
        : label.includes("relegation")
          ? "relegation"
          : label.includes("quarterfinal")
            ? "quarter"
            : label.includes("semifinal")
              ? "semi"
              : label.includes("bronze")
                ? "bronze"
                : label.includes("gold")
                  ? "gold"
                  : null;
    if (!phase) continue;
    const group = groups.indexOf(home + "-" + away);
    if (phase === "group" && group < 0) continue;
    // Keep knockout slots stable even if the feed drops an earlier game.
    const hour = new Date(date).getUTCHours();
    const slot =
      phase === "group"
        ? group + 1
        : phase === "relegation"
          ? 21
          : phase === "quarter"
            ? hour < 10
              ? 25
              : hour < 20
                ? 22
                : hour < 23
                  ? 23
                  : 24
            : phase === "semi"
              ? hour < 10
                ? 27
                : 26
              : phase === "bronze"
                ? 28
                : 29;
    games.push({
      competition: "world-juniors",
      year: 2027,
      sourceRow: 1468 + slot,
      phase,
      teamA: side(names[home]!, a, c, !!ot),
      teamB: side(names[away]!, c, a, !!ot),
      ot,
    });
  }
  return games.sort((a, b) => a.sourceRow - b.sourceRow);
}

export function newFinals(existing: Game[], incoming: Game[]) {
  const additions: Game[] = [];
  for (const game of incoming) {
    const previous = [...existing, ...additions].find(
      (g) =>
        g.sourceRow === game.sourceRow ||
        (g.phase === game.phase &&
          [g.teamA.team, g.teamB.team].includes(game.teamA.team) &&
          [g.teamA.team, g.teamB.team].includes(game.teamB.team)),
    );
    if (!previous) additions.push(game);
    else if (
      previous.teamA.team !== game.teamA.team ||
      previous.teamB.team !== game.teamB.team ||
      previous.teamA.score !== game.teamA.score ||
      previous.teamB.score !== game.teamB.score ||
      previous.ot !== game.ot
    )
      throw Error("Conflicting World Juniors final " + game.sourceRow);
  }
  return additions;
}

import { groups, names, type EventRow } from "./junior-fixtures";
import { juniorStarts } from "./world-junior-schedule";
import type { InternationalGame } from "../../types/international";

export type Tournament = ReturnType<typeof juniorTournament>;
export type Game = Tournament["games"][number];
export type JuniorUpdate = {
  row: number;
  home: string;
  away: string;
  clock?: string;
  scores?: number[];
};
export type JuniorSnapshot = {
  at: number;
  updates: JuniorUpdate[];
  finals: InternationalGame[];
};

export function juniorUpdates(events: unknown): JuniorUpdate[] {
  if (!Array.isArray(events)) throw Error("Invalid schedule");
  const updates: JuniorUpdate[] = [];
  for (const e of events as EventRow[]) {
    if (
      e?.league?.slug !== "wjhc" ||
      !["pre_game", "in_progress"].includes(e.status)
    )
      continue;
    const home = names[e.home_team?.abbreviation],
      away = names[e.away_team?.abbreviation];
    const slot = juniorStarts.find(
      (s) => Math.abs(s.start - Date.parse(e.game_date)) < 3600000,
    );
    if (
      !slot ||
      typeof home !== "string" ||
      typeof away !== "string" ||
      home === away
    )
      continue;
    const pairing = groups[slot.row - 1469];
    if (
      pairing &&
      pairing !== e.home_team.abbreviation + "-" + e.away_team.abbreviation
    )
      continue;
    const box = e.box_score;
    const scores = [
      box?.score?.home?.score ?? NaN,
      box?.score?.away?.score ?? NaN,
    ];
    const live =
      e.status === "in_progress" &&
      box?.progress?.status === "in_progress" &&
      scores.every((n) => Number.isSafeInteger(n) && n >= 0);
    updates.push({
      row: slot.row,
      home,
      away,
      ...(live
        ? {
            scores,
            clock: String(box.progress.clock_label ?? "In progress").slice(
              0,
              32,
            ),
          }
        : {}),
    });
  }
  return updates;
}
const groupA = ["Sweden", "Finland", "USA", "Germany", "Slovakia"];
const groupB = ["Canada", "Czechia", "Switzerland", "Norway", "Latvia"];
function standings(teams: string[], games: InternationalGame[]) {
  const rows = teams.map((team) => {
    let w = 0,
      ow = 0,
      ol = 0,
      l = 0,
      gf = 0,
      ga = 0;
    for (const g of games) {
      const [a, b] =
        g.teamA.team === team ? [g.teamA, g.teamB] : [g.teamB, g.teamA];
      if (a.team !== team) continue;
      gf += a.score;
      ga += b.score;
      if (a.result === "W") {
        if (g.ot) ow++;
        else w++;
      } else if (g.ot) ol++;
      else l++;
    }
    return {
      team,
      w,
      ow,
      ol,
      l,
      gf,
      ga,
      gp: w + ow + ol + l,
      points: w * 3 + ow * 2 + ol,
      diff: gf - ga,
    };
  });
  // Resolve two-way ties by the direct result. For larger ties compare
  // points, differential and goals in the mini-table before overall totals.
  function rank(tied: typeof rows): typeof rows {
    if (tied.length < 2) return tied;
    const inTie = (name: string) => tied.some((r) => r.team === name);
    const matches = games.filter(
      (g) => inTie(g.teamA.team) && inTie(g.teamB.team),
    );
    if (matches.length === (tied.length * (tied.length - 1)) / 2) {
      const mini = tied.map((r) => {
        let points = 0,
          diff = 0,
          gf = 0;
        for (const g of matches)
          for (const a of [g.teamA, g.teamB])
            if (a.team === r.team) {
              points += a.points;
              gf += a.score;
              diff += 2 * a.score - g.teamA.score - g.teamB.score;
            }
        return { r, points, diff, gf };
      });
      for (const k of ["points", "diff", "gf"] as const) {
        const keys = [...new Set(mini.map((m) => m[k]))].sort((a, b) => b - a);
        if (keys.length > 1)
          return keys.flatMap((n) =>
            rank(mini.filter((m) => m[k] === n).map((m) => m.r)),
          );
      }
    }
    return [...tied].sort(
      (a, b) => b.diff - a.diff || b.gf - a.gf || a.team.localeCompare(b.team),
    );
  }
  return [...new Set(rows.map((r) => r.points))]
    .sort((a, b) => b - a)
    .flatMap((n) => rank(rows.filter((r) => r.points === n)));
}
export function juniorTournament(
  finals: InternationalGame[],
  updates: JuniorUpdate[],
) {
  const byRow = new Map(
    finals.filter((g) => g.year === 2027).map((g) => [g.sourceRow, g]),
  );
  const preliminary = [...byRow.values()].filter((g) => g.phase === "group");
  const tables = [groupA, groupB].map((teams) => standings(teams, preliminary));
  const games = juniorStarts.map(({ start, row }, i) => {
    const result = byRow.get(row);
    const update = result ? undefined : updates.find((u) => u.row === row);
    const pair = groups[i]?.split("-").map((code) => names[code]!);
    const home = result?.teamA.team ?? update?.home ?? pair?.[0];
    const away = result?.teamB.team ?? update?.away ?? pair?.[1];
    return {
      start,
      row,
      home,
      away,
      result,
      clock: update?.clock,
      scores: result
        ? [result.teamA.score, result.teamB.score]
        : update?.scores,
    };
  });
  const pools = [groupA, groupB].map((teams, i) => ({
    name: i ? "B" : "A",
    city: i ? "Edmonton" : "Red Deer",
    rows: tables[i]!,
    games: games.slice(0, 20).filter((g) => teams.includes(g.home!)),
  }));
  const [a, b] = pools;
  const crossover = [0, 1, 3, 2].map((i) => [
    a!.rows[i]!.team,
    b!.rows[3 - i]!.team,
  ]);
  if (preliminary.length === 20 && !games[20]!.home) {
    games[20]!.home = a!.rows[4]!.team;
    games[20]!.away = b!.rows[4]!.team;
  }
  const semis = games.slice(25, 27);
  for (const [index, result] of [
    [27, "L"],
    [28, "W"],
  ] as const) {
    if (games[index]!.home) continue;
    const teams = semis.map(
      (g) =>
        g.result &&
        (g.result.teamA.result === result
          ? g.result.teamA.team
          : g.result.teamB.team),
    );
    if (teams[0] && teams[1]) {
      games[index]!.home = teams[0];
      games[index]!.away = teams[1];
    }
  }
  return { pools, games, crossover, finished: byRow.size };
}

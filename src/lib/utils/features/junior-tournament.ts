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
function groupOutlooks(teams: string[], played: InternationalGame[]) {
  const n = teams.length;
  const idx = new Map(teams.map((t, i) => [t, i]));
  const basePts = new Array<number>(n).fill(0);
  const baseDiff = new Array<number>(n).fill(0);
  const baseGf = new Array<number>(n).fill(0);
  const playedH2H = Array.from({ length: n }, () => new Array<number>(n).fill(-1));
  const playedDiff = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const playedGf = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const remCount = new Array<number>(n).fill(n - 1);

  for (const g of played) {
    const a = idx.get(g.teamA.team);
    const b = idx.get(g.teamB.team);
    if (a === undefined || b === undefined) continue;
    basePts[a] = basePts[a]! + g.teamA.points;
    basePts[b] = basePts[b]! + g.teamB.points;
    baseDiff[a] = baseDiff[a]! + (g.teamA.score - g.teamB.score);
    baseDiff[b] = baseDiff[b]! + (g.teamB.score - g.teamA.score);
    baseGf[a] = baseGf[a]! + g.teamA.score;
    baseGf[b] = baseGf[b]! + g.teamB.score;
    playedH2H[a]![b] = g.teamA.points;
    playedH2H[b]![a] = g.teamB.points;
    playedDiff[a]![b] = g.teamA.score - g.teamB.score;
    playedDiff[b]![a] = g.teamB.score - g.teamA.score;
    playedGf[a]![b] = g.teamA.score;
    playedGf[b]![a] = g.teamB.score;
    remCount[a] = remCount[a]! - 1;
    remCount[b] = remCount[b]! - 1;
  }

  const remPairs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (playedH2H[i]![j] === -1) remPairs.push([i, j]);
    }
  }

  const maxPoints = teams.map((_, i) => basePts[i]! + remCount[i]! * 3);
  // With <= 2 games played in a 5-team round robin, every team can still finish 1-5.
  if (remPairs.length >= 8) {
    return new Map(
      teams.map((team, i) => [
        team,
        {
          minRank: 1,
          maxRank: n,
          maxPoints: maxPoints[i]!,
          status: "open" as const,
        },
      ]),
    );
  }

  const minRank = new Array<number>(n).fill(n);
  const maxRank = new Array<number>(n).fill(1);
  const pts = [...basePts];
  const h2h = playedH2H.map((row) => [...row]);

  function recordRange(group: number[], lo: number, hi: number) {
    for (const i of group) {
      if (lo < minRank[i]!) minRank[i] = lo;
      if (hi > maxRank[i]!) maxRank[i] = hi;
    }
  }

  function partitionBy(group: number[], scoreOf: (i: number) => number) {
    const sorted = [...group].sort((a, b) => scoreOf(b) - scoreOf(a));
    const buckets: number[][] = [];
    for (const i of sorted) {
      const last = buckets[buckets.length - 1];
      if (!last || scoreOf(last[0]!) !== scoreOf(i)) buckets.push([i]);
      else last.push(i);
    }
    return buckets;
  }

  function resolveTie(group: number[], startRank: number) {
    if (group.length === 1) {
      recordRange(group, startRank, startRank);
      return;
    }
    const miniPts = (i: number) => {
      let s = 0;
      for (const j of group) if (j !== i) s += h2h[i]![j]!;
      return s;
    };
    const byPts = partitionBy(group, miniPts);
    if (byPts.length > 1) {
      let rank = startRank;
      for (const sub of byPts) {
        resolveTie(sub, rank);
        rank += sub.length;
      }
      return;
    }
    // 3+ way tie with equal H2H points: fixed only if all mutual games are already final.
    let allMutualPlayed = true;
    for (let a = 0; a < group.length && allMutualPlayed; a++) {
      for (let b = a + 1; b < group.length; b++) {
        if (playedH2H[group[a]!]![group[b]!] === -1) {
          allMutualPlayed = false;
          break;
        }
      }
    }
    if (!allMutualPlayed) {
      recordRange(group, startRank, startRank + group.length - 1);
      return;
    }
    const byDiff = partitionBy(group, (i) => {
      let s = 0;
      for (const j of group) if (j !== i) s += playedDiff[i]![j]!;
      return s;
    });
    if (byDiff.length > 1) {
      let rank = startRank;
      for (const sub of byDiff) {
        resolveTie(sub, rank);
        rank += sub.length;
      }
      return;
    }
    const byGf = partitionBy(group, (i) => {
      let s = 0;
      for (const j of group) if (j !== i) s += playedGf[i]![j]!;
      return s;
    });
    if (byGf.length > 1) {
      let rank = startRank;
      for (const sub of byGf) {
        resolveTie(sub, rank);
        rank += sub.length;
      }
      return;
    }
    if (group.every((i) => remCount[i] === 0)) {
      const byOverall = partitionBy(
        group,
        (i) => baseDiff[i]! * 1000 + baseGf[i]!,
      );
      if (byOverall.length > 1) {
        let rank = startRank;
        for (const sub of byOverall) {
          recordRange(sub, rank, rank + sub.length - 1);
          rank += sub.length;
        }
        return;
      }
    }
    recordRange(group, startRank, startRank + group.length - 1);
  }

  const allIndices = Array.from({ length: n }, (_, i) => i);
  const splits: readonly [number, number][] = [
    [3, 0],
    [2, 1],
    [1, 2],
    [0, 3],
  ];

  function dfs(k: number) {
    if (k === remPairs.length) {
      let rank = 1;
      for (const bucket of partitionBy(allIndices, (i) => pts[i]!)) {
        resolveTie(bucket, rank);
        rank += bucket.length;
      }
      return;
    }
    const [a, b] = remPairs[k]!;
    for (const [pa, pb] of splits) {
      pts[a] = pts[a]! + pa;
      pts[b] = pts[b]! + pb;
      h2h[a]![b] = pa;
      h2h[b]![a] = pb;
      dfs(k + 1);
      pts[a] = pts[a] - pa;
      pts[b] = pts[b] - pb;
    }
    h2h[a]![b] = -1;
    h2h[b]![a] = -1;
  }

  dfs(0);

  return new Map(
    teams.map((team, i) => {
      const lo = minRank[i]!;
      const hi = maxRank[i]!;
      const status: "clinched" | "relegation" | "open" =
        lo === n ? "relegation" : hi <= 4 ? "clinched" : "open";
      return [
        team,
        {
          minRank: lo,
          maxRank: hi,
          maxPoints: maxPoints[i]!,
          status,
        },
      ];
    }),
  );
}

function standings(teams: string[], games: InternationalGame[]) {
  const outlooks = groupOutlooks(teams, games);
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
    const outlook = outlooks.get(team)!;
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
      minRank: outlook.minRank,
      maxRank: outlook.maxRank,
      maxPoints: outlook.maxPoints,
      status: outlook.status,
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
  const crossover = [
    [0, 3],
    [1, 2],
    [3, 0],
    [2, 1],
  ].map(([ia, ib]) => {
    const rowA = a!.rows[ia!]!;
    const rowB = b!.rows[ib!]!;
    const lockedA = rowA.minRank === ia! + 1 && rowA.maxRank === ia! + 1;
    const lockedB = rowB.minRank === ib! + 1 && rowB.maxRank === ib! + 1;
    return {
      seedA: `${ia! + 1}A`,
      seedB: `${ib! + 1}B`,
      teamA: rowA.team,
      teamB: rowB.team,
      lockedA,
      lockedB,
      locked: lockedA && lockedB,
    };
  });
  const relA = a!.rows.find((r) => r.minRank === 5)?.team;
  const relB = b!.rows.find((r) => r.minRank === 5)?.team;
  if (!games[20]!.result) {
    games[20]!.home ??= relA;
    games[20]!.away ??= relB;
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

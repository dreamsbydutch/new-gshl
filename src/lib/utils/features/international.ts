import type {
  Competition,
  InternationalAppearance,
  PlayerInternationalHistoryResult,
  InternationalGame,
  InternationalRecord,
} from "../../types/international";

export const competitionNames = {
  "best-on-best": "Best-on-Best",
  u18: "Men’s U18",
  "world-juniors": "World Juniors",
  "world-championship": "Men’s World Championship",
  olympics: "Men’s Olympics",
  "four-nations": "4 Nations Face-Off",
  "world-cup": "World Cup of Hockey",
  "summit-series": "Summit Series",
  "canada-cup": "Canada Cup",
} satisfies Record<Competition, string>;

export const tournamentGroups = [
  {
    label: "Best-on-Best",
    combined: true,
    events: [
      "olympics",
      "world-cup",
      "four-nations",
      "canada-cup",
      "summit-series",
    ],
  },
  {
    label: "IIHF World Championships",
    combined: false,
    events: ["u18", "world-juniors", "world-championship"],
  },
] as const;

export function parseCompetition(
  value: string | null,
): Competition | undefined {
  return value && Object.hasOwn(competitionNames, value)
    ? (value as Competition)
    : undefined;
}

// Only the original Best-on-Best archive uses year as the event identifier.
export const nhlOlympicYears = [1998, 2002, 2006, 2010, 2014, 2026];

export function seniorEvent(year: number): Competition | undefined {
  if (year === 2025) return "four-nations";
  if ([1972, 1974].includes(year)) return "summit-series";
  if ([1976, 1981, 1984, 1987, 1991].includes(year)) return "canada-cup";
  if ([1996, 2004, 2016].includes(year)) return "world-cup";
  if (nhlOlympicYears.includes(year)) return "olympics";
}

export function edition(competition: Competition, year: number) {
  const event =
    competition === "best-on-best" ? seniorEvent(year) : competition;
  if (competition === "best-on-best" && event === "world-cup")
    return year + " World Cup";
  return year + " " + competitionNames[event ?? competition];
}

export function playerTournamentHistory(
  appearances: readonly InternationalAppearance[],
): NonNullable<PlayerInternationalHistoryResult["groups"]> {
  return tournamentGroups.flatMap(({ label, combined }) => {
    const rows = appearances
      .flatMap((a) => {
        if (combined !== (a.competition === "best-on-best")) return [];
        const event =
          a.competition === "best-on-best"
            ? seniorEvent(a.year)
            : a.competition;
        if (!event) return [];
        let games = "Played";
        if (a.status === "rostered") games = "Roster only";
        else if (a.status === "didNotPlay") games = "Did not play";
        else if (!a.gpDisputed && !a.conflictingGamesPlayed) {
          if (a.gamesPlayed != null) games = String(a.gamesPlayed);
          else if (a.minimumGamesPlayed != null)
            games = a.minimumGamesPlayed + "+";
        }
        return [
          {
            year: a.year,
            tournament: competitionNames[event],
            team: a.team,
            games,
            played: a.status === "played",
          },
        ];
      })
      .sort(
        (a, b) => b.year - a.year || a.tournament.localeCompare(b.tournament),
      );
    return rows.length
      ? [{ label, rows, played: rows.filter((r) => r.played).length }]
      : [];
  });
}

// IIHF Guide & Record Book, All Medallists Year-by-Year, World Junior Championship.
// https://content-delivery-api.iihf.com/media/upzdr0kh/2027-iihf-gr-5-nov.pdf
// Before 1996 the archive lacks a full medal round. Use its historical team aliases.
const juniorPodiums: Record<number, readonly [string, string, string]> = {
  1977: ["Russia", "Canada", "Czechia"],
  1978: ["Russia", "Sweden", "Canada"],
  1979: ["Russia", "Czechia", "Sweden"],
  1980: ["Russia", "Finland", "Sweden"],
  1981: ["Sweden", "Finland", "Russia"],
  1982: ["Canada", "Czechia", "Finland"],
  1983: ["Russia", "Czechia", "Canada"],
  1984: ["Russia", "Finland", "Czechia"],
  1985: ["Canada", "Czechia", "Russia"],
  1986: ["Russia", "Canada", "USA"],
  1987: ["Finland", "Czechia", "Sweden"],
  1988: ["Canada", "Russia", "Finland"],
  1989: ["Russia", "Sweden", "Czechia"],
  1990: ["Canada", "Russia", "Czechia"],
  1991: ["Canada", "Russia", "Czechia"],
  1992: ["Russia", "Sweden", "USA"],
  1993: ["Canada", "Sweden", "Czechia"],
  1994: ["Canada", "Sweden", "Russia"],
  1995: ["Canada", "Russia", "Sweden"],
};

export function medalTable(
  competition: Competition,
  games: readonly InternationalGame[],
) {
  const byYear = new Map<number, InternationalGame[]>();
  for (const game of games) {
    const group = byYear.get(game.year) ?? [];
    group.push(game);
    byYear.set(game.year, group);
  }
  const rows = new Map<
    string,
    { team: string; gold: number[]; silver: number[]; bronze: number[] }
  >();
  function award(
    year: number,
    team: string,
    medal: "gold" | "silver" | "bronze",
  ) {
    if (!rows.has(team))
      rows.set(team, { team, gold: [], silver: [], bronze: [] });
    const row = rows.get(team)!;
    row[medal].push(year);
    rows.set(team, row);
  }
  for (const [year, group] of [...byYear].sort(([a], [b]) => b - a)) {
    const podium =
      competition === "world-juniors"
        ? juniorPodiums[year]
        : group.find((g) => g.podium)?.podium;
    if (podium?.[0] && podium[1] && podium[2]) {
      award(year, podium[0], "gold");
      award(year, podium[1], "silver");
      award(year, podium[2], "bronze");
      continue;
    }
    const wins = new Map<string, number>();
    for (const game of group) {
      if (game.phase !== "gold") continue;
      for (const side of [game.teamA, game.teamB]) {
        wins.set(
          side.team,
          (wins.get(side.team) ?? 0) + Number(side.result === "W"),
        );
      }
    }
    const [first, second] = [...wins].sort((a, b) => b[1] - a[1]);
    const series =
      ["best-on-best", "world-cup", "canada-cup"].includes(competition) &&
      [1976, 1984, 1987, 1991, 1996, 2016].includes(year);
    if (
      first &&
      second &&
      first[1] > second[1] &&
      first[1] >= (series ? 2 : 1)
    ) {
      award(year, first[0], "gold");
      award(year, second[0], "silver");
    }
    const bronze = group.find((g) => g.phase === "bronze");
    const winner =
      bronze && [bronze.teamA, bronze.teamB].find((s) => s.result === "W");
    if (winner) award(year, winner.team, "bronze");
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.gold.length - a.gold.length ||
      b.silver.length - a.silver.length ||
      b.bronze.length - a.bronze.length ||
      a.team.localeCompare(b.team),
  );
}

export function phaseName(phase: string) {
  const labels: Record<string, string> = {
    "1st rd": "First round",
    prelim: "Preliminary",
    quarter: "Quarterfinal",
    semi: "Semifinal",
    bronze: "Bronze medal",
    gold: "Final",
    fifth: "Fifth place",
    seventh: "Seventh place",
    summit: "Summit Series",
  };
  return labels[phase] ?? phase.charAt(0).toUpperCase() + phase.slice(1);
}

export function filterGames(
  games: readonly InternationalGame[],
  year: string,
  phase: string,
  team: string,
  opponent: string,
) {
  return games.filter((g) => {
    const teams = [g.teamA.team, g.teamB.team];
    return (
      (!year || String(g.year) === year) &&
      (!phase || phase === g.phase) &&
      (!team || teams.includes(team)) &&
      (!opponent || teams.includes(opponent))
    );
  });
}

export function teamRecords(
  games: readonly InternationalGame[],
  sort: Exclude<keyof InternationalRecord, "team"> = "points",
) {
  const records = new Map<string, InternationalRecord>();
  for (const { teamA, teamB } of games) {
    for (const [side, other] of [
      [teamA, teamB],
      [teamB, teamA],
    ] as const) {
      const { team, result, score, points } = side;
      const r = records.get(team) ?? {
        team,
        gp: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        gf: 0,
        ga: 0,
        diff: 0,
        points: 0,
        winPct: 0,
      };
      r.gp++;
      r.points += points;
      r.gf += score;
      r.ga += other.score;
      r.diff = r.gf - r.ga;
      if (result === "W") r.wins++;
      else if (result === "L") r.losses++;
      else r.ties++;
      r.winPct = (100 * r.wins) / r.gp;
      records.set(team, r);
    }
  }
  return [...records.values()].sort(
    (a, b) =>
      b[sort] - a[sort] ||
      b.diff - a.diff ||
      b.gf - a.gf ||
      a.team.localeCompare(b.team),
  );
}

const groups = [
  "Big Six",
  "Cinderellas",
  "Division 2",
  "Combined teams",
] as const;
function groupOf(team: string) {
  if (
    ["Canada", "Russia", "USA", "Sweden", "Finland", "Czechia"].includes(team)
  )
    return groups[0];
  if (["Slovakia", "Switzerland", "Germany"].includes(team)) return groups[1];
  if (["North America", "Europe"].includes(team)) return groups[3];
  return groups[2];
}
function emptySplit() {
  return { W: 0, L: 0, T: 0, Pts: 0, GF: 0, GA: 0 };
}
export function recordGrid(
  games: readonly InternationalGame[],
  focus: string,
  byOpponent: boolean,
) {
  const rows = new Map<string, Map<string, ReturnType<typeof emptySplit>>>();
  const teams = new Set<string>();
  const rounds = [
    "prelim",
    "consolation",
    "summit",
    "placement",
    "relegation",
    "championship",
    "group",
    "1st rd",
    "quarter",
    "semi",
    "seventh",
    "fifth",
    "bronze",
    "gold",
  ];
  for (const { teamA, teamB, phase } of games) {
    for (const [side, other] of [
      [teamA, teamB],
      [teamB, teamA],
    ] as const) {
      teams.add(side.team);
      function add(row: string, section: string) {
        const cells =
          rows.get(row) ?? new Map<string, ReturnType<typeof emptySplit>>();
        const stats = cells.get(section) ?? emptySplit();
        stats[side.result]++;
        stats.Pts += side.points;
        stats.GF += side.score;
        stats.GA += other.score;
        cells.set(section, stats);
        rows.set(row, cells);
      }
      for (const row of [side.team, groupOf(side.team)]) {
        add(row, "Overall");
        add(row, phase);
        add(row, groupOf(other.team));
      }
      if (side.team === focus) {
        add(other.team, "vs");
        add(groupOf(other.team), "vs");
      }
    }
  }
  const buckets = groups.filter((g) => rows.has(g));
  const order = [...teams].sort(
    (a, b) =>
      groups.indexOf(groupOf(a)) - groups.indexOf(groupOf(b)) ||
      (rows.get(b)?.get("Overall")?.Pts ?? 0) -
        (rows.get(a)?.get("Overall")?.Pts ?? 0) ||
      a.localeCompare(b),
  );
  const record = ["W", "L", "T", "GF", "GA"] as const;
  const sections = [
    { key: "vs", title: focus + " vs", fields: record },
    {
      key: "Overall",
      title: "Overall",
      fields: ["W", "L", "T", "Pts", "GF", "GA"] as const,
    },
    ...(byOpponent
      ? buckets.map((key) => ({ key, title: key, fields: record }))
      : rounds
          .filter((key) => games.some((g) => g.phase === key))
          .map((key) => ({
            key,
            title: phaseName(key),
            fields:
              rounds.indexOf(key) < 7
                ? (["W", "L", "T", "Pts"] as const)
                : (["W", "L"] as const),
          }))),
  ];
  return {
    sections,
    rows: [...order, ...buckets].map((team) => ({
      team,
      group: groups.find((g) => g === team) ?? groupOf(team),
      summary: !teams.has(team),
      cells: sections.map((section) => {
        const stats = rows.get(team)?.get(section.key);
        return section.fields.map((field) => stats?.[field] ?? null);
      }),
    })),
  };
}

export function historyFinishes(competition: Competition) {
  if (competition === "world-juniors" || competition === "u18") {
    return [
      "Champion",
      "Runner-up",
      "Third",
      "Fourth",
      "QF / Group exits",
      "Relegation winner",
      "Relegated",
    ] as const;
  }
  if (competition === "world-championship") {
    return [
      "Champion",
      "Runner-up",
      "Third",
      "Fourth",
      "Quarterfinal exits",
      "Group exits",
      "Relegation winner",
      "Relegated",
    ] as const;
  }
  return [
    "Champion",
    "Runner-up",
    "Third",
    "Fourth",
    "Semifinal exits",
    "Quarterfinal exits",
    "Group / 1st rd exits",
  ] as const;
}

function groupComponents(games: readonly InternationalGame[]) {
  const adj = new Map<string, Set<string>>();
  for (const g of games) {
    const a = g.teamA.team,
      b = g.teamB.team;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  }
  const seen = new Set<string>();
  const comps: string[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!seen.has(nxt)) {
          seen.add(nxt);
          stack.push(nxt);
        }
      }
    }
    comps.push(comp);
  }
  return comps;
}

function rankPool(teams: string[], pool: readonly InternationalGame[]) {
  const stats = new Map(
    teams.map((team) => [team, { team, pts: 0, diff: 0, gf: 0 }]),
  );
  for (const g of pool) {
    for (const [side, other] of [
      [g.teamA, g.teamB],
      [g.teamB, g.teamA],
    ] as const) {
      const st = stats.get(side.team);
      if (!st) continue;
      st.pts += side.points;
      st.diff += side.score - other.score;
      st.gf += side.score;
    }
  }
  function rankTied(tied: string[]): string[] {
    if (tied.length < 2) return tied;
    const h2h = new Map(tied.map((t) => [t, 0]));
    for (const g of pool) {
      if (tied.includes(g.teamA.team) && tied.includes(g.teamB.team)) {
        h2h.set(g.teamA.team, (h2h.get(g.teamA.team) ?? 0) + g.teamA.points);
        h2h.set(g.teamB.team, (h2h.get(g.teamB.team) ?? 0) + g.teamB.points);
      }
    }
    const h2hLevels = [...new Set(tied.map((t) => h2h.get(t) ?? 0))].sort(
      (a, b) => b - a,
    );
    if (h2hLevels.length > 1) {
      return h2hLevels.flatMap((lvl) =>
        rankTied(tied.filter((t) => (h2h.get(t) ?? 0) === lvl)),
      );
    }
    return [...tied].sort((a, b) => {
      const sa = stats.get(a)!;
      const sb = stats.get(b)!;
      return sb.diff - sa.diff || sb.gf - sa.gf || a.localeCompare(b);
    });
  }
  const pointLevels = [...new Set([...stats.values()].map((s) => s.pts))].sort(
    (a, b) => b - a,
  );
  return pointLevels.flatMap((pts) =>
    rankTied(teams.filter((t) => stats.get(t)!.pts === pts)),
  );
}

function iihfRelegation(
  competition: "world-juniors" | "u18" | "world-championship",
  year: number,
  teams: string[],
  matches: readonly InternationalGame[],
) {
  const rel = matches
    .filter((g) => g.phase === "relegation")
    .sort((a, b) => (a.sourceRow ?? 0) - (b.sourceRow ?? 0));
  if (!rel.length) {
    const group = matches.filter((g) => g.phase === "group");
    if (!group.length || teams.length < 2) {
      return { winners: [] as string[], relegated: [] as string[] };
    }
    if (competition === "world-juniors") {
      // Single-group round-robin years (1977, 1982-1994) relegated last place directly.
      // 1995 expanded 8->10; 2021-2022 had no relegation.
      if (year <= 1994) {
        return {
          winners: [] as string[],
          relegated: rankPool(teams, group).slice(-1),
        };
      }
      return { winners: [] as string[], relegated: [] as string[] };
    }
    if (competition === "world-championship") {
      // 1975 expanded 6->8; 2021 had no relegation due to COVID.
      if (year === 1975 || year === 2021) {
        return { winners: [] as string[], relegated: [] as string[] };
      }
      if (year >= 2012) {
        // Two 8-team preliminary groups: bottom team from each group is relegated.
        const comps = groupComponents(group);
        const relegated = comps.flatMap((comp) => {
          const compGames = group.filter(
            (g) => comp.includes(g.teamA.team) && comp.includes(g.teamB.team),
          );
          return rankPool(comp, compGames).slice(-1);
        });
        return { winners: [] as string[], relegated };
      }
      if (year <= 1974 || year === 1982) {
        return {
          winners: [] as string[],
          relegated: rankPool(teams, group).slice(-1),
        };
      }
    }
    return { winners: [] as string[], relegated: [] as string[] };
  }
  const relTeams = [
    ...new Set(rel.flatMap((g) => [g.teamA.team, g.teamB.team])),
  ];
  if (relTeams.length === 2) {
    const wins = new Map(relTeams.map((t) => [t, 0]));
    for (const g of rel) {
      if (g.teamA.result === "W")
        wins.set(g.teamA.team, (wins.get(g.teamA.team) ?? 0) + 1);
      if (g.teamB.result === "W")
        wins.set(g.teamB.team, (wins.get(g.teamB.team) ?? 0) + 1);
    }
    const [t1, t2] = relTeams;
    let winner =
      (wins.get(t1!) ?? 0) > (wins.get(t2!) ?? 0)
        ? t1!
        : (wins.get(t2!) ?? 0) > (wins.get(t1!) ?? 0)
          ? t2!
          : "";
    if (!winner) {
      const last = rel[rel.length - 1]!;
      winner = last.teamA.result === "W" ? last.teamA.team : last.teamB.team;
    }
    return {
      winners: [winner],
      relegated: relTeams.filter((t) => t !== winner),
    };
  }
  const pairKey = (a: string, b: string) => [a, b].sort().join("/");
  const played = new Set(rel.map((g) => pairKey(g.teamA.team, g.teamB.team)));
  const carry = matches.filter(
    (g) =>
      g.phase === "group" &&
      relTeams.includes(g.teamA.team) &&
      relTeams.includes(g.teamB.team) &&
      !played.has(pairKey(g.teamA.team, g.teamB.team)),
  );
  const ranked = rankPool(relTeams, [...rel, ...carry]);
  let relegatedCount = 1;
  if (competition === "world-juniors") {
    relegatedCount = year >= 2003 && year <= 2011 ? 2 : 1;
  } else if (competition === "u18") {
    relegatedCount =
      year === 2001
        ? 0
        : year === 2002
          ? 3
          : year >= 2003 && year <= 2011
            ? 2
            : 1;
  } else {
    relegatedCount =
      year === 1991 || year === 1999
        ? 0
        : year === 1976 || year === 1998 || (year >= 2001 && year <= 2011)
          ? 2
          : 1;
  }
  return {
    winners: ranked.slice(0, ranked.length - relegatedCount),
    relegated: relegatedCount
      ? ranked.slice(ranked.length - relegatedCount)
      : [],
  };
}

export function tournamentHistory(
  competition: Competition,
  games: readonly InternationalGame[],
) {
  const medals = medalTable(competition, games);
  return [...new Set(games.map((g) => g.year))]
    .sort((a, b) => b - a)
    .map((year) => {
      const matches = games.filter((g) => g.year === year);
      const teams = [
        ...new Set(matches.flatMap((g) => [g.teamA.team, g.teamB.team])),
      ].sort();
      const summit =
        competition === "summit-series" ||
        (competition === "best-on-best" && year <= 1974);
      const finals = matches.filter((g) =>
        summit
          ? [g.teamA.team, g.teamB.team].sort().join("/") === "Canada/Russia"
          : g.phase === "gold",
      );
      const wins = (name: string) =>
        finals.filter((g) =>
          [g.teamA, g.teamB].some((s) => s.team === name && s.result === "W"),
        ).length;
      const pair =
        wins("Canada") === wins("Russia")
          ? []
          : ["Canada", "Russia"].sort((a, b) => wins(b) - wins(a));
      const medal = (color: "gold" | "silver" | "bronze") =>
        medals.find((m) => m[color].includes(year))?.team;
      const winner = summit ? pair[0] : medal("gold"),
        second = summit ? pair[1] : medal("silver");
      const losers = (phase: string) =>
        matches
          .filter((g) => g.phase === phase)
          .flatMap((g) =>
            [g.teamA, g.teamB]
              .filter((s) => s.result === "L")
              .map((s) => s.team),
          );
      const remaining = new Set(teams);
      function take(names: (string | undefined)[], series = false) {
        return names.flatMap((team) =>
          team && remaining.delete(team)
            ? [
                {
                  team,
                  label:
                    series && finals.length > 1
                      ? team + " (" + wins(team) + ")"
                      : team,
                },
              ]
            : [],
        );
      }
      const champRound = [
        ...new Set(
          matches
            .filter((g) => g.phase === "championship")
            .flatMap((g) => [g.teamA.team, g.teamB.team]),
        ),
      ];
      const hasBronze = matches.some((g) => g.phase === "bronze");
      const fourthCandidates = hasBronze ? losers("bronze") : champRound;
      const cells =
        competition === "world-juniors" || competition === "u18"
          ? (() => {
              const rel = iihfRelegation(competition, year, teams, matches);
              const champ = take([winner], true);
              const runner = take([second], true);
              const third = take([medal("bronze")]);
              const fourth = take(fourthCandidates);
              const relWin = take(rel.winners);
              const relOut = take(rel.relegated);
              const qfExits = take(losers("quarter"));
              const groupExits = winner ? take([...remaining]) : [];
              return [
                champ,
                runner,
                third,
                fourth,
                [...qfExits, ...groupExits],
                relWin,
                relOut,
              ];
            })()
          : competition === "world-championship"
            ? (() => {
                const rel = iihfRelegation(competition, year, teams, matches);
                const champ = take([winner], true);
                const runner = take([second], true);
                const third = take([medal("bronze")]);
                const fourth = take(fourthCandidates);
                const relWin = take(rel.winners);
                const relOut = take(rel.relegated);
                const qfExits = take(losers("quarter"));
                const groupExits = winner ? take([...remaining]) : [];
                return [
                  champ,
                  runner,
                  third,
                  fourth,
                  qfExits,
                  groupExits,
                  relWin,
                  relOut,
                ];
              })()
            : (() => {
                const champ = take([winner], true);
                const runner = take([second], true);
                const third = take([medal("bronze")]);
                const fourth = take(losers("bronze"));
                const semiExits = take(losers("semi"));
                const qfExits = take(losers("quarter"));
                const firstRdExits = take(losers("1st rd"));
                const groupExits = winner ? take([...remaining]) : [];
                return [
                  champ,
                  runner,
                  third,
                  fourth,
                  semiExits,
                  qfExits,
                  [...firstRdExits, ...groupExits],
                ];
              })();
      return {
        year,
        title: edition(competition, year).slice(5),
        count: teams.length,
        cells,
      };
    });
}

export type PoolStandingRow = {
  team: string;
  gp: number;
  w: number;
  ow: number;
  ol: number;
  t: number;
  l: number;
  gf: number;
  ga: number;
  diff: number;
  points: number;
};

export type EditionPool = {
  name: string;
  hasTies: boolean;
  rows: PoolStandingRow[];
  games: InternationalGame[];
};

export type EditionLayout = {
  total: number;
  prelim: EditionPool[];
  groups: EditionPool[];
  championship: EditionPool | null;
  consolation: InternationalGame[];
  summit: InternationalGame[];
  relegation: {
    rows: PoolStandingRow[];
    hasTies: boolean;
    games: InternationalGame[];
  } | null;
  playoffs: {
    firstRound: InternationalGame[];
    quarters: InternationalGame[];
    semis: InternationalGame[];
    medals: InternationalGame[];
    placement: InternationalGame[];
  } | null;
};

function poolStandings(
  teams: string[],
  games: readonly InternationalGame[],
): { rows: PoolStandingRow[]; hasTies: boolean } {
  const byTeam = new Map<string, PoolStandingRow>(
    teams.map((team) => [
      team,
      {
        team,
        gp: 0,
        w: 0,
        ow: 0,
        ol: 0,
        t: 0,
        l: 0,
        gf: 0,
        ga: 0,
        diff: 0,
        points: 0,
      },
    ]),
  );
  let hasTies = false;
  for (const g of games) {
    for (const [side, other] of [
      [g.teamA, g.teamB],
      [g.teamB, g.teamA],
    ] as const) {
      const r = byTeam.get(side.team);
      if (!r) continue;
      r.gp++;
      r.gf += side.score;
      r.ga += other.score;
      r.diff = r.gf - r.ga;
      r.points += side.points;
      if (side.result === "T") {
        r.t++;
        hasTies = true;
      } else if (side.result === "W") {
        if (g.ot) r.ow++;
        else r.w++;
      } else if (g.ot) {
        r.ol++;
      } else {
        r.l++;
      }
    }
  }
  const ordered = rankPool(teams, games);
  return {
    rows: ordered.map((team) => byTeam.get(team)!),
    hasTies,
  };
}

function buildPools(
  games: readonly InternationalGame[],
  singleLabel: string,
  prefix: string,
): EditionPool[] {
  if (!games.length) return [];
  const sorted = [...games].sort(
    (a, b) => (a.sourceRow ?? 0) - (b.sourceRow ?? 0),
  );
  const comps = groupComponents(sorted).sort((a, b) => {
    const firstA = sorted.find((g) => a.includes(g.teamA.team))?.sourceRow ?? 0;
    const firstB = sorted.find((g) => b.includes(g.teamA.team))?.sourceRow ?? 0;
    return firstA - firstB;
  });
  return comps.map((comp, i) => {
    const compGames = sorted.filter(
      (g) => comp.includes(g.teamA.team) && comp.includes(g.teamB.team),
    );
    const { rows, hasTies } = poolStandings(comp, compGames);
    return {
      name:
        comps.length > 1
          ? `${prefix} ${String.fromCharCode(65 + i)}`
          : singleLabel,
      hasTies,
      rows,
      games: compGames,
    };
  });
}

export function editionView(
  games: readonly InternationalGame[],
): EditionLayout {
  const ordered = [...games].sort(
    (a, b) => (a.sourceRow ?? 0) - (b.sourceRow ?? 0),
  );
  const byPhase = (phase: string) => ordered.filter((g) => g.phase === phase);
  const prelim = buildPools(byPhase("prelim"), "Preliminary round", "Prelim");
  const groups = buildPools(byPhase("group"), "Group stage", "Group");
  const champGames = byPhase("championship");
  const champTeams = [
    ...new Set(champGames.flatMap((g) => [g.teamA.team, g.teamB.team])),
  ];
  const championship = champGames.length
    ? {
        name: "Championship round",
        ...poolStandings(champTeams, champGames),
        games: champGames,
      }
    : null;
  const consolation = byPhase("consolation");
  const summit = byPhase("summit");

  const relGames = byPhase("relegation");
  let relegation: EditionLayout["relegation"] = null;
  if (relGames.length) {
    const relTeams = [
      ...new Set(relGames.flatMap((g) => [g.teamA.team, g.teamB.team])),
    ];
    if (relTeams.length > 2) {
      const pairKey = (a: string, b: string) => [a, b].sort().join("/");
      const played = new Set(
        relGames.map((g) => pairKey(g.teamA.team, g.teamB.team)),
      );
      const carry = ordered.filter(
        (g) =>
          g.phase === "group" &&
          relTeams.includes(g.teamA.team) &&
          relTeams.includes(g.teamB.team) &&
          !played.has(pairKey(g.teamA.team, g.teamB.team)),
      );
      const { rows, hasTies } = poolStandings(relTeams, [
        ...relGames,
        ...carry,
      ]);
      relegation = { rows, hasTies, games: relGames };
    } else {
      relegation = { rows: [], hasTies: false, games: relGames };
    }
  }

  const firstRound = byPhase("1st rd");
  const quarters = byPhase("quarter");
  const semis = byPhase("semi");
  const medals = [...byPhase("gold"), ...byPhase("bronze")];
  const placement = [...byPhase("fifth"), ...byPhase("seventh")];
  const hasPlayoffs =
    firstRound.length > 0 ||
    quarters.length > 0 ||
    semis.length > 0 ||
    medals.length > 0 ||
    placement.length > 0;

  return {
    total: ordered.length,
    prelim,
    groups,
    championship,
    consolation,
    summit,
    relegation,
    playoffs: hasPlayoffs
      ? { firstRound, quarters, semis, medals, placement }
      : null,
  };
}

export type ArchiveKey =
  | "best-on-best"
  | "world-juniors"
  | "world-championship"
  | "u18";
export type ArchiveCache = Partial<Record<ArchiveKey, InternationalGame[]>>;

export function archiveKeys(competition: Competition): ArchiveKey[] {
  switch (competition) {
    case "world-juniors":
    case "world-championship":
    case "u18":
      return [competition];
    case "best-on-best":
    case "olympics":
    case "world-cup":
    case "four-nations":
    case "canada-cup":
    case "summit-series":
      return ["best-on-best"];
  }
}

export function competitionGames(
  competition: Competition,
  cache: ArchiveCache,
) {
  const keys = archiveKeys(competition);
  if (keys.some((key) => !cache[key])) return undefined;
  return keys
    .flatMap((key) => {
      const games = cache[key] ?? [];
      if (key !== "best-on-best") return games;
      return games.filter((g) => {
        const event = seniorEvent(g.year);
        return event && (competition === key || event === competition);
      });
    })
    .sort((a, b) => b.year - a.year || (b.sourceRow ?? 0) - (a.sourceRow ?? 0));
}

export const tournamentDateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "America/Toronto",
});

export const tournamentTimeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Toronto",
});

export function teamLabel(team: string) {
  return team === "USA" ? "United States" : team;
}

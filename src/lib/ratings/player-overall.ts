import { marketForYear, nhlSeasonValue, seasonAnchor } from "./fantasy-market";
import {
  adjustForSpotStarts,
  nhlSeasonGames,
  nhlSeasonWeeks,
  rating,
  skaterImpact,
  skaterKeys,
  value as impactValue,
} from "./nhl-fantasy-impact";
import {
  forwardMarket,
  gamesAvailable,
  goalieValueShare,
  positionMask,
  type KeeperLine,
  type KeeperSource,
} from "./keeper-salary";

/** A player's Overall: what the player gives a GSHL team right now.
 *
 * It values a healthy season at present scoring rates on the same scale as
 * Contract Value. Age, future seasons and contracts never enter, so the two
 * ratings differ only by what the keeper forecast expects to change. */
type SeasonLine = Omit<KeeperLine, "_id" | "seasonId">;
type Stat = Exclude<keyof SeasonLine, "playerId" | "posGroup" | "year">;

// How much one game counts from this season and each of the three before it.
// Fitted to the four weeks that followed. See RATINGS-VALIDATION.md.
export const overallSeasonWeights = Object.freeze({
  skater: [1, 0.35, 0.14, 0.06],
  goalie: [1, 0.5, 0.275, 0.15],
});
// A newcomer's usual rates per game, mixed in so a hot week is not a star.
const newcomerGames = 8;
const newcomer = {
  F: { G: 0.134, A: 0.194, PPP: 0.053, SOG: 1.25, HIT: 1.35, BLK: 0.48 },
  D: { G: 0.057, A: 0.191, PPP: 0.037, SOG: 1.04, HIT: 1.03, BLK: 1.14 },
};
const usualGoalie = { games: 20, W: 0.45, SA: 27.4, TOI: 56.7 };
const usualSaves = { shots: 800, percentage: 0.9 };
// Starts settle slowly, so last season's share counts as this many games.
const priorStartGames = 15;
// Share of the club's games a regular starting goalie plays.
const starterShare = 0.6;
// Six active forward slots plus utility out of nine rostered forwards.
// Locked-in starters play virtually all healthy games; depth/bench forwards
// only crack a GSHL lineup on open nights.
const forwardBenchStartShare = 7 / 9;
const forwardStarters = 126;
const forwardFringe = 14;
// 14 teams x 3.5 active defense slots (3 D + shared utility).
const defenseStarters = 49;
const defenseFringe = 14;
const forwardIdleRates = [
  newcomer.F.G,
  newcomer.F.A,
  newcomer.F.G + newcomer.F.A,
  newcomer.F.PPP,
  newcomer.F.SOG,
  newcomer.F.HIT,
  newcomer.F.BLK,
] as const;

const weigh = (rows: readonly SeasonLine[], year: number) => {
  const weights =
    overallSeasonWeights[rows[0]?.posGroup === "G" ? "goalie" : "skater"];
  return (key: Stat) =>
    rows.reduce(
      (sum, row) =>
        sum + (weights[year - row.year] ?? 0) * Number(row[key] ?? 0),
      0,
    );
};

function presentSkaterRates(rows: readonly SeasonLine[], year: number) {
  const { posGroup } = rows[0]!;
  if (posGroup === "G") throw Error("Skater lines required");
  const total = weigh(rows, year);
  const den = total("GP") + newcomerGames;
  const g = (total("G") + newcomerGames * newcomer[posGroup].G) / den;
  const a = (total("A") + newcomerGames * newcomer[posGroup].A) / den;
  return [
    g,
    a,
    g + a,
    (total("PPP") + newcomerGames * newcomer[posGroup].PPP) / den,
    (total("SOG") + newcomerGames * newcomer[posGroup].SOG) / den,
    (total("HIT") + newcomerGames * newcomer[posGroup].HIT) / den,
    (total("BLK") + newcomerGames * newcomer[posGroup].BLK) / den,
  ];
}

/** Wins above replacement over a healthy season at a skater's present rates. */
export function presentSkaterValue(rows: readonly SeasonLine[], year: number) {
  const { playerId, posGroup } = rows[0]!;
  if (posGroup === "G") throw Error("Skater lines required");
  const total = weigh(rows, year);
  const GP = nhlSeasonGames(year);
  const line = Object.fromEntries(
    Object.entries(newcomer[posGroup]).map(([key, rate]) => [
      key,
      (GP * (total(key as Stat) + newcomerGames * rate)) /
        (total("GP") + newcomerGames),
    ]),
  );
  return nhlSeasonValue(
    { playerId, posGroup, GP, ...line, P: line.G! + line.A! },
    year,
    "keeper",
  );
}

/** The same for a goalie who plays this share of the club's games. */
export function presentGoalieValue(
  rows: readonly SeasonLine[],
  year: number,
  share: number,
) {
  const total = weigh(rows, year);
  const GP = Math.round(share * nhlSeasonGames(year));
  if (!GP) return 0;
  const perGame = (key: "W" | "SA" | "TOI") =>
    (total(key) + usualGoalie.games * usualGoalie[key]) /
    (total("GP") + usualGoalie.games);
  const { shots, percentage } = usualSaves;
  const saved = (total("SV") + shots * percentage) / (total("SA") + shots);
  const SA = GP * perGame("SA");
  const withWins = (W: number) =>
    nhlSeasonValue(
      {
        playerId: rows[0]!.playerId,
        posGroup: "G",
        GP,
        W,
        SA,
        SV: SA * saved,
        GA: SA * (1 - saved),
        TOI: GP * perGame("TOI"),
      },
      year,
      "keeper",
    );
  // The goalie market counts whole wins, so blend the two around the estimate.
  const wins = Math.min(GP, GP * perGame("W"));
  const low = Math.floor(wins),
    part = wins - low;
  return (
    goalieValueShare *
    ((1 - part) * withWins(low) + (part ? part * withWins(low + 1) : 0))
  );
}

/** Overall and its league-wide rank for everyone on the keeper board. */
export function overallBoard(source: KeeperSource) {
  const { year, players, lines, games } = source;
  const clubs = Object.values(games);
  const elapsed = clubs.reduce((sum, n) => sum + n, 0) / clubs.length;
  const history = new Map<string, KeeperLine[]>();
  const current = new Set<string>();
  for (const row of lines) {
    if (row.year === year) current.add(row.playerId);
    if (!row.GP) continue;
    const rows = history.get(row.playerId) ?? [];
    rows.push(row);
    history.set(row.playerId, rows);
  }
  // Time a player is not playing counts as a newcomer's forward line, so an
  // idle player never passes one who helps.
  const idleValue = presentSkaterValue(
    [{ playerId: "idle", posGroup: "F", year, GP: 0 }],
    year,
  );
  const { model, sample } = marketForYear(year);
  const seasonGP = nhlSeasonGames(year);
  const seasonWeeks = nhlSeasonWeeks(year);
  const scoreSkaterRates = (
    rates: readonly number[],
    replacement: readonly number[],
    gamesPlayed = seasonGP,
  ) => {
    const delta = skaterKeys.map(
      (_, i) => ((rates[i]! - replacement[i]!) * gamesPlayed) / seasonWeeks,
    );
    return impactValue(
      skaterImpact(
        adjustForSpotStarts(delta, model.spotStarts, "keeper"),
        sample,
      ),
      model.leverage,
    );
  };
  const candidates = players
    .filter((p) => p.isActive || current.has(p._id))
    .map((p) => {
      const seasons = (history.get(p._id) ?? []).sort(
        (a, b) => b.year - a.year,
      );
      const latest = seasons[0];
      // The keeper board ignores anything older than five seasons too.
      if (!latest || latest.year <= year - 5)
        return {
          playerId: p._id,
          bits: 0,
          group: "none" as const,
          value: null as number | null,
        };
      const { posGroup } = latest;
      const rows = seasons.filter((r) => r.posGroup === posGroup);
      const now = latest.year === year ? latest : undefined;
      // Someone who has not played this season fades as it goes on, as on the
      // keeper board. Nothing is assumed about why.
      let playing = now
        ? 1
        : Math.pow(0.5, year - latest.year - 1 + elapsed / 82);
      if (posGroup === "F" || posGroup === "D") {
        const rates = presentSkaterRates(rows, year);
        return {
          playerId: p._id,
          bits: posGroup === "F" ? positionMask(p.nhlPos ?? []) : 0,
          group: posGroup,
          rates,
          playing,
          seed:
            playing * scoreSkaterRates(rates, model[posGroup]) +
            (1 - playing) * idleValue,
        };
      }
      const before = rows.find((r) => r.year === year - 1);
      const usual = before ? before.GP / nhlSeasonGames(before.year) : 0;
      const available = gamesAvailable(now?.nhlTeam, games, elapsed);
      const share = Math.min(
        1,
        ((now?.GP ?? 0) + priorStartGames * usual) /
          (available + priorStartGames),
      );
      const value = presentGoalieValue(rows, year, share);
      playing *= Math.min(1, share / starterShare);
      return {
        playerId: p._id,
        bits: 0,
        group: "G" as const,
        value: value + (1 - playing) * idleValue,
      };
    });
  // Evaluate regressed present skater rates against the present-rate fringe
  // (#127-#140 F, #50-#63 D) rather than a single unregressed historical
  // season, and scale depth forwards by realistic GSHL active-slot start share.
  const presentReplacement = (
    group: "F" | "D",
    starters: number,
    fringeSize: number,
  ) => {
    const ordered = candidates
      .filter(
        (c): c is Extract<(typeof candidates)[number], { group: "F" | "D" }> =>
          c.group === group,
      )
      .sort((a, b) => b.seed - a.seed || a.playerId.localeCompare(b.playerId));
    const fringe = ordered.slice(starters, starters + fringeSize);
    return fringe.length === fringeSize
      ? skaterKeys.map(
          (_, i) =>
            fringe.reduce((sum, s) => sum + s.rates[i]!, 0) / fringe.length,
        )
      : model[group];
  };
  const forwardReplacement = presentReplacement(
    "F",
    forwardStarters,
    forwardFringe,
  );
  const defenseReplacement = presentReplacement(
    "D",
    defenseStarters,
    defenseFringe,
  );
  const scoreForward = (rates: readonly number[]) => {
    const full = scoreSkaterRates(rates, forwardReplacement, seasonGP);
    const startShare =
      forwardBenchStartShare +
      (1 - forwardBenchStartShare) / (1 + Math.exp(-3 * full));
    return scoreSkaterRates(rates, forwardReplacement, seasonGP * startShare);
  };
  const forwardIdleValue = scoreForward(forwardIdleRates);
  const valued = candidates.map((c) => {
    if (c.group === "F")
      return {
        playerId: c.playerId,
        bits: c.bits,
        forward: true,
        value:
          c.playing * scoreForward(c.rates) +
          (1 - c.playing) * forwardIdleValue,
      };
    if (c.group === "D")
      return {
        playerId: c.playerId,
        bits: 0,
        forward: false,
        value:
          c.playing * scoreSkaterRates(c.rates, defenseReplacement) +
          (1 - c.playing) * idleValue,
      };
    return {
      playerId: c.playerId,
      bits: 0,
      forward: false,
      value: c.value,
    };
  });
  const market = forwardMarket(
    valued.flatMap(({ bits, forward, value }) =>
      forward && value !== null && value !== undefined ? [{ bits, value }] : [],
    ),
  );
  const graded = valued.map(({ playerId, bits, value }) => {
    if (value === null || value === undefined)
      return { playerId, currentRating: null };
    const { scarcity, flex } = market[bits]!;
    return {
      playerId,
      currentRating: rating(
        value + Math.max(0, value) * (scarcity + flex),
        seasonAnchor,
      ),
    };
  });
  const ranks = new Map<number, number>();
  graded
    .flatMap((r) => r.currentRating ?? [])
    .sort((a, b) => b - a)
    .forEach((grade, i) => ranks.has(grade) || ranks.set(grade, i + 1));
  return new Map(
    graded.map(({ playerId, currentRating }) => [
      playerId,
      {
        currentRating,
        currentRk: currentRating === null ? null : ranks.get(currentRating)!,
      },
    ]),
  );
}

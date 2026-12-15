import {
  contexts,
  efficiencyBlend,
  evaluate,
  fit,
  goalieKeys,
  policy,
  rating,
  skaterKeys,
  value,
  type Game,
  type Line,
} from "../../runtime/nhl-fantasy-impact";
import { rankRowsWithRankingEngine } from "./ranking-engine";

type Player = Line & {
  name?: string;
  GS?: number;
  SVP?: number;
  GAA?: number;
  seasonRating?: number;
};
type Season = { year: number; teams: number; players: Player[] };
export type PreviewInput = {
  games: (Game & { id: string })[];
  seasons: Season[];
};

function counts(row: object, keys: readonly string[]) {
  for (const key of keys) {
    const n = Reflect.get(row, key);
    if (!Number.isFinite(n) || n < 0 || (key !== "TOI" && !Number.isInteger(n)))
      throw Error("Invalid count: " + key);
  }
}
function validate(input: PreviewInput) {
  const seen = new Set<string>();
  for (const g of input.games) {
    if (
      !g.id ||
      seen.has(g.id) ||
      !Number.isInteger(g.year) ||
      !Number.isInteger(g.margin) ||
      Math.abs(g.margin) > 10
    )
      throw Error("Invalid or duplicate matchup");
    seen.add(g.id);
    for (const t of [g.home, g.away]) {
      counts(t, [...skaterKeys, "SA", "GA", "SV", "TOI", "W"]);
      if (
        t.P !== t.G + t.A ||
        typeof t.qualified !== "boolean" ||
        (t.qualified && (!t.TOI || !t.SA))
      )
        throw Error("Invalid matchup side");
    }
  }
  if (!input.seasons.length) throw Error("Missing seasons");
  const years = new Set<number>();
  for (const s of input.seasons) {
    if (years.has(s.year) || !Number.isInteger(s.year))
      throw Error("Invalid or duplicate season");
    years.add(s.year);
    const ids = new Set<string>();
    for (const p of s.players) {
      if (
        !p.playerId ||
        ids.has(p.playerId) ||
        !["F", "D", "G"].includes(p.posGroup)
      )
        throw Error("Missing or duplicate player or invalid position");
      ids.add(p.playerId);
      counts(p, ["GP"]);
      if (!p.GP || p.GP > 104) throw Error("Expected a played NHL season");
      if (p.posGroup === "G") {
        counts(p, ["W", "GA", "SV", "SA", "TOI", "GS"]);
        if (!p.TOI || p.W > p.GP || p.SV > p.SA || Number(p.GS) > p.GP)
          throw Error("Invalid goalie workload");
      } else {
        counts(p, skaterKeys);
        if (p.P !== p.G + p.A || p.PPP > p.P)
          throw Error("Inconsistent scoring totals");
      }
    }
  }
}

async function baseline(s: Season) {
  const seasonId = String(s.year);
  const rows = s.players.map((p) => ({
    ...p,
    id: p.playerId,
    seasonId,
    ...(p.posGroup === "G"
      ? {
          SVP: p.SVP ?? (p.SA ? Number((p.SV / p.SA).toFixed(5)) : 0),
          GAA: p.GAA ?? Number(((60 * p.GA) / p.TOI).toFixed(5)),
        }
      : {}),
  }));
  const result = await rankRowsWithRankingEngine(rows, {
    dataModelName: "PlayerNHL",
    legacyNhlComparison: true,
    mutate: false,
    dataContext: { seasonRows: [{ id: seasonId }], playerNhlRows: rows },
  });
  return new Map(result.map((p) => [String(p.id), Number(p.seasonRating)]));
}

function ranks(values: number[]) {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const out: number[] = [];
  for (let i = 0; i < order.length; ) {
    let end = i + 1;
    while (end < order.length && order[end].v === order[i].v) end++;
    for (let j = i; j < end; j++) out[order[j].i] = (i + 1 + end) / 2;
    i = end;
  }
  return out;
}
export function spearman(a: number[], b: number[]) {
  const x = ranks(a),
    y = ranks(b),
    mid = (a.length + 1) / 2;
  let xy = 0,
    xx = 0,
    yy = 0;
  for (let i = 0; i < x.length; i++) {
    xy += (x[i] - mid) * (y[i] - mid);
    xx += (x[i] - mid) ** 2;
    yy += (y[i] - mid) ** 2;
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}
export async function preview(input: PreviewInput) {
  validate(input);
  const folds = [];
  // 2022-23 99th percentile, calibrated against 2020-21 and 2021-22.
  const anchor = 1.8381563645880168;
  for (const s of [...input.seasons].sort((a, b) => a.year - b.year)) {
    const training = input.games.filter((g) => g.year < s.year);
    const testing = input.games.filter((g) => g.year === s.year);
    const train = contexts(training),
      test = contexts(testing);
    const model = fit(training, s.players, s.teams);
    const current = await baseline(s);
    const raw = s.players.map((p) => {
      const impact = evaluate(p, model, train);
      const unadjusted =
        p.posGroup === "G" ? impact : evaluate(p, model, train, false);
      const total = value(impact, model.leverage);
      const legacy = current.get(p.playerId);
      if (legacy === undefined || !Number.isFinite(legacy))
        throw Error("Missing engine result");
      return {
        playerId: p.playerId,
        name: p.name,
        pos: p.posGroup,
        games: p.GP,
        legacy,
        stored: p.seasonRating,
        impact,
        unadjustedTotal: value(unadjusted, model.leverage),
        total,
        blend: efficiencyBlend(p, total),
        heldOutWins: evaluate(p, model, test, false).wins,
      };
    });
    const rows = raw
      .map((x) => ({
        ...x,
        candidate: rating(x.total, anchor),
        previousCandidate: rating(x.unadjustedTotal, anchor),
        rateCandidate: rating(x.blend, anchor),
      }))
      .sort((a, b) => b.total - a.total);
    const metrics = (["F", "D", "G", "all"] as const).map((pos) => {
      const pool = rows.filter(
        (x) =>
          (pos === "all" || x.pos === pos) && x.games >= policy.minGames[x.pos],
      );
      const compare = (key: "legacy" | "unadjustedTotal" | "total" | "blend") =>
        spearman(
          pool.map((x) => x[key]),
          pool.map((x) => x.heldOutWins),
        );
      return {
        pos,
        count: pool.length,
        legacy: compare("legacy"),
        unadjusted: compare("unadjustedTotal"),
        total: compare("total"),
        blend: compare("blend"),
      };
    });
    folds.push({
      year: s.year,
      teams: s.teams,
      trainGames: training.length,
      testGames: testing.length,
      model,
      metrics,
      rows,
    });
  }
  return { policy, anchor, categories: [...skaterKeys, ...goalieKeys], folds };
}

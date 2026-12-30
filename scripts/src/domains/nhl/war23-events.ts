import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import type { GameValueData, VerifiedShot } from "./game-value-input";
import {
  nonlinearShotFeatures,
  type NhlNonlinearShotModel,
} from "../../runtime/nhl-shot-nonlinear";
import type { ShotTrainingRow } from "../../runtime/nhl-shot-quality";
import model from "../../../../src/lib/data/nhl-war23.json";

// Same frozen 2017-18 fold as the daily skater training archive.
export function frozenPredictor() {
  const raw = readFileSync(
    new URL("./war23-frozen.json", import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
  if (
    createHash("sha256").update(raw).digest("hex") !==
    "1864402377737f3885f67dd076eade56d818b631ad3ca70f789cc1c92d0cb4f5"
  )
    throw Error("WAR 2.3 frozen model drift");
  const {
    trees,
    initialLogOdds,
  }: Pick<NhlNonlinearShotModel, "trees" | "initialLogOdds"> = JSON.parse(raw);
  return (row: ShotTrainingRow) => {
    const x = nonlinearShotFeatures(row);
    let sum = initialLogOdds;
    for (const tree of trees) {
      let node = tree[0];
      while (!node.leaf) {
        const v = x[node.featureIndex];
        node =
          tree[
            (Number.isNaN(v) ? node.missingLeft : v <= node.threshold)
              ? node.left
              : node.right
          ];
      }
      sum += node.value;
    }
    return 1 / (1 + Math.exp(-sum));
  };
}

function empty() {
  return {
    covered: 0,
    shots: 0,
    ixg: 0,
    goals: 0,
    assist: 0,
    net: 0,
    pp: 0,
    pk: 0,
    pen: 0,
    hi: 0,
    lo: 0,
    hshots: 0,
    lshots: 0,
    variance: 0,
    reb: 0,
    rebValue: 0,
  };
}
type Play = {
  typeDescKey?: string;
  periodDescriptor?: { periodType?: string };
  details?: Record<string, unknown>;
};
export class War23Events {
  private stats = new Map<number, ReturnType<typeof empty>>();
  private get(id: number) {
    if (!this.stats.has(id)) this.stats.set(id, empty());
    return this.stats.get(id)!;
  }
  add(frozen: GameValueData, gb: GameValueData, plays: Play[]) {
    if (frozen.gameId !== gb.gameId || frozen.eligible !== gb.eligible)
      throw Error("WAR game mismatch");
    if (!gb.eligible) return;
    for (const p of frozen.players) this.get(p.id).covered += p.seconds / 60;
    for (const e of plays)
      if (e.typeDescKey === "goal" && e.periodDescriptor?.periodType !== "SO")
        for (const key of ["assist1PlayerId", "assist2PlayerId"]) {
          const id = Number(e.details?.[key]);
          if (id) this.get(id).assist++;
        }
    for (const p of frozen.penalties) {
      if (p.drawn) this.get(p.drawn).pen += Math.min(5, p.minutes);
      if (p.committed) this.get(p.committed).pen -= Math.min(5, p.minutes);
    }
    for (const t of frozen.stints)
      if (t.usableForProcess) {
        for (const home of [true, false]) {
          const us = home ? t.home : t.away,
            them = home ? t.away : t.home;
          for (const id of us) {
            const v = this.get(id);
            if (us.length === them.length)
              v.net += (home ? 1 : -1) * (t.homeXg - t.awayXg);
            else v[us.length > them.length ? "pp" : "pk"] += t.seconds / 60;
          }
        }
      }
    for (const s of frozen.shots) {
      const v = this.get(s.shooter);
      v.shots++;
      v.ixg += s.xg;
      v.goals += Number(s.kind === "GOAL");
    }
    let last: VerifiedShot | undefined;
    for (const s of [...gb.shots].sort(
      (a, b) =>
        a.period - b.period || a.second - b.second || a.eventId - b.eventId,
    )) {
      if (s.goalie) {
        const g = this.get(s.goalie),
          v = s.xg - Number(s.kind === "GOAL"),
          high = s.xg >= 0.15;
        g[high ? "hi" : "lo"] += v;
        g[high ? "hshots" : "lshots"]++;
        g.variance += s.xg * (1 - s.xg);
        if (
          last &&
          last.kind !== "GOAL" &&
          last.goalie === s.goalie &&
          last.home === s.home &&
          last.period === s.period &&
          s.second > last.second &&
          s.second - last.second <= 3
        ) {
          g.reb++;
          g.rebValue += v;
        }
      }
      last = s;
    }
  }
  process(id: number, pos: "F" | "G", cut: 50 | 75) {
    const v = this.stats.get(id);
    if (!v || !v.covered) return;
    if (pos === "G") {
      const c = model.fits[`G${cut}`].weights;
      return (
        (c.high * v.hi) / (v.hshots + 120) +
        (c.low * v.lo) / (v.lshots + 450) +
        (c.quality * (v.hi + v.lo)) / (v.variance + 40) +
        (c.rebounds * v.reb) / (v.hshots + v.lshots + 300) +
        (c.second * v.rebValue) / (v.reb + 50)
      );
    }
    const c = model.fits[`F${cut}`].weights;
    const rate = (x: number, k: number) => (60 * x) / (v.covered + k);
    return (
      c.shots_rate * rate(v.shots, 150) +
      c.ixg_rate * rate(v.ixg, 200) +
      c.finish_rate * rate(v.goals - v.ixg, 800) +
      c.assist_rate * rate(v.assist, 350) +
      c.net_rate * rate(v.net, 500) +
      c.pp_rate * rate(v.pp, 150) +
      c.pk_rate * rate(v.pk, 200) +
      c.pen_rate * rate(v.pen, 300)
    );
  }
}

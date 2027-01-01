"""Hockey talent, version 3.5. Version 3.4 with positions lined up to a league-wide mix.

The mix is a baseline, not a quota. Near the top there are 3.5 forwards for every defenseman and 9.25
skaters for every goalie. After the best 100 players defensemen catch up steadily, to one for every
forward near the end of the league, while goalies thin out to one for every 11 skaters. Defensemen
and goalies each get one curve, two straight pieces that meet at the average regular, set once from
eight seasons together. Nobody changes places with a player at the same position, and a season with
unusually good defensemen still shows more of them. Per-hour ratings and forecasts are version 3.4's.

fit      work out the curves and the scale. Rerun only to publish new ones
margins  what the same curves would do to forecasts of whole games
history  each season's best players at every position, with today's formula
current  write ratings as of the day after the last game
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import minimize

import hockey_v3 as v3
import hockey_v31 as v31
import hockey_v32 as v32
import hockey_v34 as v34
from hockey_candidate import evidence as load_evidence, margin_scores
from hockey_games import NOW
from hockey_offense import planned_ice
from hockey_v2 import TESTS
from hockey_v3 import HALF
from hockey_v31 import score, value

FORWARDS, SKATERS = (3.5, 1.), (9.25, 11.)      # forwards per defenseman, skaters per goalie: near the top, at the end
TURN, END = 100, 1000                           # the mix holds to TURN, then shifts evenly to END, a season's last
DEPTHS = np.unique(np.geomspace(10, 900, 60).round().astype(int))
PAST = range(2019, NOW)
KNEE = v34.SCALE["average"]                     # where the two pieces of each curve meet: the average regular
FLAT = dict.fromkeys("FDG", (0., 1., 0.))
# Set once from the seasons ending 2019-26: start, slope, and extra slope above the average regular.
CURVES = dict(F=FLAT["F"], D=(-.48, .684, .847), G=(-1.16, 1.691, -.722))
SCALE = dict(average=6.268, best=29.481)


def shares(rank):
    """The baseline share of each position among players ranked about here."""
    along = np.clip((np.asarray(rank, float)-TURN)/(END-TURN), 0, 1)
    goalie = 1/(1+SKATERS[0]+(SKATERS[1]-SKATERS[0])*along)
    top, end = (1/(1+k) for k in FORWARDS)      # defensemen among skaters
    defense = (1-goalie)*(top+(end-top)*along)
    return dict(F=1-goalie-defense, D=defense, G=goalie)


TARGET = {p: np.cumsum(x) for p, x in shares(np.arange(1, 2001)).items()}     # expected count among the best so many


def lined_up(worth, pos, curves=None):
    """Move each position's value along its own curve."""
    start, slope, extra = (pd.Series(pos, worth.index).map({p: x[i] for p, x in (curves or CURVES).items()})
                           for i in range(3))
    return start+slope*worth+extra*(worth-KNEE).clip(lower=0)


def mix(worth, pos, depths=DEPTHS):
    """Players at each position among the best so many, for every depth."""
    order = np.asarray(pos)[np.argsort(-np.asarray(worth), kind="stable")]
    return {p: np.cumsum(order == p)[np.minimum(depths, len(order))-1] for p in TARGET}


def misfit(tables, curves, depths=DEPTHS):
    """Average squared distance from the mix, in units of ordinary counting noise. Every depth counts the same."""
    total = 0.
    for t in tables:
        found = mix(lined_up(t.value, t.pos, curves), t.pos, depths)
        total += np.mean([(found[p]-x[depths-1])**2/x[depths-1] for p, x in TARGET.items()])
    return total/len(tables)


def fit_curves(tables):
    """The two curves that bring all seasons together closest to the mix. Forwards stay as they are."""
    def curves(x):
        return dict(F=FLAT["F"], D=tuple(x[:3]), G=tuple(x[3:]))

    def loss(x):                                # both pieces must rise, so order within a position never flips
        return misfit(tables, curves(x))+1e3*max(0., .2-min(x[1], x[1]+x[2], x[4], x[4]+x[5]))
    best, start = None, np.array([0., 1., 0., 0., 1., 0.])
    for size in (.5, 1., 2.):                   # counts move in steps, so start from a few sizes of first move
        simplex = np.vstack([start, start+np.diag([-3., .3, .3, 2., .3, .3])*size])
        options = dict(initial_simplex=simplex, xatol=1e-3, fatol=1e-4, maxiter=900)
        found = minimize(loss, start, method="Nelder-Mead", options=options)
        best = found if best is None or found.fun < best.fun else best
    return {p: tuple(float(k) for k in x) for p, x in curves(best.x).items()}


def season_tables(e, root):
    """Everyone who played in each season, valued with today's formula from games through its end."""
    fits = v34.version(e, root)[1:]
    saving, when, out = v3.goalie_walk(e["goalies"], e["when"], float(HALF), len(e["ids"])), e["when"], {}
    for y in [*PAST, NOW]:
        m = int(when.index[when.year == y+1][0]) if y < NOW else len(when)
        t = v34.rerated(e, m, *fits, saving)
        t["value"] = value(t, e["minutes"][m], v34.SCALE["balance"], v34.SCALE["fringe"])
        t["regular"] = v31.regular(e, y, t.pos.to_numpy())[1]
        out[y] = t[(e["last"][m] >= when["first"][int(when.index[when.year == y][0])]) & (t.pos != "")]
    return out


def anchors(tables, curves):
    worth = [(lined_up(t.value, t.pos, curves), t.regular) for t in tables]
    return dict(average=float(np.mean([w[r].mean() for w, r in worth])),
                best=float(np.mean([w.max() for w, _ in worth])))


def publish(root, out):
    """Fit both curves and the scale, and refit without each season to see how steady they are."""
    t = {y: x[["value", "pos", "regular"]] for y, x in season_tables(v34.gather(root), root).items()}
    past = [t[y] for y in PAST]
    with ProcessPoolExecutor(3) as pool:
        curves, *others = pool.map(fit_curves, [past, *([t[k] for k in PAST if k != y] for y in PAST)])
    steady = pd.DataFrame([dict(season=y, before=misfit([t[y]], FLAT), after=misfit([t[y]], curves),
                                unseen=misfit([t[y]], x), **{f"{p}_{k}": x[p][i] for p in "DG"
                                                             for i, k in enumerate(("start", "slope", "extra"))})
                           for y, x in zip(PAST, others)])
    found = dict(curves=curves, scale=anchors(past, curves), before=misfit(past, FLAT), after=misfit(past, curves))
    (out/"fit.json").write_text(json.dumps(found, indent=1))
    steady.to_csv(out/"fit-seasons.csv", index=False)
    print(json.dumps(found))
    print(steady.round(2).to_string())


def margins(root, out):
    """Forecasts of whole games if each player's per-hour rating moved as far as the curves move the value."""
    e, past = v34.gather(root), load_evidence(root, range(2019, NOW))
    rated, weights = v32.balanced(e, v34.version(e, root, v34.STRETCH)[0], past)

    def moved(t, minutes, curves):
        season_hours = np.maximum(minutes, 10)/60*82
        worth = (t.rate-t.pos.map(v34.SCALE["fringe"]))*season_hours
        return t.assign(rate=t.rate+((lined_up(worth, t.pos, curves)-worth)/season_hours).fillna(0))
    tables = dict(version34=rated)
    for name, k in (("defensemen", "D"), ("goalies", "G"), ("version35", "DG")):
        curves = {p: x if p in k else FLAT[p] for p, x in CURVES.items()}
        tables[name] = {m: moved(t, e["minutes"][m], curves) for m, t in rated.items()}
    games = []
    for y in TESTS:
        ice, margin = v3.ledger(e, y)
        ice = planned_ice(ice, margin, past[y-1]["frame"])
        games.append(v3.monthly_margins(ice, margin, tables, e["month"]).assign(year=y))
    t = margin_scores(pd.concat(games, ignore_index=True), list(tables))
    t.to_csv(out/"margins.csv", index=False)
    print(t.round(4).to_string())


def history(root, out):
    e = v34.gather(root)
    rows, counts, depths = [], [], np.array([10, 25, 50, 100, 200, 400, 600, 900])
    for y, t in season_tables(e, root).items():
        worth = lined_up(t.value, t.pos)
        rows.append(pd.DataFrame(dict(
            season=y, name=[e["names"][i] for i in t.index], pos=t.pos, rating=score(worth, SCALE),
            rank=worth.groupby(t.pos).rank(ascending=False, method="min"),
            overall_rank=worth.rank(ascending=False, method="min"), version34_rating=t.rating), index=t.index))
        for name, w in (("version34", t.value), ("version35", worth)):
            found = mix(w, t.pos, depths)
            counts += [dict(season=y, model=name, depth=k, **{p: int(found[p][i]) for p in "FDG"})
                       for i, k in enumerate(depths)]
    t = pd.concat(rows).rename_axis("id").reset_index()
    t.sort_values(["season", "rating"], ascending=[True, False]).to_csv(out/"history.csv", index=False)
    for y, q in t.groupby("season"):
        best = q.nlargest(12, "rating")[["name", "pos", "rating"]].to_numpy()
        print(y, ", ".join(f"{a} {p} {b:.0f}" for a, p, b in best))
    counts = pd.DataFrame(counts)
    counts.to_csv(out/"mix.csv", index=False)
    show = counts[counts.season < NOW].groupby(["model", "depth"])[list("FDG")].mean().unstack(0)
    print(show.join(pd.DataFrame({("mix", p): TARGET[p][depths-1] for p in "FDG"}, index=depths)).round(1).to_string())
    print(counts[counts.season == NOW].pivot(index="depth", columns="model", values=list("FDG")).to_string())


def today(root, out):
    """Version 3.4's table for today with the curves applied, and each player's place before them."""
    v34.today(root, root/"hockey-evidence/v34")                # always from the latest games
    f = pd.read_csv(root/"hockey-evidence/v34/talent-today.csv").set_index("id")
    f = f.rename(columns={k: "version34_"+k for k in ("rating", "overall_rank", "value")})
    f["value"] = lined_up(f.version34_value, f.pos)
    f["rating"] = score(f.value, SCALE)
    opening = f.opening_rating-50               # back to goals on version 3.4's scale first
    opening = v34.SCALE["average"]+opening*(v34.SCALE["best"]-v34.SCALE["average"])/50
    f["opening_rating"] = score(lined_up(opening, f.pos), SCALE)
    active = f["rank"].notna()
    f["overall_rank"] = f.rating[active].rank(ascending=False, method="min")
    lost = f.bonus_points*(v34.SCALE["best"]-v34.SCALE["average"])/50          # the bonus in goals, before the curves
    f["bonus_points"] = f.rating-score(lined_up(f.version34_value-lost, f.pos), SCALE)
    front = ["name", "pos", "rating", "overall_rank", "rank", "version34_rating", "version34_overall_rank", "value",
             "bonus_points", "opening_rating", "last_day"]
    keep = ["club_decline", "decline_error", "clear", "minutes", "role_rank", "opening_rank"]
    f[front+keep].sort_values("rating", ascending=False).to_csv(out/"talent-today.csv")
    print("ratings through", f.last_day.max(), int(active.sum()), "active players")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["fit", "margins", "history", "current"])
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v35"
    folder.mkdir(exist_ok=True)
    dict(fit=publish, margins=margins, history=history, current=today)[args.step](args.root, folder)

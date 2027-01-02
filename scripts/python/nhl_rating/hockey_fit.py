"""Offline work on Hockey Talent: the fixed numbers in hockey_engine.SCALE, and how well ratings forecast games.

fit       work out SCALE from the seasons ending 2019-26 and print it. Paste it into hockey_engine.py to use it
backtest  rate everyone at the start of each month, forecast that month's games and compare with the results
"""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import minimize

import hockey_engine as engine
from hockey_games import NOW

PAST = range(2019, NOW)                         # finished seasons that set the scale
TESTS = range(2022, NOW)
SHARE = .2                                      # share of a club's time in a phase that makes it a real job
TRUSTED = 20.                                   # special-team rating from which playing there helps
REGULARS = dict(F=12, D=6, G=2)                 # per club. Everyone after them is fringe
# A rough baseline mix, never a quota. Forwards per defenseman and skaters per goalie, near the top and at the end.
# Move it when it pulls overall away from what the four ratings say.
FORWARDS, SKATERS = (5., 1.), (10.5, 11.)
TURN, END = 100, 1000                           # the mix holds to TURN, then shifts evenly to END
DEPTHS = np.unique(np.geomspace(10, 900, 60).round().astype(int))


def baseline(rank):
    """The share of each position among players ranked about here."""
    along = np.clip((np.asarray(rank, float)-TURN)/(END-TURN), 0, 1)
    goalie = 1/(1+SKATERS[0]+(SKATERS[1]-SKATERS[0])*along)
    top, end = (1/(1+k) for k in FORWARDS)
    defense = (1-goalie)*(top+(end-top)*along)
    return dict(F=1-goalie-defense, D=defense, G=goalie)


TARGET = {p: np.cumsum(x)[DEPTHS-1] for p, x in baseline(np.arange(1, 1001)).items()}


def misfit(tables, curves):
    """Average squared distance from the mix, in units of ordinary counting noise. Every depth counts the same."""
    total = 0.
    for x, pos in tables:
        order = pos.to_numpy()[np.argsort(-engine.lined_up(x, pos, curves).to_numpy(), kind="stable")]
        found = {p: np.cumsum(order == p)[np.minimum(DEPTHS, len(order))-1] for p in TARGET}
        total += np.mean([(found[p]-want)**2/want for p, want in TARGET.items()])
    return total/len(tables)


def fit_curves(tables):
    """One curve each for defensemen and goalies that brings all seasons closest to the mix. Forwards stay put."""
    def curves(x):
        return dict(F=(0., 1., 1.), D=tuple(x[:3]), G=tuple(x[3:]))

    def loss(x):                                # both pieces must rise, so order within a position never flips
        return misfit(tables, curves(x))+1e3*max(0., .2-min(x[1], x[2], x[4], x[5]))
    best, start = None, np.array([0., 1., 1.]*2)
    for size in (.5, 1., 2.):                   # counts move in steps, so start from a few sizes of first move
        simplex = np.vstack([start, start+np.diag([-6., .3, .3, 6., .3, .3])*size])
        found = minimize(loss, start, method="Nelder-Mead",
                         options=dict(initial_simplex=simplex, xatol=1e-3, fatol=1e-4, maxiter=900))
        best = found if best is None or found.fun < best.fun else best
    return curves(best.x)


def regulars(e, year, pos):
    """Hours in a season, and each position's most used players, enough for every club."""
    p = pd.concat([e[k][e[k].year == year] for k in ("skaters", "goalies")])
    hours = pd.Series(np.bincount(p.who, p.minutes, len(pos))/60, e["ids"])
    return hours, hours.groupby(pos).rank(ascending=False, method="first") <= pos.map(REGULARS).fillna(0)*p.club.nunique()


def season_sides(e, year):
    """Everyone who played in a season, rated from games through its end with what every input is worth today."""
    when = e["when"]
    m = int(when.index[when.year == year+1][0]) if year < NOW else len(when)
    worth = {k: e["weights"][k][max(e["weights"][k])] for k in e["table"]}
    now = {k: {m: engine.credit(e, m, t[m], *worth[k])} for k, t in e["table"].items()}
    saves, spread = e["weights"]["saved"][max(e["weights"]["saved"])]
    day = engine.opening(e, m)
    x, known, _ = engine.goalie_evidence(e["goalies"], day, len(e["ids"]), e["net_half"], spread)
    saved = engine.saving(x, known, saves, engine.proof(e["born"], day))
    s = engine.sides({**e, "credit": now, "saved": {m: saved}}, m)
    hours, regular = regulars(e, year, s.pos)
    began = when["first"][int(when.index[when.year == year][0])]
    return s.assign(hours=hours, regular=regular)[(e["last"][m] >= began) & (s.pos != "")]


def fit(e):
    """Averages over eight finished seasons: the average regular, the usual best, fringe play and position curves."""
    club = e["skaters"][e["skaters"].year.isin(PAST)]
    scale = dict(start=dict(five=0., **{k: float(SHARE*club["club_"+k].mean()/60) for k in ("pp", "pk")}))
    past = [s.assign(**{k: s[k].where((s.pos == "G") | (s["ice_"+k] >= scale["start"][k])) for k in ("pp", "pk")})
            for s in (season_sides(e, y) for y in PAST)]

    def over(f):
        return float(np.mean([f(s) for s in past]))
    scale["sides"] = {k: {p: (over(lambda s: s[k][s.regular & (s.pos == p)].mean()),
                              over(lambda s: s[k][s.regular & (s.pos == p)].max())) for p in "FDG" if k in engine.BEST[p]}
                      for k in engine.SIDES}
    scale["ice"] = {k: {p: over(lambda s: s["ice_"+k][s.regular & (s.pos == p) & (k == "five" or s[k].notna())].mean())
                        for p in q} for k, q in (("five", "FDG"), ("pp", "FD"), ("pk", "FD"))}
    ratings = [engine.rated(s, scale) for s in past]

    def loose(s, r, p):
        q = ~s.regular & (s.pos == p)
        return np.average(engine.main_job(r, s.pos)[q], weights=s.hours[q])
    scale["base"] = dict(five={p: float(np.mean([loose(s, r, p) for s, r in zip(past, ratings)])) for p in "F"},
                         **{k: dict.fromkeys("FD", TRUSTED) for k in ("pp", "pk")})
    scale["base"]["five"].update(D=engine.D_FIVE_BASE, G=engine.G_FIVE_BASE)        # these three are set by hand
    scale["base"]["pp"]["D"] = engine.D_PP_BASE
    worth = [engine.points(r, s, scale) for s, r in zip(past, ratings)]
    low, high = (float(np.mean([f(w[s.pos != "G"], s.regular) for w, s in zip(worth, past)]))
                 for f in (lambda w, q: w[q[w.index]].mean(), lambda w, q: w.max()))
    unit = 50/(high-low)                        # the search for curves starts from skaters on a 0 to 50 stretch
    ready = [(unit*(w-low), s.pos) for w, s in zip(worth, past)]
    curves = fit_curves(ready)
    done = [engine.lined_up(x, pos, curves) for x, pos in ready]
    mean, best = (float(np.mean([f(x, s) for x, s in zip(done, past)]))
                  for f in (lambda x, s: x[s.regular].mean(), lambda x, s: x.max()))
    scale["typical"] = low
    scale["curves"] = {p: (50+50*(c[0]-mean)/(best-mean), *(50*unit*k/(best-mean) for k in c[1:])) for p, c in curves.items()}
    return scale, misfit(ready, curves)


def short(x):
    return ({k: short(v) for k, v in x.items()} if isinstance(x, dict) else
            tuple(short(v) for v in x) if isinstance(x, (list, tuple)) else round(float(x), 4))


def expected_ice(e, year):
    """Minutes for everyone who dressed in a season's games, from what they played before each game.

    Each club's total stays fixed and nothing about tonight's ice time is used, except who was in goal.
    """
    def table(y):
        return pd.concat([e[k][e[k].year == y].assign(goalie=k == "goalies") for k in ("skaters", "goalies")])
    t, last = table(year), table(year-1)
    pos = e["pos"][year].to_numpy()
    usual = last.groupby("who").minutes.mean().reindex(range(len(pos)))
    usual = usual.fillna(usual.groupby(pos).transform(lambda x: x.quantile(.25))).fillna(10).to_numpy()
    total, games, out = usual*5, np.full(len(pos), 5.), []
    for _, g in t.sort_values(["day", "game"]).groupby(["day", "game"]):
        for side, c in g.groupby("side"):
            sk, nets = c[~c.goalie], c[c.goalie]
            share = total[sk.who]/games[sk.who]
            out += [(c.game.iloc[0], c.month.iloc[0], who, side*x) for who, x in zip(sk.who, share*sk.minutes.sum()/share.sum())]
            if len(nets):
                out.append((c.game.iloc[0], c.month.iloc[0], nets.who.iloc[nets.minutes.argmax()], side*nets.minutes.sum()))
        sk = g[~g.goalie]
        total[sk.who] += sk.minutes
        games[sk.who] += 1
    return pd.DataFrame(out, columns=["game", "month", "who", "minutes"])


def backtest(e, scale):
    """Home clubs' edge in each game from overall alone, next to the goal margin with goalies in net."""
    rows = []
    for y in TESTS:
        ice = expected_ice(e, y)
        for m, t in ice.groupby("month"):
            s = engine.sides(e, m)
            s["ice_five"] = s.ice_five.clip(lower=8)
            minutes = s.ice_five+s.ice_pp+s.ice_pk
            x = engine.overall(engine.rated(s, scale), s, scale)
            # Players with a record set each position's zero, so a newcomer counts as one of them.
            known = pd.Series(e["table"]["own"][m][:, engine.SKATER.index("hours")], x.index) > 20
            x = ((x-s.pos.map(x[known].groupby(s.pos).mean()))/minutes).fillna(0).to_numpy()
            rows.append(pd.DataFrame(dict(edge=(x[t.who]*t.minutes).groupby(t.game).sum())).assign(year=y))
    games = pd.concat(rows)
    return games.assign(margin=pd.concat([s["games"].margin for s in e["seasons"].values()]).reindex(games.index))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["fit", "backtest"])
    args = parser.parse_args()
    e = engine.learned(args.root)
    if args.step == "fit":
        found, off = fit(e)
        print("SCALE =", short(found))
        print(f"distance from the position mix {off:.2f}, where 1 is ordinary counting noise")
    else:
        t = backtest(e, engine.SCALE)
        print(t.groupby("year")[["edge", "margin"]].corr().iloc[::2, 1].droplevel(1).round(4).to_string())
        print(f"all {len(t)} games: {t.edge.corr(t.margin):.4f}")

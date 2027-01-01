"""Outside check of versions 3.1 and 3.2 against public ratings. Nothing here feeds a rating.

Every rating is frozen on opening day and forecasts the same games with the same expected
minutes. Public season ratings are averaged over earlier seasons with version 3's yearly fade.
Each is pulled toward zero by whichever amount suits it best on these games, which favors them.
Correlation is used throughout, so no rating is penalized for its units.
"""
from pathlib import Path
import sys

import numpy as np
import pandas as pd

import hockey_v3 as v3
import hockey_v31 as v31
import hockey_v32 as v32
from hockey_candidate import evidence as load_evidence, margin_scores
from hockey_games import NOW
from hockey_offense import planned_ice

TESTS = range(2023, NOW)                        # every public source covers the season before these
PULL = [0., 5., 20., 60.]                       # hours at zero added to each public rating


def public_seasons(root, e):
    """Per-hour public ratings by season: chance-based impact with saves above expected, and Paine's GAR."""
    folder = root/"war40"

    def read(name, years):
        return pd.concat([pd.read_csv(folder/f"{name}_{y}.csv") for y in years])

    skaters, goalies = read("nhl_skater_rapm", range(2021, NOW)), read("nhl_goalie_gsax", range(2022, NOW))
    impact = pd.concat([
        pd.DataFrame(dict(year=skaters.season, id=skaters.player_id, rate=skaters.xg_rapm, hours=skaters.toi_minutes/60)),
        pd.DataFrame(dict(year=goalies.season, id=goalies.player_id, rate=goalies.gsax_per_60,
                          hours=goalies.gsax/goalies.gsax_per_60))])
    keepers = set(goalies.player_id)                     # four goalies also have a few seconds listed as skaters
    impact = impact[~(impact.id.isin(keepers) & impact.id.isin(skaters.player_id) & (impact.hours < 1))]
    gar = pd.read_csv(folder/"gar-audit.csv").dropna(subset="id").astype(dict(id=int))
    # Paine's file has games, not minutes. Minutes a game come from this project's own ledger.
    ice = pd.concat([e["skaters"], e["nets"]]).groupby(["year", "who"]).minutes.sum().rename("minutes").reset_index()
    games = e["skaters"].groupby(["year", "who"]).size().rename("games").reset_index()
    ice = ice.merge(games, how="left").assign(id=lambda t: e["ids"][t.who])
    gar = gar.merge(ice, on=["year", "id"], how="inner")
    gar["hours"] = np.where(gar.pos == "G", gar.GP, gar.GP*gar.minutes/gar.games/60)
    gar["rate"] = gar.GAR/gar.hours
    return dict(public_impact=impact, paine_gar=gar[["year", "id", "rate", "hours"]])


def opening_day(seasons, year, pull, ids):
    s = seasons[seasons.year < year]
    w = s.hours*.5**((year-s.year)*365/float(v3.HALF))
    total = pd.DataFrame(dict(x=s.rate*w, w=w)).groupby(s.id).sum()
    return (total.x/(total.w+pull)).reindex(ids).fillna(0)


def results(e, year):
    # Goal margin, then five-on-five goal and chance margins, home minus visitors.
    margin = v3.ledger(e, year)[1]
    with np.load(e["root"]/f"hockey-evidence/games/{year}.npz") as z:
        c, game = z["shifts"], z["context"][:, 0]
    five = pd.DataFrame(dict(goals=c[:, 15]-c[:, 16], xg=c[:, 13]-c[:, 14])).groupby(game).sum()
    return pd.DataFrame(margin, columns=["game", "margin"]).set_index("game").join(five).fillna(0)


def run(root, out):
    e, past = v31.prepare(root), load_evidence(root, range(2019, NOW))
    special = v31.read_blocks(root)
    ours = v32.version(e, v32.read_blocks(root), special)[0]
    tables = dict(version32=v32.balanced(e, ours, past)[0],
                  version31=v32.balanced(e, v31.version(e, special)[0], past)[0], version3=v3.version(e, v3.make_plan())[0], role=v3.version(e, v3.ROLE)[0])
    public, rows, keep = public_seasons(root, e), [], []
    for y in TESTS:
        first = int(e["when"].index[e["when"].year == y][0])
        rates = {k: t[first].rate for k, t in tables.items()}
        rates.update({f"{k} {p:g}": opening_day(s, y, p, e["ids"]) for k, s in public.items() for p in PULL})
        goalie = pd.Series(e["pos"][y].to_numpy() == "G", index=e["ids"])
        ledger, margin = v3.ledger(e, y)
        ice = planned_ice(ledger, margin, past[y-1]["frame"])
        parts = {f"{k}|{part}": r.where(q, 0) for k, r in rates.items() for part, q in (
            ("all", goalie | ~goalie), ("skaters", ~goalie))}
        actual = results(e, y)
        rows.append(v3.margins(ice, margin, parts).drop(columns="actual").set_index("game").join(actual).assign(year=y))
        # Goalies: forecast against what each did in the season, weighted by ice time.
        g = e["goalies"][e["goalies"].year == y]
        t = g.groupby("who")[["xga", "allowed", "hours"]].sum()
        t["saved"] = (t.xga*t.allowed.sum()/t.xga.sum()-t.allowed)/t.hours
        keep.append(pd.DataFrame({k: r.to_numpy()[t.index] for k, r in rates.items()}).assign(
            saved=t.saved.to_numpy(), hours=t.hours.to_numpy(), year=y))

    t, g, found = pd.concat(rows).reset_index(), pd.concat(keep), []
    names = [*tables, *(f"{k} {p:g}" for k in public for p in PULL)]
    for part, target in [("all", "margin"), ("skaters", "margin"), ("skaters", "goals"), ("skaters", "xg")]:
        r = {k: np.corrcoef(t[f"{k}|{part}"], t[target])[0, 1] for k in names}
        best = [max((k for k in names if k.startswith(s)), key=r.get) for s in public]
        s = margin_scores(t.assign(actual=t[target]), [f"{k}|{part}" for k in [*tables, *best]])
        by = t.groupby("year")[[*s.model, target]].corr()[target].unstack()[list(s.model)].T
        found.append(s.merge(by, left_on="model", right_index=True).assign(target=target))
    found = pd.concat(found)
    found.to_csv(out/"public.csv", index=False)
    print(found.round(3).to_string())

    def corr(k):
        c = np.cov(g[k], g.saved, aweights=g.hours)
        return c[0, 1]/np.sqrt(c[0, 0]*c[1, 1])

    print("goalie-seasons", len(g), {k: round(float(corr(k)), 3) for k in names})
    # Does a public rating know something ours does not? Both in one fit, each in its own standard deviations.
    for k in public:
        best = max((n for n in names if n.startswith(k)), key=lambda n: np.corrcoef(t[n+"|all"], t.margin)[0, 1])
        x = t[["version32|all", best+"|all"]]
        x = np.column_stack([(x-x.mean())/x.std(), np.ones(len(x))])
        c, left = np.linalg.lstsq(x, t.margin, rcond=None)[:2]
        se = 1.96*np.sqrt(np.diag(np.linalg.inv(x.T @ x))*left[0]/(len(x)-3))
        print(f"together: version32 {c[0]:.2f} +- {se[0]:.2f}, {best} {c[1]:.2f} +- {se[1]:.2f}")
    # How each splits its best players by position, averaged over the seasons both cover.
    gar, splits = pd.read_csv(root/"war40/gar-audit.csv"), []
    for y in range(2022, 2026):
        m = int(e["when"].index[e["when"].year == y+1][0])
        played = pd.Series(np.isin(np.arange(len(e["ids"])), e["skaters"].who[e["skaters"].year == y]) |
                           np.isin(np.arange(len(e["ids"])), e["nets"].who[e["nets"].year == y]), index=e["ids"])
        worth = v31.value(ours[m], e["minutes"][m], v32.SCALE["balance"], v32.SCALE["fringe"])[played]
        for k, value, pos in (("version32", worth, ours[m].pos[played]), ("paine_gar", gar[gar.year == y].GAR, gar.pos)):
            for top in (50, 100):
                splits.append(dict(model=k, top=top, **pos.reindex(value.nlargest(top).index).value_counts()))
    print(pd.DataFrame(splits).fillna(0).groupby(["top", "model"]).mean().round(1).to_string())
    # How alike are the lists? Regulars in the latest finished season.
    m = int(e["when"].index[e["when"].year == NOW][0])
    f = ours[m].assign(hourly=v31.rate(ours[m], v32.SCALE["balance"]))
    f["name"] = [e["names"][i] for i in e["ids"]]
    f = f[v31.regular(e, NOW-1, f.pos.to_numpy())[1]]
    f["public"] = opening_day(public["public_impact"], NOW, 5., f.index)
    print("rank agreement with public impact", f.groupby("pos")[["hourly", "public"]].corr("spearman").iloc[::2, 1].round(2).to_dict())
    f["gap"] = f.groupby("pos").hourly.rank(pct=True)-f.groupby("pos").public.rank(pct=True)
    for p in "FDG":
        q = f[(f.pos == p)].sort_values("gap")
        print(p, "public higher:", list(q.name.head(6)), "| ours higher:", list(q.name.tail(6)[::-1]))


if __name__ == "__main__":
    folder = Path(sys.argv[1])/"hockey-evidence/v32"
    folder.mkdir(exist_ok=True)
    run(Path(sys.argv[1]), folder)

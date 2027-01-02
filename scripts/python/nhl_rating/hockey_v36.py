"""Hockey talent, version 3.6. Five ratings: offense, defense, power play, penalty kill and overall.

Built on version 3.5's evidence, with new rules for putting a player together:
  sides     offense and defense are five-on-five only. Penalty-kill use no longer counts as defense.
            Penalties drawn beyond those taken are offense, and the reverse is a cost on defense
  strength  a weakness counts half as far as the player's stronger side makes up for it
  special   power play and penalty kill are rated only for players who get SHARE of the club's time there.
            Five-on-five starts at 92.5% and gives up 5 percentage points per phase. Power play gets
            12.5% alone or 15% with penalty kill. Penalty kill gets 10%. Neither phase can lower a player
  bonus     a club's clear decline without a player has no ceiling, but each extra step is worth less.
            It never lowers either side, and a defenseman's attacking part counts half
  minutes   established skaters with little recent ice time draw on a longer history of games
  goalies   few recent hours pull a goalie toward a backup, and a full rating takes TRUST hours

fit      work out every fixed level, curve and scale below. Rerun only to publish new ones
margins  forecasts of whole games and of goalies, next to version 3.5
Today's ratings come only from hockey_nightly.py, which calls today() on the latest games.
"""
import argparse
from datetime import date
import json
from pathlib import Path

import numpy as np
import pandas as pd

import hockey_v3 as v3
import hockey_v31 as v31
import hockey_v32 as v32
import hockey_v34 as v34
import hockey_v35 as v35
from hockey_candidate import evidence as load_evidence, margin_scores
from hockey_games import COLUMNS, FIRST, NOW
from hockey_offense import planned_ice
from hockey_state import SKATER, fade
from hockey_v2 import TESTS
from hockey_v3 import HALF
from hockey_v31 import ICE, opening, score, season
from hockey_v33 import stretched

DEFEND = ["chances", "usage"]                   # version 3.5 also counted penalty-kill use here
SCORING = .5                                    # share of a defenseman's attacking gain that earns a bonus
COVER = .5                                      # share of a weakness that the stronger side can make up for
SHARE, FULL = .2, .3                            # share of the club's time in a phase: rated from, counted in full from
SOME = 600.                                     # seconds of club time mixed in, so one game cannot qualify anyone
TRUST, BACKUP = 75., -.056                      # recent hours for a full goalie rating, and where the rest sits
LONG_ICE = 180.                                 # slower half-life for skaters returning from an absence
RECENT_GAMES = 10.                              # enough games at the usual 90-day half-life
HISTORY_START, HISTORY_FULL = 20., 80.          # games weighted with the two-year skill half-life
SIDES = ("offense", "defense", "pp", "pk")
BALANCE = v34.SCALE["balance"]
KNEE = v35.KNEE
# Final display scale (smooth two-slope softplus), applied only at output so internal mixing,
# position curves and forecasts stay on the 50/100 scale. Easy to refit via these anchors/slopes:
# internal 80 -> 92.0, 50 (avg regular) -> ~73.3, 100 (usual best) -> ~114.1, uncapped toward 150.
DISPLAY = dict(anchor_x=80., anchor_y=92., low=.45, high=1.45, knee=83., width=10.)
# Set once from the seasons ending 2019-26, so a rating never changes because the pool of players did.
FIT = dict(
    level=dict(offense=dict(F=0.0877, D=0.0231), defense=dict(F=0.0181, D=0.0108)),
    fringe=dict(F=-0.1028, D=-0.1215, G=-0.0648),
    play=dict(average=4.557, best=22.5211),
    curves=dict(F=(0.0, 1.0, 0.0), D=(-1.142, 0.5741, 0.7912), G=(-1.2156, 2.016, -1.3698)),
    scale=dict(average=5.2036, best=29.7599),
    sides=dict(
        offense=dict(F=(0.0877, 0.661), D=(0.0231, 0.2228)),
        defense=dict(F=(0.0181, 0.2215), D=(0.0108, 0.2439)),
        pp=dict(F=(0.4222, 1.3775), D=(0.2603, 0.6191)),
        pk=dict(F=(0.1789, 0.5679), D=(0.1286, 0.4774))))


def workload(e, m):
    """Lean on a longer history only when an established skater has few recent games."""
    base, today = e["minutes"][m], opening(e, m)
    p = e["skaters"]
    p = p[p.month < m]
    who, n = p.who.to_numpy(), len(base)
    recent, slow = fade(p.day, today, ICE), fade(p.day, today, LONG_ICE)
    games = np.bincount(who, recent, n)
    history = np.bincount(who, fade(p.day, today, float(HALF)), n)
    known = np.clip((history-HISTORY_START)/(HISTORY_FULL-HISTORY_START), 0, 1)
    sparse = np.clip(1-games/RECENT_GAMES, 0, 1)

    # Keep the same one game at the position's lower quartile in both averages.
    # Change only the weight of real games in the original total.
    total = base*(games+1) + np.bincount(who, (slow-recent)*p.minutes, n)
    longer = total/(np.bincount(who, slow, n)+1)
    goalie = e["pos"][season(e, m)].to_numpy() == "G"
    return np.where(goalie, base, base+known*sparse*(longer-base))


def shares(e, seasons, m):
    """Each skater's recent share of the club's power-play and penalty-kill time, in games played."""
    today, count, mine, club = opening(e, m), len(e["ids"]), np.zeros((len(e["ids"]), 2)), np.zeros((len(e["ids"]), 2))
    for y in (season(e, m)-1, season(e, m)):
        if y not in seasons:
            continue
        r, day = seasons[y]
        r = r[(day < today) & (day >= today-730)]
        w = fade(day[(day < today) & (day >= today-730)], today, ICE)
        for i, k in enumerate(("pp", "pk")):
            mine[:, i] += np.bincount(r.who, w*r[k], count)
            club[:, i] += np.bincount(r.who, w*r["club_"+k], count)
    return mine/(club+SOME)


def phase_time(e):
    """Seconds in each phase for every skater-game, next to the club's. Five skate on a power play and four kill."""
    out = {}
    for y in range(FIRST, NOW+1):
        with np.load(e["root"]/f"hockey-evidence/games/{y}.npz") as z:
            r, g = pd.DataFrame(z["rows"], columns=COLUMNS), pd.DataFrame(z["games"][:, :2], columns=["game", "day"])
        r = r[(r.pos.isin([0, 1])) & (r.time > 0)].copy()
        for k, n in (("pp", 5), ("pk", 4)):
            r["club_"+k] = r.groupby(["game", "side"])[k].transform("sum")/n
        r["who"] = e["ids"].get_indexer(r.id.astype(int))
        out[y] = r.reset_index(drop=True), r.game.map(g.set_index("game").day).to_numpy(float)
    return out


def steady(saving, games, today):
    """Hold goalies back until they have the recent hours. Luck alone can carry a few games."""
    g = games[games.day < today]
    known = np.minimum(np.bincount(g.who, fade(g.day, today, float(HALF))*g.hours, len(saving))/TRUST, 1)
    return known*saving+(1-known)*BACKUP


def rising(gain):
    """No ceiling on the bonus. Injuries and luck swell the big ones, so each extra step counts less."""
    return v34.LIMIT*np.log1p(gain/v34.LIMIT)


def combine(own, credited, sure):
    """The own rating plus the bonus, which goes only to the sides that gained.

    Later shifts repaid the defensive part of a defenseman's bonus well and the attacking part poorly.
    """
    gain = pd.DataFrame({k: credited[k]-own[k] for k in ("attack", "defense")})
    gain["attack"] = gain.attack.where((own.pos != "D") | (gain.attack < 0), SCORING*gain.attack)
    bonus, up = rising(sure*gain.sum(axis=1).clip(lower=0)), gain.clip(lower=0)
    part = up.div(up.sum(axis=1).where(bonus > 0), axis=0).fillna(0)
    return own.assign(**{k: own[k]+bonus*part[k] for k in part}, bonus=bonus)


def sides(f, table, share):
    """What each part is worth per hour. Special teams are quality while on the ice there, empty below SHARE."""
    drawn, skater = f.discipline*BALANCE["special"], f.pos.isin(["F", "D"])
    out = pd.DataFrame(dict(
        pos=f.pos, offense=f.ev_share*f.attack*BALANCE["five"]+drawn.clip(lower=0),
        defense=f.ev_share*f.defense*BALANCE["five"]+drawn.clip(upper=0), saving=f.saving*BALANCE["goalie"]))
    for i, (k, part, used) in enumerate((("pp", "power", "pp_share"), ("pk", "kill", "pk_role"))):
        time = table[:, SKATER.index(used)].astype(float)
        rate = np.divide(f[part], time, out=np.full(len(f), np.nan), where=time > 0)
        out[k], out[k+"_share"] = np.where(share[:, i] >= SHARE, rate, np.nan), share[:, i]
    out.loc[~skater, ["offense", "defense", "pp", "pk"]] = np.nan
    return out


def covered(offense, defense):
    """How much of a weakness the stronger side makes up for. Both are measured from an average regular."""
    strong, weak = np.maximum(offense, defense), np.minimum(offense, defense)
    return COVER*np.minimum(strong.clip(lower=0), -weak.clip(upper=0))


def play(s, fit):
    """Five-on-five play or saving, in goals an hour better than a fringe player."""
    gap = {k: s[k]-s.pos.map(fit["level"][k]) for k in ("offense", "defense")}
    skating = s.offense+s.defense+covered(gap["offense"], gap["defense"])
    return skating.where(s.pos != "G", s.saving)-s.pos.map(fit["fringe"])


def rated(s, fit):
    """Each side on the usual scale, against regulars at the same position."""
    def one(k):
        low, high = (s.pos.map({p: x[i] for p, x in fit["sides"][k].items()}) for i in range(2))
        return 50+50*(s[k]-low)/(high-low)
    return pd.DataFrame({k: one(k) for k in SIDES})


def mixed(main, s, r):
    """Blend the four full-credit roles as each phase ramps from SHARE to FULL."""
    def credit(k):
        return ((s[k+"_share"]-SHARE)/(FULL-SHARE)).clip(0, 1).where(r[k].notna(), 0.)

    pp, pk = r.pp.fillna(0), r.pk.fillna(0)
    neither = .925*main
    pp_only = np.maximum(neither, .875*main+.125*pp)
    pk_only = np.maximum(neither, .875*main+.10*pk)
    # The two-phase weights total 107.5%. Keep the better single role if it scores higher.
    both = np.maximum(np.maximum(pp_only, pk_only), .825*main+.15*pp+.10*pk)

    p, k = credit("pp"), credit("pk")
    without_pk = neither+p*(pp_only-neither)
    with_pk = pk_only+p*(both-pk_only)
    return without_pk+k*(with_pk-without_pk)


def together(s, minutes, fit):
    """Overall before positions are lined up, in the units the position curves use."""
    main = score(play(s, fit)*minutes/60*82, fit["play"])
    points = main.where(s.pos == "G", mixed(main, s, rated(s, fit)))
    return KNEE+(points-50)*(v35.SCALE["best"]-v35.SCALE["average"])/50


def overall(s, minutes, fit):
    return score(v35.lined_up(together(s, minutes, fit), s.pos, fit["curves"]), fit["scale"])


def _softplus(z):
    z = np.asarray(z, dtype=float)
    safe = np.where(z > 30., 0., z)
    return np.where(z > 30., z, np.log1p(np.exp(safe)))


def display(values, spec=DISPLAY):
    """Map internal 50/100 ratings to the uncapped display scale without changing any rank."""
    x0, w, lo, hi = spec["knee"], spec["width"], spec["low"], spec["high"]
    shift = spec["anchor_y"]-(lo*(spec["anchor_x"]-x0)+(hi-lo)*w*float(_softplus((spec["anchor_x"]-x0)/w)))
    if isinstance(values, pd.DataFrame):
        return values.apply(lambda col: display(col, spec))
    x = values.to_numpy(dtype=float) if isinstance(values, pd.Series) else np.asarray(values, dtype=float)
    out = shift+lo*(x-x0)+(hi-lo)*w*_softplus((x-x0)/w)
    if isinstance(values, pd.Series):
        return pd.Series(out, index=values.index, name=values.name)
    return float(out) if np.ndim(values) == 0 else out


def formulas(e, root):
    return (v32.version(e["own"], e["own_blocks"], e["own_blocks"], DEFEND),
            v32.version(e, v32.read_blocks(root), v31.read_blocks(root), DEFEND))


def build(e, m, own, credited, time, bonus=True):
    """One day's per-hour sides from the two sets of skater ratings."""
    f = combine(own, credited, v34.clear(*e["without"][m].T) if bonus else 0.)
    f = stretched(f, v34.STRETCH)
    f = f.assign(saving=np.where(f.pos == "G", steady(f.saving.to_numpy(), e["goalies"], opening(e, m)), 0))
    return sides(f, e["own"]["states"][HALF][m], shares(e, time, m))


def season_tables(e, root, time):
    """Everyone who played in each season, with today's formula and games through its end."""
    (_, *w), (_, *x) = formulas(e, root)
    when, out = e["when"], {}
    saving = v3.goalie_walk(e["goalies"], when, float(HALF), len(e["ids"]))
    for y in [*v35.PAST, NOW]:
        m = int(when.index[when.year == y+1][0]) if y < NOW else len(when)
        own, credited = (v32.rating(k, m, a[max(a)], b[max(b)], saving[m]) for k, (a, b) in ((e["own"], w), (e, x)))
        s = build(e, m, own, credited, time)
        hours, regular = v31.regular(e, y, s.pos.to_numpy())
        s = s.assign(hours=hours, regular=regular, minutes=workload(e, m))
        out[y] = s[(e["last"][m] >= when["first"][int(when.index[when.year == y][0])]) & (s.pos != "")]
    return out


def publish(root, out):
    """Fix every level, curve and scale from eight finished seasons."""
    e = v34.gather(root)
    t = season_tables(e, root, phase_time(e))
    past = [t[y] for y in v35.PAST]
    fit = dict(level={k: {p: float(np.mean([s[k][s.regular & (s.pos == p)].mean() for s in past])) for p in "FD"}
                      for k in ("offense", "defense")}, fringe=dict.fromkeys("FDG", 0.))

    def typical(k, p):                          # the average regular and the usual best one
        x = [s[k][s.regular & (s.pos == p)].dropna() for s in past]
        return float(np.mean([v.mean() for v in x])), float(np.mean([v.max() for v in x]))
    fit["sides"] = {k: {p: typical(k, p) for p in "FD"} for k in SIDES}
    loose = [(play(s, fit)[~s.regular], s.hours[~s.regular], s.pos[~s.regular]) for s in past]
    fit["fringe"] = {p: float(np.mean([np.average(v[q == p], weights=h[q == p]) for v, h, q in loose])) for p in "FDG"}
    worth = [play(s, fit)*s.minutes/60*82 for s in past]
    fit["play"] = dict(average=float(np.mean([w[s.regular].mean() for w, s in zip(worth, past)])),
                       best=float(np.mean([w.max() for w in worth])))
    ready = [s[["pos", "regular"]].assign(value=together(s, s.minutes, fit)) for s in past]
    fit["curves"] = v35.fit_curves(ready)
    fit["scale"] = v35.anchors(ready, fit["curves"])

    def short(x):
        return ({k: short(v) for k, v in x.items()} if isinstance(x, dict) else
                [short(v) for v in x] if isinstance(x, (list, tuple)) else round(x, 4))
    now = t[NOW]
    checks = dict(mix=v35.misfit(ready, fit["curves"]),
                  today=v35.misfit([now.assign(value=together(now, now.minutes, fit))], fit["curves"]))
    (out/"fit.json").write_text(json.dumps(dict(fit=short(fit), **checks), indent=1))
    print("FIT =", short(fit))
    print(checks)


def margins(root, out):
    """Compare overall ratings with each version's workload and the same planned game lineups."""
    e, past = v34.gather(root), load_evidence(root, range(2019, NOW))
    time = phase_time(e)
    (own, *_), (credited, *_) = formulas(e, root)
    old, versions = v34.version(e, root)[0], dict(version35={}, version36={})
    for m, t in old.items():
        s = build(e, m, own[m], credited[m], time)
        previous, current = np.maximum(e["minutes"][m], 10), np.maximum(workload(e, m), 10)
        worth = v31.value(t, previous, BALANCE, v34.SCALE["fringe"])
        before = score(v35.lined_up(worth, t.pos), v35.SCALE)
        for k, points, minutes, saving in (("version35", before, previous, t.saving),
                                           ("version36", overall(s, current, FIT), current, s.saving)):
            hours = minutes/60*82
            level = points.groupby(t.pos).transform(lambda v: v[t.hours > 20].mean())
            versions[k][m] = t.assign(rate=((points-level)*.46/hours).fillna(0), saving=saving)
    games = []
    for y in TESTS:
        ice, margin = v3.ledger(e, y)
        games.append(v3.monthly_margins(planned_ice(ice, margin, past[y-1]["frame"]), margin, versions, e["month"]).assign(year=y))
    t = margin_scores(pd.concat(games, ignore_index=True), list(versions))
    t.to_csv(out/"margins.csv", index=False)
    print(t.round(4).to_string())


def today(e, root):
    """All five ratings after the last game, and overall on opening day."""
    (own, *_), (credited, *_) = formulas(e, root)
    when, time = e["when"], phase_time(e)
    m, start = len(when), int(when.index[when.year == NOW][0])
    s, before, plain = (build(e, k, own[k], credited[k], time, b) for k, b in ((m, True), (start, True), (m, False)))
    minutes, f = workload(e, m), own[m]
    out = pd.DataFrame(dict(name=[e["names"][i] for i in e["ids"]], pos=s.pos,
                            rating=display(overall(s, minutes, FIT))),
                       index=s.index).join(display(rated(s, FIT)))
    active = f.last_day >= when["first"][start]
    out["overall_rank"] = out.rating[active].rank(ascending=False, method="min")
    out["rank"] = out.rating[active].groupby(s.pos).rank(ascending=False, method="min")
    out = out.assign(opening_rating=display(overall(before, workload(e, start), FIT)),
                     bonus_points=out.rating-display(overall(plain, minutes, FIT)), minutes=minutes, pp_share=s.pp_share,
                     pk_share=s.pk_share, last_day=f.last_day)[f.hours > 0]
    out["last_day"] = [date.fromordinal(int(d)).isoformat() for d in out.last_day]
    return out.rename_axis("id").sort_values("rating", ascending=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["fit", "margins"])
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v36"
    folder.mkdir(exist_ok=True)
    dict(fit=publish, margins=margins)[args.step](args.root, folder)

"""Hockey season rating. How good each player's season was, from that season's games alone.

The talent rating says how good a player is now and uses every season. This one never looks past the
season it rates, counts all of its games the same, and gives nothing for games missed.

Most of the formula is the talent rating's (version 3.4, with version 3.5's position mix), learned
again for a different question. One game in five is hidden, players are described by the other four,
and the weights are whatever best explains the hidden games. Repeated five times, every game is
hidden once. That rewards how well someone played and discounts what did not carry into other games.

evidence  describe every player in every season, five times with a fifth of the games hidden and once in full
learn     work out the fixed numbers below. Rerun only to publish new ones
test      explain the hidden games of each season with weights from earlier seasons only
history   rate every season, the one in progress included
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import minimize
from threadpoolctl import threadpool_limits

import hockey_v31 as v31
import hockey_v32 as v32
import hockey_v33 as v33
import hockey_v34 as v34
import hockey_v35 as v35
from hockey_candidate import margin_scores
from hockey_candidate_votes import overlap
from hockey_defense import group_ids
from hockey_games import FIRST, NOW
from hockey_state import SKATER, SUMS, design, features, load, player_days, positions, solve
from hockey_talent import ATTACK, lineup_matrix
from hockey_v2 import TESTS
from hockey_v3 import ALL_ATTACK, ALL_DEFENSE, ALL_POWER, HALF, HOLD, NEW, SHIFT, inputs
from hockey_v31 import MIX, REGULARS, TIE, by_position, groups, score
from hockey_v34 import CREDIT, HOURS, clear, combine, decline, with_without
from hockey_v36 import display

FOLDS = 5
FULL = FOLDS                                    # the last description of a season uses all of its games
DAY = 1000.                                     # any date will do: a season rating has only one
PAST = range(2019, NOW)                         # finished seasons that set the scale, as in the talent rating
PLAY, UNIT = ([f for f in k if f != "usage"] for k in (ATTACK, ALL_POWER))      # everything but ice time
STOP = ["chances", "pk_role"]
EVEN = .8                                       # share of a skater's ice time at five-on-five
CALLS = 14                                      # hours that pull penalty results toward none. 5 kept too much luck
TALENT = "talent before the season"
# Set once from finished seasons, so a rating never changes because the pool of players did.
REAL = .00423
FRINGE = dict(F=-.2275, D=-.1770, G=-.3333)
AVERAGE = 7.122
CURVES = dict(F=v35.FLAT["F"], D=(.000, .943, 1.037), G=(.000, .287, .376))
SCALE = dict(average=5.623, best=23.362)


def part(s, keep):
    """A season cut down to some of its games."""
    g = s["games"].index[keep]
    q, k = np.isin(s["context"][:, 0], g), np.isin(s["kills"][:, 0], g)
    return {**s, "games": s["games"].loc[g], "rows": s["rows"][s["rows"].game.isin(g)], "shifts": s["shifts"][q],
            "context": s["context"][q], "kills": s["kills"][k]}


def hidden(s, k):
    """Every fifth game in date order, so each fifth covers the whole season."""
    return np.arange(len(s["games"])) % FOLDS == k


def on_ice(c, ids, credit):
    """Chances and goals for, and chances prevented, with each player on the ice, per hour.

    Home ice, the start of the shift, the score and the five opponents are allowed for. Teammates are
    not. Opponents are rated on the same games, with their own teammates and opponents allowed for.
    """
    n, x, h = len(ids), lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
    ours, theirs, game = x[:, :n], x[:, n:2*n], x[:, 2*n:].toarray()
    y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
    y = y-h[:, None]*(y.sum(axis=0)/h.sum())
    y = y-h[:, None]*(game @ np.linalg.solve(game.T @ (game*h[:, None]), game.T @ y))
    creation, _, chances = credit
    stopped, threat = h*(theirs @ chances), h*(ours @ creation)
    total = np.column_stack([*(ours.T @ (k+stopped) for k in y.T), -(theirs.T @ (y[:, 0]-threat))])
    return total/(ours.T @ h+HOURS)[:, None]


def describe(s, ids, pos, year):
    """What a set of games says about every player. Each game counts the same."""
    days, _ = player_days({year: s}, ids, {year: pos})
    total = np.stack([np.bincount(days["who"], v, len(ids)) for v in days["values"].T], axis=1)
    keepers, clubs = ids[pos == "G"], pd.Index(np.unique(s["games"][["home", "away"]]))
    x, hours, y, _ = design({**s, "games": s["games"].assign(month=0)}, ids, keepers, clubs, 0)
    credit = solve((x.T @ x.multiply(hours[:, None])).toarray(), x.T @ y, len(ids), len(keepers))
    credited = features(total, credit, pos)
    own = credited.copy()
    own[CREDIT] = on_ice(s["shifts"], ids, credit)
    drop, error = decline(with_without(s, ids, year).assign(w=1.), len(ids))
    r = s["rows"][(s["rows"].pos == 2) & (s["rows"].time > 0)]
    who, ratio = ids.get_indexer(r.id), r.allowed.sum()/r.xga.sum()       # xG matched to the season's goals
    nets = np.column_stack([np.bincount(who, v, len(ids)) for v in (r.xga*ratio, r.allowed, r.time/3600)])
    return dict(own=own.to_numpy(), credited=credited.to_numpy(), drop=drop, error=error, nets=nets,
                hours=total[:, SUMS.index("time")]/3600, games=total[:, SUMS.index("gp")],
                club_games=club_games(s, ids))


def club_games(s, ids):
    """Games by each player's latest club, so the season in progress reads on the same scale as a full one."""
    g, r = s["games"], s["rows"][s["rows"].time > 0]
    count = pd.concat([g.home, g.away]).value_counts()
    at = g.reindex(r.game)
    last = pd.Series(np.where(r.side == 1, at.home, at.away), r.id).groupby(level=0).last()
    return last.map(count).reindex(ids).fillna(0).to_numpy()


def totals(table, s, ids, pos):
    """Hidden games reduced to the sums that the weights are fitted on, in version 3.2's layout."""
    seen = table[:, SKATER.index("hours")] > 0
    a, d, w = (by_position(inputs(table, pos, seen, k), pos) for k in (ALL_ATTACK, ALL_DEFENSE, ALL_POWER))
    new = np.column_stack([~seen & (pos == p) for p in "FD"]).astype(float)
    light = by_position(v32.light_use(table, pos, seen)[:, None], pos)
    c, n, blue = s["shifts"], len(ids), (pos == "D").astype(float)
    x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
    ours, theirs = x[:, :n], x[:, n:2*n]
    z = np.hstack([ours @ a, -(theirs @ d), ours @ new, -(theirs @ new), x[:, 2*n:].toarray(),
                   ours @ light-theirs @ light])
    y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
    y = y-hours[:, None]*(y.sum(axis=0)/hours.sum())
    pk = s["kills"]
    shooters, killers, t = group_ids(pk[:, 7:12], ids), group_ids(pk[:, 3:7], ids), pk[:, 13]/3600
    v = np.hstack([shooters @ w, -(killers @ d), (shooters @ blue)[:, None], (killers @ blue)[:, None], pk[:, 16:17],
                   np.ones((len(pk), 1))])
    return dict(hours=hours.sum(), gram=z.T @ (z*hours[:, None]), rhs=z.T @ y,
                kill_hours=t.sum(), kill_gram=v.T @ (v*t[:, None]), kill_rhs=v.T @ pk[:, 14:16])


def one_season(root, year):
    seasons, ids = load(root, [year])
    return seasons[year], ids, positions(seasons, ids)[year]


def collect(args):
    root, year = args
    with threadpool_limits(limits=3):
        s, ids, pos = one_season(root, year)
        found, added = [], {}
        for k in range(FOLDS+1):
            out = hidden(s, k)
            found.append(describe(part(s, ~out), ids, pos, year))
            if k < FOLDS:
                for name in ("own", "credited"):
                    for field, v in totals(found[-1][name], part(s, out), ids, pos.to_numpy()).items():
                        added[f"{name}-{field}"] = added.get(f"{name}-{field}", 0)+v
    np.savez_compressed(root/f"hockey-evidence/season/{year}.npz", ids=ids, pos=pos.to_numpy(str), **added,
                        clubs=s["games"].home.nunique(),
                        **{k: np.stack([f[k] for f in found]) for k in found[0]})
    return year


def save_evidence(root, years):
    with ProcessPoolExecutor(3) as pool:
        for year in pool.map(collect, [(root, y) for y in years]):
            print(year, flush=True)


def read(root, years):
    out = {}
    for y in years:
        with np.load(root/f"hockey-evidence/season/{y}.npz") as z:
            d = {k: z[k] for k in z.files}
        out[y] = {**d, "ids": pd.Index(d["ids"]), "pos": pd.Series(d["pos"], index=d["ids"])}
    return out


def sums(d, name):
    return {k.split("-")[1]: x for k, x in d.items() if k.startswith(name+"-")}


def fit(blocks):
    """Five-on-five weights for each season from earlier ones, and under the year after the last from all.

    Version 3.2's fit without ice time. A coach's trust is partly earned in other years.
    """
    fields = [("attack", f) for f in PLAY]+[("defense", f) for f in STOP]
    want = [(*f, p) for f in fields for p in "FD"]+v32.LIGHT+SHIFT
    ix = [v32.COLUMNS.index(c) for c in want]
    prior = np.diag([HOLD/10 if c[1] in (*NEW, "light_use") else HOLD/1000 for c in want])
    for i in range(0, 2*len(fields), 2):
        prior[i:i+2, i:i+2] = HOLD/2*np.array([[1+TIE, 1-TIE], [1-TIE, 1+TIE]])
    left, right, seen, out = 0, 0, 0, {}
    for y in sorted(blocks):
        b = blocks[y]
        left, seen = left+b["gram"][np.ix_(ix, ix)], seen+b["hours"]
        right = right+b["rhs"][ix] @ [MIX, 1-MIX]
        out[y+1] = pd.Series(np.linalg.solve(left+prior*seen, right), index=pd.MultiIndex.from_tuples(want))
    return out


def formulas(seasons):
    """Weights for the own rating, the credited rating and special teams, by season, from earlier seasons."""
    own, credited = ({y: sums(d, k) for y, d in seasons.items()} for k in ("own", "credited"))
    fits = fit(own), fit(credited), v31.walk(own, TIE, MIX, True, UNIT, STOP)
    return {y: tuple(f[y] for f in fits) for y in fits[0]}


def as_known(d, k, name):
    """One description of a season in the form the talent rating's own functions read."""
    table = d[name][k]
    seen = table[:, SKATER.index("hours")] > 0
    return dict(when=pd.DataFrame(dict(year=[0], first=[DAY])), ids=d["ids"], pos={0: d["pos"]},
                last=np.where(seen, DAY, 0)[None], states={HALF: {0: table}})


def rated(d, k, weights, real):
    """Per-hour ratings from one description of a season. `real` is how much goalies differ beyond luck."""
    x, allowed, hours = d["nets"][k].T
    saving = np.divide(x-allowed, hours, out=np.zeros(len(x)), where=hours > 0)*real*x/(1+real*x)
    own, credited = (v32.rating(as_known(d, k, name), 0, w, weights[2], saving)
                     for name, w in (("own", weights[0]), ("credited", weights[1])))
    t, played = combine(own, credited, clear(d["drop"][k], d["error"][k])), d["hours"][k]
    return t.assign(discipline=t.discipline*(played+5)/(played+CALLS))


def rate(t):
    return groups(t).sum(axis=1)                # whole games weigh the three parts about the same


def spread(d):
    """How much goalies really differed in one season, beyond luck on their shots."""
    x, allowed, _ = d["nets"][FULL].T
    return max(0., ((x-allowed)**2-allowed).sum()/(x**2).sum())


def outside(d, k):
    """Players past the league's most used at their position: nobody's regular."""
    hours = pd.Series(d["hours"][k], d["ids"])
    rank = hours.groupby(d["pos"].to_numpy()).rank(ascending=False, method="first")
    return (rank > d["pos"].map(REGULARS).fillna(0)*int(d["clubs"])).to_numpy()


def shortfall(args):
    """What fringe players did in hidden games, against their ratings for skaters and on shots for goalies."""
    root, year, weights, real = args
    with threadpool_limits(limits=3):
        s, ids, pos = one_season(root, year)
        d, n, left, right, square, count = read(root, [year])[year], len(ids), 0, 0, 0, 0
        nets, level = np.zeros(2), np.zeros((2, 2))
        for k in range(FOLDS):
            h, t, out = part(s, hidden(s, k)), rated(d, k, weights, real), outside(d, k)
            c = h["shifts"]
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            goals = np.r_[c[:, 15], c[:, 16]]
            goals = goals-hours*goals.sum()/hours.sum()
            ours, theirs, skater = x[:, :n], x[:, n:2*n], (pos != "G").to_numpy()
            z = np.column_stack([ours @ t.attack.to_numpy()-theirs @ t.defense.to_numpy(),
                                 (ours-theirs) @ (out & skater).astype(float), x[:, 2*n:].toarray()])
            left, right = left+z.T @ (z*hours[:, None]), right+z.T @ goals
            square, count = square+(goals**2/hours).sum(), count+len(z)
            r = h["rows"][(h["rows"].pos == 2) & (h["rows"].time > 0)]
            r = r.assign(saved=r.xga*r.allowed.sum()/r.xga.sum()-r.allowed)[out[ids.get_indexer(r.id)]]
            nets += [r.saved.sum(), r.time.sum()/3600]
            for i, p in enumerate("FD"):
                q = out & (pos == p).to_numpy()
                level[i] += [(rate(t)*d["hours"][k])[q].sum(), d["hours"][k][q].sum()]
    return dict(left=left, right=right, square=square, count=count, nets=nets, level=level)


def fit_curves(tables):
    """Version 3.5's curves with every position starting at zero.

    Someone who barely played added nothing at any position. The fit stops where regular jobs run out.
    """
    def curves(x):
        return dict(F=v35.FLAT["F"], D=(0., *x[:2]), G=(0., *x[2:]))

    def loss(x):                                # both pieces must rise, so order within a position never flips
        return misfit(tables, curves(x))+1e3*max(0., .1-min(x[0], x[0]+x[1], x[2], x[2]+x[3]))
    best = None
    for start in ([1., 0., 1., 0.], [1.1, .5, .6, 0.]):
        for size in (.15, .5):                  # counts move in steps, so start from a few sizes of first move
            options = dict(initial_simplex=np.vstack([start, start+size*np.eye(4)]), xatol=1e-3, fatol=1e-4,
                           maxiter=400)
            found = minimize(loss, start, method="Nelder-Mead", options=options)
            best = found if best is None or found.fun < best.fun else best
    return {p: tuple(float(k) for k in x) for p, x in curves(best.x).items()}


def misfit(tables, curves):
    return v35.misfit(tables, curves, v35.DEPTHS[v35.DEPTHS <= sum(REGULARS.values())*v32.CLUBS])


def learn(root, out):
    """Everything that is set once: how much goalies differ, the fringe level, the position curves and the scale."""
    seasons = read(root, range(FIRST, NOW))
    weights, real = formulas(seasons), float(np.mean([spread(d) for d in seasons.values()]))
    with ProcessPoolExecutor(3) as pool:
        found = list(pool.map(shortfall, [(root, y, weights[y], real) for y in PAST]))
        c, cover = v33.solve(*(sum(f[k] for f in found) for k in ("left", "right", "square", "count")))
        miss, error = EVEN*c[1], EVEN*np.sqrt(cover[1, 1])
        (saved, hours), level = sum(f["nets"] for f in found), sum(f["level"] for f in found)
        fringe = {**{p: float(a/b+miss) for p, (a, b) in zip("FD", level)}, "G": float(saved/hours)}
        tables = {y: table(seasons[y], weights[NOW], real, fringe) for y in PAST}
        average = float(np.mean([t.value[t.regular].mean() for t in tables.values()]))
        unit = {y: t[["pos", "regular"]].assign(value=t.value*v35.KNEE/average) for y, t in tables.items()}
        past = list(unit.values())
        curves, *others = pool.map(fit_curves, [past, *([unit[k] for k in PAST if k != y] for y in PAST)])
    unseen = [misfit([unit[y]], x) for y, x in zip(PAST, others)]
    found = dict(real=real, fringe=fringe, miss=float(miss), miss_error=float(error),
                 goalie_error=float(np.sqrt(v33.SAVE_NOISE/hours)), average=average, curves=curves,
                 scale=v35.anchors(past, curves), before=misfit(past, v35.FLAT), after=misfit(past, curves),
                 unseen=float(np.mean(unseen)))
    (out/"learned.json").write_text(json.dumps(found, indent=1))
    print(json.dumps(found, indent=1))


def table(d, weights, real=None, fringe=None):
    """Everyone who played in a season, with value in goals above a fringe player over 82 games.

    Value builds up with ice time, so a game missed is worth nothing.
    """
    real, fringe = real or REAL, fringe or FRINGE
    t, games = rated(d, FULL, weights, real), d["games"][FULL]
    hours = d["hours"][FULL]*82/np.maximum(d["club_games"][FULL], 1)      # clubs with fewer games are scaled up
    t = t.assign(rate=rate(t), games=games, club_games=d["club_games"][FULL], season_hours=hours,
                 regular=~outside(d, FULL))
    t["value"] = (t.rate-t.pos.map(fringe))*hours
    return t[(games > 0) & (t.pos != "")]


def rating(t, value):
    """A value on the uncapped display scale, with positions lined up to the league-wide mix."""
    return display(score(v35.lined_up(value*v35.KNEE/AVERAGE, t.pos, CURVES), SCALE))


def planned(h, d, k, ids):
    """Expected hours for everyone who dressed: each skater's usual share, and the goalies who played."""
    r = h["rows"][h["rows"].time > 0]
    who, skater = ids.get_indexer(r.id), (d["pos"].to_numpy() != "G")[ids.get_indexer(r.id)]
    usual = np.where(d["games"][k] > 0, d["hours"][k]/np.maximum(d["games"][k], 1), 1/6)[who]
    side = [r.game.to_numpy(), r.side.to_numpy()]
    team = pd.DataFrame(dict(time=r.time.to_numpy()*skater, usual=usual*skater)).groupby(side).transform("sum")
    hours = np.where(skater, usual*team.time/team.usual, r.time)/3600
    return who, h["games"].index.get_indexer(r.game), hours*r.side.to_numpy()


def judge(args):
    """Each hidden game's results next to what every rating expected from the players who took part."""
    root, year, weights, role, before = args
    with threadpool_limits(limits=3):
        s, ids, _ = one_season(root, year)
        d, n, out = read(root, [year])[year], len(ids), []
        for k in range(FOLDS):
            h, t = part(s, hidden(s, k)), rated(d, k, weights, REAL)
            line = v31.rating(as_known(d, k, "own"), 0, role, weights[2], t.saving)
            line["discipline"] = t.discipline   # only five-on-five play differs
            c, games = h["shifts"], h["games"]
            x, hours, at = lineup_matrix(c, ids), c[:, 10]/3600, games.index.get_indexer(h["context"][:, 0])
            found = dict(year=year, chances=np.bincount(at, c[:, 13]-c[:, 14], len(games)),
                         goals=np.bincount(at, c[:, 15]-c[:, 16], len(games)), margin=games.margin.to_numpy())
            who, game, ice = planned(h, d, k, ids)
            for name, f in {"season": t, "line and club": line, TALENT: before}.items():
                net = x[:, :n] @ f.attack.to_numpy()-x[:, n:2*n] @ f.defense.to_numpy()
                found[name+" five"] = np.bincount(at, hours*(net[:len(c)]-net[len(c):]), len(games))
                total = f.rate if name == TALENT else rate(f)
                found[name+" whole"] = np.bincount(game, total.to_numpy()[who]*ice, len(games))
            out.append(pd.DataFrame(found, index=games.index))
    return pd.concat(out)


def test(root, out):
    """Hidden games and award votes. Weights for a season come from earlier seasons, and votes set nothing."""
    seasons = read(root, range(FIRST, NOW+1))
    done = {y: d for y, d in seasons.items() if y < NOW}
    weights = formulas(done)
    role = v31.walk({y: sums(d, "own") for y, d in done.items()}, TIE, MIX,
                    attack=["line", "club_scoring"], defense=["line", "club_prevention"])
    e = v34.gather(root)
    talent, before = v34.version(e, root)[0], {}
    for y in [*TESTS, NOW]:
        t = talent[int(e["when"].index[e["when"].year == y][0])]
        t = t.assign(rate=v31.rate(t, v34.SCALE["balance"]))
        before[y] = t[["attack", "defense", "rate"]].reindex(seasons[y]["ids"]).fillna(0)
    with ProcessPoolExecutor(3) as pool:
        games = pd.concat(pool.map(judge, [(root, y, weights[y], role[y], before[y]) for y in before]))
    rows = []
    for span, t in {"2022-26": games[games.year < NOW], "2026-27": games[games.year == NOW]}.items():
        for target, kind in (("chances", "five"), ("goals", "five"), ("margin", "whole")):
            names = [f"{k} {kind}" for k in ("season", "line and club", TALENT)]
            rows.append(margin_scores(t.assign(actual=t[target]), names).assign(seasons=span, target=target))
    rows = pd.concat(rows)
    rows.to_csv(out/"test.csv", index=False)
    print(rows.round(3).to_string(index=False))
    votes, hits = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/award-votes.csv"), []
    after = pd.read_csv(root/"hockey-evidence/v35/history.csv")
    for y in TESTS:
        t = table(seasons[y], weights[NOW])
        t["defense"] = (t.ev_share*t.defense+t.kill)*t.season_hours
        q = after[after.season == y].set_index("id")
        points = one_season(root, y)[0]["rows"].groupby("id")[["goals", "a1", "a2"]].sum().sum(axis=1)
        hits += overlap(t.assign(value=rating(t, t.value)), votes, y, "season")
        hits += overlap(q.assign(value=q.rating, defense=np.nan), votes, y, "talent after the season")
        hits += [h for h in overlap(t.assign(value=points.reindex(t.index)), votes, y, "points")
                 if h["award"] in ("Hart", "Norris")]
    hits = pd.DataFrame(hits)
    hits.to_csv(out/"votes.csv", index=False)
    print(hits.groupby(["award", "measure", "model"]).hits.sum().unstack().to_string())


def finished(t):
    """Ratings, places and the parts behind them, for everyone who played in one season."""
    ice, bonus = t.season_hours, t.ev_share*t.bonus*t.season_hours
    t = t.assign(rating=rating(t, t.value), bonus_points=rating(t, t.value)-rating(t, t.value-bonus),
                 minutes=60*t.season_hours*t.club_games/82/t.games, attack_goals=t.ev_share*t.attack*ice,
                 defense_goals=t.ev_share*t.defense*ice, power_play_goals=t.power*ice, penalty_kill_goals=t.kill*ice,
                 penalty_goals=t.discipline*ice, saving_goals=t.saving*ice, fringe_goals=t.value-t.rate*ice)
    # The same play with no games missed. No goalie plays them all, so goalies have none.
    t["every_game_rating"] = rating(t, t.value*t.club_games/t.games).where((t.games >= t.club_games/4) & (t.pos != "G"))
    t["overall_rank"] = t.rating.rank(ascending=False, method="min")
    t["rank"] = t.groupby("pos").rating.rank(ascending=False, method="min")
    return t


def history(root, out):
    """Every season with the same formula. The one in progress reads as a full season at the same pace."""
    seasons = read(root, range(FIRST, NOW+1))
    weights = formulas({y: d for y, d in seasons.items() if y < NOW})[NOW]
    days, _ = load(root, range(FIRST, NOW+1))
    names, rows, counts, depths = v31.full_names(days), [], [], [10, 25, 50, 100, 200, 400, 600, 900]
    for y, d in seasons.items():
        t = finished(table(d, weights))
        rows.append(t.assign(season=y, name=[names[i] for i in t.index]))
        mix = v35.mix(t.rating, t.pos, np.array(depths))
        counts += [dict(season=y, depth=k, **{p: int(mix[p][i]) for p in "FDG"}) for i, k in enumerate(depths)]
        best = rows[-1].nlargest(12, "rating")[["name", "pos", "rating"]].to_numpy()
        print(y, ", ".join(f"{a} {p} {b:.0f}" for a, p, b in best))
    front = ["season", "name", "pos", "rating", "overall_rank", "rank", "every_game_rating", "games", "minutes",
             "value", "attack_goals", "defense_goals", "power_play_goals", "penalty_kill_goals", "penalty_goals",
             "saving_goals", "fringe_goals", "bonus_points"]
    t = pd.concat(rows)[front].rename_axis("id").sort_values(["season", "rating"], ascending=[True, False])
    t.to_csv(out/"history.csv")
    t[t.season == NOW].to_csv(out/"this-season.csv")
    counts = pd.DataFrame(counts)
    counts.to_csv(out/"mix.csv", index=False)
    print(counts[counts.season.isin(PAST)].groupby("depth")[list("FDG")].mean().round(1).join(
        counts[counts.season == NOW].set_index("depth")[list("FDG")], rsuffix=" now").to_string())
    print("games through", pd.Timestamp.fromordinal(int(days[NOW]["games"].day.max())).date())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["evidence", "learn", "test", "history"])
    parser.add_argument("--years", type=int, nargs="+", default=range(FIRST, NOW+1),
                        help="Seasons to describe, for evidence. Finished seasons do not change")
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/season"
    folder.mkdir(exist_ok=True)
    if args.step == "evidence":
        save_evidence(args.root, args.years)
    else:
        dict(learn=learn, test=test, history=history)[args.step](args.root, folder)

"""Hockey talent, version 3.2. Version 3.1 with a fairer balance of forwards and defensemen.

With little ice time to go on, version 3.1 fell back toward an average player. That flattered
fringe defensemen and shortchanged fringe forwards, so good defensemen looked closer to
replaceable than they are. Here later shifts decide what light use says about a player at each
position. Only the net effect counts. Depth lines also play a slower game at both ends, but that
is how they are used, and crediting it made full-game forecasts worse. Everything else is version 3.1.

blocks     add light use to every month's shift totals. Run version 3.1's blocks first
scale      work out the fixed numbers below. Rerun only to publish a new scale
backtest   forecast every month of the seasons ending 2022-26
check      forecast every month of 2026-27 so far, or only games from --start onward
positions  compare fringe players and whole games with what the ratings expect, by position
current    write ratings as of the day after the last game
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from datetime import date
import json
from pathlib import Path

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

import hockey_v3 as v3
import hockey_v31 as v31
from hockey_attribution import comparisons
from hockey_candidate import DEFEND, evidence as load_evidence, load_season, margin_scores
from hockey_candidate_votes import overlap
from hockey_games import FIRST, NOW
from hockey_offense import planned_ice
from hockey_state import SKATER, load, positions
from hockey_talent import ATTACK, lineup_matrix
from hockey_v2 import TESTS
from hockey_v3 import (ALL_ATTACK, ALL_DEFENSE, BEGIN, HALF, HOLD, NEW, SHIFT, goalie_walk, inputs, last_played,
                       read_states)
from hockey_v31 import LEARN, MIX, REGULARS, TIE, balance, by_position, opening, prepare, rate, score, season, value

CLUBS = 32
LIGHT = [("net", "light_use", p) for p in "FD"]
COLUMNS = v31.COLUMNS+LIGHT
# Set once from the seasons ending 2019-26, so a rating never changes because the pool of players did.
SCALE = dict(balance=dict(five=1.529, special=1.020, goalie=.958), fringe=dict(F=-.1564, D=-.1312, G=-.0614),
             average=6.000, best=36.125)


def light_use(table, pos, active):
    """0 for anyone with at least the ice time of the league's last regular, rising to 1 with none."""
    hours, out = np.nan_to_num(table[:, SKATER.index("hours")].astype(float)), np.zeros(len(pos))
    for p in "FD":
        q = (pos == p) & (hours > 0)
        used = np.sort(hours[q & active])[::-1]
        if len(used):
            out[q] = 1-np.clip(hours[q]/used[min(REGULARS[p]*CLUBS, len(used))-1], 0, 1)
    return out


def project(args):
    """One season's five-on-five shifts reduced to totals, as in version 3.1, with light use added."""
    root, year = args
    with threadpool_limits(limits=3):
        seasons, ids = load(root, range(FIRST, NOW+1))
        pos = positions(seasons, ids)[year].to_numpy()
        when = pd.concat([s["games"].groupby("month").day.agg(["min", "size"]) for s in seasons.values()])
        last, s, table, n, out = last_played(seasons, ids, when), seasons[year], read_states(root, HALF)[0], len(ids), {}
        for m in np.unique(s["games"].month):
            if m < BEGIN:
                continue
            active = last[m] >= when["min"][m]-365
            a, d = (by_position(inputs(table[m], pos, active, k), pos) for k in (ALL_ATTACK, ALL_DEFENSE))
            new = np.column_stack([(last[m] == 0) & (pos == p) for p in "FD"]).astype(float)
            light = by_position(light_use(table[m], pos, active)[:, None], pos)
            c = s["shifts"][np.isin(s["context"][:, 0], s["games"].index[s["games"].month == m])]
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            ours, theirs = x[:, :n], x[:, n:2*n]
            z = np.hstack([ours @ a, -(theirs @ d), ours @ new, -(theirs @ new), x[:, 2*n:].toarray(),
                           ours @ light-theirs @ light])
            y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
            y = y-hours[:, None]*(y.sum(axis=0)/hours.sum())
            out[int(m)] = dict(hours=hours.sum(), gram=z.T @ (z*hours[:, None]), rhs=z.T @ y)
    return out


def save_blocks(root):
    out = {}
    with ProcessPoolExecutor(3) as pool:
        for blocks in pool.map(project, [(root, y) for y in range(FIRST+1, NOW+1)]):
            out.update({f"{k}-{m}": x for m, b in blocks.items() for k, x in b.items()})
    np.savez_compressed(root/"hockey-evidence/games/blocks32.npz", **out,
                        months=sorted({int(k.rsplit("-", 1)[1]) for k in out}))


def read_blocks(root):
    with np.load(root/"hockey-evidence/games/blocks32.npz") as z:
        return {int(m): {k: z[f"{k}-{m}"] for k in ("hours", "gram", "rhs")} for m in z["months"]}


def walk(blocks, defend=DEFEND):
    """Version 3.1's formula with light use, learned at the start of every month from earlier months only."""
    fields = [("attack", f) for f in ATTACK]+[("defense", f) for f in defend]
    want = [(*f, p) for f in fields for p in "FD"]+LIGHT+SHIFT
    ix = [COLUMNS.index(c) for c in want]
    prior = np.diag([HOLD/10 if c[1] in (*NEW, "light_use") else HOLD/1000 for c in want])
    for i in range(0, 2*len(fields), 2):
        prior[i:i+2, i:i+2] = HOLD/2*np.array([[1+TIE, 1-TIE], [1-TIE, 1+TIE]])
    left, right, seen, out = 0, 0, 0, {}
    for m in [*sorted(blocks), None]:
        if seen:
            out[max(blocks)+1 if m is None else m] = pd.Series(np.linalg.solve(left+prior*seen, right),
                                                               index=pd.MultiIndex.from_tuples(want))
        if m is not None:
            b = blocks[m]
            left, seen = left+b["gram"][np.ix_(ix, ix)], seen+b["hours"]
            right = right+b["rhs"][ix] @ [MIX, 1-MIX]
    return out


def rating(e, m, weights, kill_weights, saving):
    """Version 3.1's per-hour ratings plus what light use says about each player, split evenly by end."""
    fields = weights.index.get_level_values(1)
    f = v31.rating(e, m, weights[fields != "light_use"], kill_weights, saving)
    light = light_use(e["states"][HALF][m], f.pos.to_numpy(), e["last"][m] >= opening(e, m)-365)
    for p in "FD":
        for part in ("attack", "defense"):
            f[part] += light*(f.pos == p)*weights["net", "light_use", p]
    return f.assign(light_use=light)


def version(e, blocks, special, defend=DEFEND):
    """Special teams and goalies are version 3.1's, so `special` is its set of blocks."""
    weights, kills = walk(blocks, defend), v31.walk(special, TIE, MIX, True)
    saving = goalie_walk(e["goalies"], e["when"], float(HALF), len(e["ids"]))
    return {m: rating(e, m, weights[m], kills[m], saving[m]) for m in weights if m > BEGIN}, weights, kills


def balanced(e, rated, past, frozen=None):
    """Add each month's per-hour total, with every season's balance learned from earlier seasons."""
    if frozen:
        weights = {y: frozen for y in range(NOW+1)}
    else:
        games = v31.group_margins(e, rated, past, LEARN)
        weights = {y: balance(games[games.year < y]) if y > LEARN[0] else dict(five=1., special=1., goalie=1.)
                   for y in range(NOW+1)}
    return {m: t.assign(rate=rate(t, weights[season(e, m)])) for m, t in rated.items()}, weights


def ballots(e, tables, weights, scales, out):
    # Outside check only. "After" also knows the season being voted on.
    votes, when, rows = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/award-votes.csv"), e["when"], []
    for y in TESTS:
        first, after = (int(when.index[when.year == k][0]) for k in (y, y+1))
        for m, tag, since in ((first, "", when["first"][first]-365), (after, " after", when["first"][first])):
            for k, scale in scales.items():
                f = tables[k][m]
                worth = value(f, e["minutes"][m], weights[k][season(e, m)], scale["fringe"])
                f = f.assign(value=worth, defense=f.ev_share*f.defense+f.kill)[e["last"][m] >= since]
                rows += overlap(f, votes, y, k+tag)
    t = pd.DataFrame(rows)
    t.to_csv(out/"votes.csv", index=False)
    print(t.groupby(["award", "measure", "model"]).hits.sum().unstack().join(
        t[t.model == "version32"].groupby(["award", "measure"]).entries.sum()).to_string(), flush=True)


CHECKS = [("no_players", k) for k in ("role", "version3", "version31", "version32")]+[
    (k, "version32") for k in ("role", "version3", "version31")]


def test(root, tests, out, name, start=0):
    """Same games, same expected minutes and same scoring as the version 3 and 3.1 tests."""
    e, past = prepare(root), load_evidence(root, range(2019, NOW))
    if NOW in tests:
        past = {**past, NOW: load_season((root/"hockey-evidence/games", NOW))}
    if start and (e["day"] >= start).sum() < v3.ENOUGH:
        raise ValueError(f"Only {(e['day'] >= start).sum()} of {v3.ENOUGH} games are ready")
    special, scales = v31.read_blocks(root), dict(version32=SCALE, version31=v31.SCALE)
    rated = dict(version32=version(e, read_blocks(root), special)[0], version31=v31.version(e, special)[0])
    tables, weights = {}, {}
    for k, t in rated.items():
        tables[k], weights[k] = balanced(e, t, past, scales[k]["balance"] if NOW in tests else None)
    tables.update(version3=v3.version(e, v3.make_plan())[0], role=v3.version(e, v3.ROLE)[0])
    scores, games = v3.compare_versions(e, tables, past, tests, start)
    by = games.groupby("year")[[*tables, "actual"]].corr()["actual"].unstack()[list(tables)].T
    results = dict(goals=comparisons(scores, CHECKS),
                   margins=margin_scores(games, list(tables)).merge(by, left_on="model", right_index=True))
    if NOW not in tests:
        results["movers"] = v31.movers(e, {k: tables[k] for k in scales})
    for k, t in results.items():
        t.to_csv(out/f"{name}-{k}.csv", index=False)
        print(t.round(3).to_string(), flush=True)
    if NOW not in tests:
        ballots(e, tables, weights, scales, out)


def fringe_groups(e, year, m, pos):
    """Different ways to say who has no regular job, so no conclusion rests on one of them."""
    ice, n, jobs = e["skaters"], len(pos), pd.Series(pos).map(dict(F=12, D=6)).fillna(np.inf)*CLUBS
    before = ice[ice.month < m]

    def outside(p):
        used = pd.Series(np.bincount(p.who, p.minutes, n))
        return (used.groupby(pos).rank(ascending=False, method="first") > jobs).to_numpy()

    recent, two = (outside(before[before.day >= opening(e, m)-k]) for k in (365, 730))
    club = ice[ice.year == year].groupby(["club", "who"]).minutes.sum().reset_index()
    club["pos"] = pos[club.who]
    rank = club.groupby(["club", "pos"]).minutes.rank(ascending=False, method="first")
    regular = np.isin(np.arange(n), club.who[rank <= club.pos.map(dict(F=12, D=6))])
    return {"past year": recent, "past two years": recent & two,
            "past year, 25 or more games before": recent & (np.bincount(before.who, minlength=n) >= 25),
            "this season, league": outside(ice[ice.year == year]), "this season, club": ~regular}


def position_check(root, out):
    """How far fringe players' later results were from their ratings, and what whole games say by position."""
    e, past = prepare(root), load_evidence(root, range(2019, NOW))
    special = v31.read_blocks(root)
    rated = dict(version31=v31.version(e, special)[0], version32=version(e, read_blocks(root), special)[0])
    seasons, ids = load(root, range(FIRST, NOW+1))
    n, fits, rows = len(ids), {}, []
    for y in LEARN:
        s, pos = seasons[y], e["pos"][y].to_numpy()
        month = s["games"].month.reindex(s["context"][:, 0]).to_numpy()
        for m in np.unique(month):
            c = s["shifts"][month == m]
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            target = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
            target = target-hours[:, None]*(target.sum(axis=0)/hours.sum())
            groups = {name: np.hstack([np.column_stack([x[:, :n] @ f, -(x[:, n:2*n] @ f)])
                                       for f in ((g & (pos == p)).astype(float) for p in "FD")])
                      for name, g in fringe_groups(e, y, m, pos).items()}
            for k, t in rated.items():
                a, d = t[m].attack.to_numpy(), t[m].defense.to_numpy()
                base = np.column_stack([q for p in "FD" for q in (x[:, :n] @ (a*(pos == p)),
                                                                  -(x[:, n:2*n] @ (d*(pos == p))))]+[x[:, 2*n:].toarray()])
                for name, g in groups.items():
                    z = np.hstack([g, base])
                    f = fits.setdefault((name, k), [0, 0, 0, 0])
                    fits[name, k] = [f[0]+z.T @ (z*hours[:, None]), f[1]+z.T @ target,
                                     f[2]+(target**2/hours[:, None]).sum(axis=0), f[3]+len(z)]
    for (name, k), (left, right, total, count) in fits.items():
        c, inverse = np.linalg.solve(left, right), np.linalg.inv(left)
        noise = (total-(c*right).sum(axis=0))/count
        for who, pick in (("F", [1, 1, 0, 0]), ("D", [0, 0, 1, 1]), ("D less F", [-1, -1, 1, 1])):
            w = np.r_[pick, np.zeros(len(left)-4)]
            error = 1.96*np.sqrt(noise*(w @ inverse @ w))
            rows.append(dict(fringe=name, model=k, players=who, goals=w @ c[:, 1], goals_error=error[1],
                             xg=w @ c[:, 0], xg_error=error[0]))
    fringe = pd.DataFrame(rows)
    rows = []
    for k, t in rated.items():
        split = {p: {m: f.assign(rate=v31.groups(f).five.where(f.pos == p, 0)) for m, f in t.items()} for p in "FD"}
        split.update({q: {m: f.assign(rate=v31.groups(f)[q]) for m, f in t.items()} for q in ("special", "goalie")})
        games = []
        for y in LEARN:
            ice, margin = v3.ledger(e, y)
            c, five = seasons[y]["shifts"], seasons[y]["context"][:, 0]
            five = pd.DataFrame(dict(five_goals=c[:, 15]-c[:, 16], five_xg=c[:, 13]-c[:, 14])).groupby(five).sum()
            g = v3.monthly_margins(planned_ice(ice, margin, past[y-1]["frame"]), margin, split, e["month"])
            games.append(g.join(five, on="game"))
        g = pd.concat(games)
        z = np.column_stack([g[list(split)], np.ones(len(g))])
        inverse = np.linalg.inv(z.T @ z)
        for target in ("actual", "five_goals", "five_xg"):
            c, left = np.linalg.lstsq(z, g[target], rcond=None)[:2]
            noise = left[0]/(len(z)-z.shape[1])
            for part, w in (*zip(split, np.eye(5)), ("D less F", np.array([-1, 1, 0, 0, 0]))):
                rows.append(dict(model=k, target=target, part=part, weight=w @ c,
                                 error=1.96*np.sqrt(noise*(w @ inverse @ w))))
    whole = pd.DataFrame(rows)
    for name, t in dict(fringe=fringe, whole=whole, seasons=season_mix(e, root, special)).items():
        t.to_csv(out/f"positions-{name}.csv", index=False)
        print(t.round(3).to_string(), flush=True)


def season_mix(e, root, special):
    """Spread among regulars and the positions of the best 50 each season, with the formula of the day and today's."""
    weights, kills = walk(read_blocks(root)), v31.walk(special, TIE, MIX, True)
    saving, last, rows = goalie_walk(e["goalies"], e["when"], float(HALF), len(e["ids"])), max(weights), []
    for y in range(2019, NOW):
        m = int(e["when"].index[e["when"].year == y+1][0])
        for formula, k in (("then", m), ("today", last)):
            t = rating(e, m, weights[k], kills[k], saving[m])
            hours, regulars = v31.regular(e, y, t.pos.to_numpy())
            worth = value(t, e["minutes"][m], SCALE["balance"], SCALE["fringe"])
            spread = (t.attack+t.defense)[regulars].groupby(t.pos[regulars]).std()
            best = t.pos[worth[hours > 0].nlargest(50).index].value_counts()
            rows.append(dict(season=y, formula=formula, **{f"top50_{p}": int(best.get(p, 0)) for p in "FDG"},
                             spread_F=spread["F"], spread_D=spread["D"]))
    return pd.DataFrame(rows)


def today(root, out):
    """Every player's rating after the last game, next to opening day, version 3.1 and the role baseline."""
    e, special = prepare(root), v31.read_blocks(root)
    tables, *fits = version(e, read_blocks(root), special)
    m, start = len(e["when"]), int(e["when"].index[e["when"].year == NOW][0])
    now = {k: value(tables[k], e["minutes"][k], SCALE["balance"], SCALE["fringe"]) for k in (m, start)}
    f = tables[m].assign(name=[e["names"][i] for i in e["ids"]], minutes=e["minutes"][m], value=now[m],
                         rating=score(now[m], SCALE), opening_rating=score(now[start], SCALE))
    old = value(v31.version(e, special)[0][m], e["minutes"][m], v31.SCALE["balance"], v31.SCALE["fringe"])
    f["version31_rating"] = score(old, v31.SCALE)
    # The same value split into its parts, in goals over 82 games.
    each = SCALE["balance"]
    parts = dict(attack_goals=f.ev_share*f.attack*each["five"], defense_goals=f.ev_share*f.defense*each["five"],
                 special_goals=(f.power+f.kill+f.discipline)*each["special"], saving_goals=f.saving*each["goalie"],
                 above_fringe_goals=-f.pos.map(SCALE["fringe"]))
    f = f.assign(**{k: x*f.minutes/60*82 for k, x in parts.items()})
    active = f.last_day >= e["when"]["first"][start]
    f["overall_rank"] = f.rating[active].rank(ascending=False, method="min")
    others = {"rank": f.rating, "opening_rank": f.opening_rating, "version31_rank": old,
              "role_rank": v3.version(e, v3.ROLE)[0][m].rate}
    for k, x in others.items():
        f[k] = x[active].groupby(f.pos).rank(ascending=False, method="min")
    f = f[f.hours > 0]
    f["last_day"] = [pd.Timestamp.fromordinal(int(d)).date().isoformat() for d in f.last_day]
    front = ["name", "pos", "rating", "overall_rank", "rank", "value", "minutes", *parts, "version31_rating",
             "version31_rank", "role_rank", "opening_rating", "opening_rank", "last_day"]
    f = f[front+[c for c in f if c not in front]].rename_axis("id").sort_values("rating", ascending=False)
    f.to_csv(out/"talent-today.csv")
    weights = {k: {" ".join(filter(None, c)): float(x) for c, x in w[m].items()} for k, w in zip(["five", "special"], fits)}
    (out/"weights.json").write_text(json.dumps(weights, indent=1))
    print("ratings through", f.last_day.max(), int(active.sum()), "active players")


def publish_scale(root, out):
    e = prepare(root)
    tables = version(e, read_blocks(root), v31.read_blocks(root))[0]
    weight = balance(v31.group_margins(e, tables, load_evidence(root, range(2019, NOW)), LEARN))
    found = v31.fixed_scale(e, tables, weight)
    (out/"scale.json").write_text(json.dumps(found, indent=1))
    print(json.dumps(found, indent=1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["blocks", "scale", "backtest", "check", "positions", "current"])
    parser.add_argument("--start", type=date.fromisoformat, help="First game day to test, for check")
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v32"
    folder.mkdir(exist_ok=True)
    if args.step == "blocks":
        save_blocks(args.root)
    elif args.step == "backtest":
        test(args.root, TESTS, folder, "backtest")
    elif args.step == "check":
        first = args.start.toordinal() if args.start else 0
        test(args.root, range(NOW, NOW+1), folder, f"check-{args.start}" if first else "check", first)
    else:
        dict(scale=publish_scale, positions=position_check, current=today)[args.step](args.root, folder)

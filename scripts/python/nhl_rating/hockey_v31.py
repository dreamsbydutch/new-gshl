"""Hockey talent, version 3.1. One value per player on an uncapped 0-100 scale.

It keeps version 3's evidence and its daily fade, and changes four things:
  formula   forwards and defensemen share one formula but may differ a little
  lesson    learned three parts from later goals and one part from later scoring chances, not goals alone
  balance   whole games decide how much five-on-five play, special play and goaltending count
  ice time  each player's own expected minutes, not one flat workload per position
Value is measured against a fringe player at the same position. 50 is an average regular and 100
is the usual best player in the league. Nothing is capped.

blocks    reduce every month's shifts to the totals needed to fit any formula
scale     work out the fixed numbers below. Rerun only to publish a new scale
backtest  forecast every month of the seasons ending 2022-26
check     forecast every month of 2026-27 so far, or only games from --start onward
current   write ratings as of the day after the last game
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
from hockey_attribution import comparisons
from hockey_candidate import DEFEND, evidence as load_evidence, load_season, margin_scores
from hockey_candidate_votes import overlap
from hockey_defense import group_ids
from hockey_games import FIRST, NOW
from hockey_offense import planned_ice
from hockey_state import SKATER, fade, load, positions
from hockey_talent import ATTACK, lineup_matrix
from hockey_v2 import TESTS
from hockey_v3 import (ALL_ATTACK, ALL_DEFENSE, ALL_POWER as POWER, BEGIN, BLOCK, HALF, HOLD, HOLD_KILL, KILL, NEW,
                       SHIFT, goalie_walk, inputs, last_played, read_states)

TIE = 8.                                        # how strongly the two positions share one formula. 1: not at all
MIX = .25                                       # share of the lesson taken from scoring chances
ICE = 90.                                       # days until a game counts half toward expected ice time
REGULARS = dict(F=12, D=6, G=2)                 # per club. Everyone after them is fringe
LEARN = range(2020, NOW)                        # seasons that set the balance
# Set once from the seasons ending 2019-26, so a rating never changes because the pool of players did.
SCALE = dict(balance=dict(five=1.530, special=1.008, goalie=.965), fringe=dict(F=-.1806, D=-.1156, G=-.0619),
             average=6.120, best=36.449)


def by_position(x, pos):
    # The same inputs twice: forwards only, then defensemen only.
    return np.hstack([x*(pos == p)[:, None] for p in "FD"])


COLUMNS = [("attack", f, p) for p in "FD" for f in ALL_ATTACK]+[
    ("defense", f, p) for p in "FD" for f in ALL_DEFENSE]+SHIFT
KILL_COLUMNS = [("power", f, p) for p in "FD" for f in POWER]+[
    ("kill", f, p) for p in "FD" for f in ALL_DEFENSE]+KILL


def project(args):
    """One season's shifts reduced to the totals needed to fit any set of inputs, by position."""
    root, year = args
    with threadpool_limits(limits=3):
        seasons, ids = load(root, range(FIRST, NOW+1))
        pos = positions(seasons, ids)[year].to_numpy()
        when = pd.concat([s["games"].groupby("month").day.agg(["min", "size"]) for s in seasons.values()])
        last, s, table, n, out = last_played(seasons, ids, when), seasons[year], read_states(root, HALF)[0], len(ids), {}
        blue = (pos == "D").astype(float)
        for m in np.unique(s["games"].month):
            if m < BEGIN:
                continue
            active = last[m] >= when["min"][m]-365
            a, d, w = (by_position(inputs(table[m], pos, active, k), pos) for k in (ALL_ATTACK, ALL_DEFENSE, POWER))
            new = np.column_stack([(last[m] == 0) & (pos == p) for p in "FD"]).astype(float)
            games = s["games"].index[s["games"].month == m]
            c = s["shifts"][np.isin(s["context"][:, 0], games)]
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            z = np.hstack([x[:, :n] @ a, -(x[:, n:2*n] @ d), x[:, :n] @ new, -(x[:, n:2*n] @ new), x[:, 2*n:].toarray()])
            y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
            y = y-hours[:, None]*(y.sum(axis=0)/hours.sum())
            pk = s["kills"][np.isin(s["kills"][:, 0], games)]
            shooters, killers, t = group_ids(pk[:, 7:12], ids), group_ids(pk[:, 3:7], ids), pk[:, 13]/3600
            v = np.hstack([shooters @ w, -(killers @ d), (shooters @ blue)[:, None], (killers @ blue)[:, None],
                           pk[:, 16:17], np.ones((len(pk), 1))])
            out[int(m)] = dict(hours=hours.sum(), gram=z.T @ (z*hours[:, None]), rhs=z.T @ y,
                               kill_hours=t.sum(), kill_gram=v.T @ (v*t[:, None]), kill_rhs=v.T @ pk[:, 14:16])
    return out


def save_blocks(root):
    out = {}
    with ProcessPoolExecutor(3) as pool:
        for blocks in pool.map(project, [(root, y) for y in range(FIRST+1, NOW+1)]):
            out.update({f"{k}-{m}": b[k] for m, b in blocks.items() for k in BLOCK})
    np.savez_compressed(root/"hockey-evidence/games/blocks31.npz", months=sorted({int(k.rsplit("-", 1)[1]) for k in out}),
                        **out)


def walk(blocks, tie, mix, kill=False, attack=None, defense=None):
    """Credit for each input at the start of every month, learned from earlier months only.

    `mix` is the share of the lesson taken from scoring chances, the rest from goals. `tie` says how
    strongly forwards and defensemen share one formula: 1 is two separate formulas.
    """
    columns, tail = (KILL_COLUMNS, KILL) if kill else (COLUMNS, SHIFT)
    first, second = ("power", "kill") if kill else ("attack", "defense")
    fields = [(first, f) for f in attack or (POWER if kill else ATTACK)]+[(second, f) for f in defense or DEFEND]
    want = [(*f, p) for f in fields for p in "FD"]+list(tail)
    ix, hold = [columns.index(c) for c in want], HOLD_KILL if kill else HOLD
    prior = np.diag([hold/10 if c[1] in NEW else hold/1000 for c in want])
    for i in range(0, 2*len(fields), 2):
        prior[i:i+2, i:i+2] = hold/2*np.array([[1+tie, 1-tie], [1-tie, 1+tie]])
    gram, rhs, hours = (("kill_" if kill else "")+k for k in ("gram", "rhs", "hours"))
    left, right, seen, out = 0, 0, 0, {}
    for m in [*sorted(blocks), None]:
        if seen:
            out[max(blocks)+1 if m is None else m] = pd.Series(np.linalg.solve(left+prior*seen, right),
                                                               index=pd.MultiIndex.from_tuples(want))
        if m is not None:
            b = blocks[m]
            left, seen = left+b[gram][np.ix_(ix, ix)], seen+b[hours]
            right = right+b[rhs][ix] @ [mix, 1-mix]
    return out


def rating(e, m, weights, kill_weights, saving):
    """Per-hour ratings of every player on one day, from games before that day."""
    when, ids, table = e["when"], e["ids"], e["states"][HALF][m]
    pos, active = e["pos"][season(e, m)].to_numpy(), e["last"][m] >= opening(e, m)-365

    def total(part, w):
        used = [f for f in w[part].index.get_level_values(0).unique() if f not in NEW]
        x, out = inputs(table, pos, active, used), np.zeros(len(ids))
        for p in "FD":
            out += (pos == p)*(x @ w[part].xs(p, level=1)[used].to_numpy())
            if ("new_"+p, "") in w[part].index:
                out += ((e["last"][m] == 0) & (pos == p))*w[part]["new_"+p, ""]
        return out

    raw = pd.DataFrame(table.astype(float), index=ids, columns=SKATER)
    f = pd.DataFrame(dict(pos=pos, attack=total("attack", weights), defense=total("defense", weights)), index=ids)
    f["hours"], f["last_day"] = raw.hours, e["last"][m]
    f["ev_share"] = raw.ev_share.fillna(raw.ev_share.groupby(pos).transform("mean")).fillna(0)
    f["power"] = raw.pp_share.fillna(0)*total("power", kill_weights)
    f["kill"] = raw.pk_role.fillna(0)*total("kill", kill_weights)
    f["discipline"], f["saving"] = raw.discipline.fillna(0), np.where(pos == "G", saving, 0)
    f.loc[pos == "G", ["attack", "defense", "power", "kill", "discipline"]] = 0
    return f


def season(e, m):
    return int(e["when"].year.iloc[min(m, len(e["when"])-1)])


def opening(e, m):
    # The day a month's ratings are made. One past the last month is the day after the last game.
    return e["when"]["first"][m] if m < len(e["when"]) else e["last"].max()+1


def read_blocks(root):
    with np.load(root/"hockey-evidence/games/blocks31.npz") as z:
        return {int(m): {k: z[f"{k}-{m}"] for k in BLOCK} for m in z["months"]}


def version(e, blocks, tie=TIE, mix=MIX, **fields):
    weights, kills = walk(blocks, tie, mix, **fields), walk(blocks, tie, mix, True)
    saving = goalie_walk(e["goalies"], e["when"], float(HALF), len(e["ids"]))
    return {m: rating(e, m, weights[m], kills[m], saving[m]) for m in weights if m > BEGIN}, weights, kills


def ice_time(seasons, ids, pos):
    """Minutes for every skater game, and each goalie's share of the club net by month."""
    skaters, nets = [], []
    for y, s in seasons.items():
        r, g = s["rows"][s["rows"].time > 0], s["games"].reindex(s["rows"].game[s["rows"].time > 0])
        t = pd.DataFrame(dict(who=ids.get_indexer(r.id), year=y, month=g.month.to_numpy(), day=g.day.to_numpy(),
                              club=np.where(r.side == 1, g.home, g.away), minutes=r.time.to_numpy()/60))
        t["club"] = t.club.replace({53: 59, 68: 59})        # Arizona's players moved to Utah together
        goalie = pos[y].to_numpy()[t.who] == "G"
        skaters.append(t[~goalie])
        q = t[goalie].groupby(["who", "year", "month", "club"]).agg(day=("day", "mean"), minutes=("minutes", "sum"))
        nets.append(q.assign(net=q.minutes.groupby(["month", "club"]).transform("sum")).reset_index())
    return pd.concat(skaters, ignore_index=True), pd.concat(nets, ignore_index=True)


def workload(skaters, nets, m, today, pos):
    """Expected minutes a game when healthy. Recent games count most and missed games count for nothing.

    A goalie's is the share of the net taken in months played. Few games pull skaters toward the
    lower quarter of their position and goalies toward a backup's share.
    """
    p, n = skaters[skaters.month < m], len(pos)
    w = fade(p.day, today, ICE)
    minutes, games = np.bincount(p.who, w*p.minutes, n), np.bincount(p.who, w, n)
    usual = pd.Series(np.divide(minutes, games, out=np.full(n, np.nan), where=games > 0))
    low = usual.groupby(pos).transform(lambda x: x.quantile(.25)).fillna(0).to_numpy()
    g = nets[nets.month < m]
    w = fade(g.day, today, ICE)/60
    mine, net = np.bincount(g.who, w*g.minutes, n), np.bincount(g.who, w*g.net, n)
    return np.where(pos == "G", 60*(mine+.35*3)/(net+3), (minutes+low)/(games+1))


def groups(t):
    # The three things a whole game can weigh against each other.
    return pd.DataFrame(dict(five=t.ev_share*(t.attack+t.defense), special=t.power+t.kill+t.discipline, goalie=t.saving))


def balance(games):
    """How much each group counts in whole games. Starts at one each and moves with the evidence."""
    x = games[["five", "special", "goalie"]].to_numpy(float)
    x, y = x-x.mean(axis=0), (games.actual-games.actual.mean()).to_numpy(float)
    left = x.T @ x/y.var()+np.eye(3)/.75**2
    return dict(zip(["five", "special", "goalie"], 1+np.linalg.solve(left, x.T @ (y-x.sum(axis=1))/y.var())))


def group_margins(e, tables, evidence, years):
    # What each group was worth to the home club, from minutes expected before each game.
    out, split = [], {k: {m: t.assign(rate=groups(t)[k]) for m, t in tables.items()} for k in ("five", "special", "goalie")}
    for y in years:
        ice, margin = v3.ledger(e, y)
        ice = planned_ice(ice, margin, evidence[y-1]["frame"])
        out.append(v3.monthly_margins(ice, margin, split, e["month"]).assign(year=y))
    return pd.concat(out, ignore_index=True)


def rate(t, weight):
    return (groups(t)*pd.Series(weight)).sum(axis=1)


def regular(e, year, pos):
    """Hours in a season, and who was a regular: each position's most used players, enough for every club."""
    p = pd.concat([e[k][e[k].year == year] for k in ("skaters", "nets")])
    hours = pd.Series(np.bincount(p.who, p.minutes, len(pos))/60, index=e["ids"])
    jobs = pd.Series(pos, hours.index).map(REGULARS).fillna(0)*p.club.nunique()
    return hours, hours.groupby(pos).rank(ascending=False, method="first") <= jobs


def value(t, minutes, weight, fringe):
    """Goals better than a fringe player at the same position, over 82 games at this player's ice time."""
    return (rate(t, weight)-t.pos.map(fringe))*minutes/60*82


def score(worth, anchors):
    return 50+50*(worth-anchors["average"])/(anchors["best"]-anchors["average"])


def fixed_scale(e, tables, weight):
    """The fringe level at each position, the average regular and the usual best player, 2018-19 to 2025-26."""
    ends = {y: int(e["when"].index[e["when"].year == y+1][0]) for y in range(2019, NOW)}
    seen, level = {}, []
    for y, m in ends.items():
        t = tables[m]
        seen[y] = hours, regulars = regular(e, y, t.pos.to_numpy())
        q = (hours > 0) & ~regulars & (t.pos != "")
        level.append((rate(t, weight)*hours)[q].groupby(t.pos).sum()/hours[q].groupby(t.pos).sum())
    fringe = pd.concat(level, axis=1).mean(axis=1).to_dict()
    worth = {y: value(tables[m], e["minutes"][m], weight, fringe) for y, m in ends.items()}
    return dict(balance=weight, fringe=fringe, average=float(np.mean([worth[y][seen[y][1]].mean() for y in ends])),
                best=float(np.mean([worth[y][seen[y][1]].max() for y in ends])))


def full_names(seasons):
    # Recent reports shorten first names, and "B. Horvat" is as long as "Bo Horvat".
    forms = {}
    for s in seasons.values():
        for i, name in zip(s["ids"].tolist(), s["names"].tolist()):
            forms.setdefault(i, []).append(name)
    return {i: max(names, key=lambda k: (k[1:3] != ". ", len(k))) for i, names in forms.items()}


def prepare(root):
    e = v3.gather(root, [HALF])
    seasons, ids = load(root, range(FIRST, NOW+1))
    e["names"] = full_names(seasons)
    e["skaters"], e["nets"] = ice_time(seasons, ids, e["pos"])
    e["minutes"] = {m: workload(e["skaters"], e["nets"], m, opening(e, m), e["pos"][season(e, m)].to_numpy())
                    for m in range(BEGIN+1, len(e["when"])+1)}
    return e


def movers(e, tables):
    """Do ratings hold up after a change of club?

    Each value is how much later five-on-five results moved per unit of rating. Similar values for
    players who moved and players who stayed mean the credit belongs to the player, not the club.
    """
    ice, n, rows = e["skaters"], len(e["ids"]), []
    club = ice.groupby(["year", "who", "club"]).minutes.sum().reset_index().sort_values("minutes")
    club = club.drop_duplicates(["year", "who"], keep="last").set_index(["year", "who"]).club
    seasons, ids = load(e["root"], range(FIRST, NOW+1))
    fits = {k: [0, 0] for k in tables}
    for y in TESTS:
        now, before = (club[k].reindex(range(n)).to_numpy() for k in (y, y-1))
        moved, stayed = (now != before) & np.isfinite(now+before), now == before
        month = e["month"].reindex(seasons[y]["context"][:, 0]).to_numpy()
        for m in np.unique(month):
            c = seasons[y]["shifts"][month == m]
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            target = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
            target = target-hours[:, None]*(target.sum(axis=0)/hours.sum())
            for k, t in tables.items():
                a, d = t[m].attack.to_numpy(), t[m].defense.to_numpy()
                z = np.column_stack([*(x[:, :n] @ (a*q)-x[:, n:2*n] @ (d*q) for q in (moved, stayed, ~moved & ~stayed)),
                                     x[:, 2*n:].toarray()])
                fits[k] = [fits[k][0]+z.T @ (z*hours[:, None]), fits[k][1]+z.T @ target]
    for k, (left, right) in fits.items():
        c = np.linalg.solve(left, right)
        rows += [dict(model=k, players=p, xg=c[i, 0], goals=c[i, 1]) for i, p in enumerate(("moved", "stayed"))]
    return pd.DataFrame(rows)


def ballots(e, past, tables, weights, out):
    # Outside check only. "After" also knows the season being voted on.
    votes, when, rows = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/war31-votes.csv"), e["when"], []
    for y in TESTS:
        first, after = (int(when.index[when.year == k][0]) for k in (y, y+1))
        flat = past[y-1]["frame"].groupby("pos").hours.quantile(.75)
        for m, tag, since in ((first, "", when["first"][first]-365), (after, " after", when["first"][first])):
            for k, t in tables.items():
                f = t[m]
                worth = value(f, e["minutes"][m], weights[season(e, m)], SCALE["fringe"]) if k == "version31" else (
                    f.rate*f.pos.map(flat))
                f = f.assign(value=worth, defense=f.ev_share*f.defense+f.kill)[e["last"][m] >= since]
                rows += overlap(f, votes, y, k+tag)
    t = pd.DataFrame(rows)
    t.to_csv(out/"votes.csv", index=False)
    print(t.groupby(["award", "measure", "model"]).hits.sum().unstack().join(
        t[t.model == "version31"].groupby(["award", "measure"]).entries.sum()).to_string(), flush=True)


CHECKS = [("no_players", "role"), ("no_players", "version3"), ("no_players", "version31"), ("role", "version31"),
          ("version3", "version31")]


def test(root, tests, out, name, start=0):
    """Same games, same expected minutes and same scoring as version 3's own test."""
    e = prepare(root)
    past = load_evidence(root, range(2019, NOW))
    if NOW in tests:
        past = {**past, NOW: load_season((root/"hockey-evidence/games", NOW))}
    if start and (e["day"] >= start).sum() < v3.ENOUGH:
        raise ValueError(f"Only {(e['day'] >= start).sum()} of {v3.ENOUGH} games are ready")
    rated = version(e, read_blocks(root))[0]
    if NOW in tests:
        weights = {y: SCALE["balance"] for y in range(NOW+1)}
    else:                                       # each season's balance comes from earlier seasons
        games = group_margins(e, rated, past, LEARN)
        weights = {y: balance(games[games.year < y]) if y > LEARN[0] else dict(five=1., special=1., goalie=1.)
                   for y in range(NOW+1)}
    tables = dict(version31={m: t.assign(rate=rate(t, weights[season(e, m)])) for m, t in rated.items()},
                  version3=v3.version(e, v3.make_plan())[0], role=v3.version(e, v3.ROLE)[0])
    scores, games = v3.compare_versions(e, tables, past, tests, start)
    overall = margin_scores(games, list(tables))
    by = games.groupby("year")[[*tables, "actual"]].corr()["actual"].unstack()[list(tables)].T
    results = dict(goals=comparisons(scores, CHECKS), margins=overall.merge(by, left_on="model", right_index=True))
    if NOW not in tests:
        results["movers"] = movers(e, tables)
    for k, t in results.items():
        t.to_csv(out/f"{name}-{k}.csv", index=False)
        print(t.round(3).to_string(), flush=True)
    if NOW not in tests:
        ballots(e, past, tables, weights, out)


def today(root, out):
    """Every player's rating after the last game, next to opening day, version 3 and the role baseline."""
    e = prepare(root)
    tables, *fits = version(e, read_blocks(root))
    m, start = len(e["when"]), int(e["when"].index[e["when"].year == NOW][0])
    now = {k: value(tables[k], e["minutes"][k], SCALE["balance"], SCALE["fringe"]) for k in (m, start)}
    f = tables[m].assign(name=[e["names"][i] for i in e["ids"]], minutes=e["minutes"][m], value=now[m],
                         rating=score(now[m], SCALE), opening_rating=score(now[start], SCALE))
    # The same value split into its parts, in goals over 82 games.
    each = SCALE["balance"]
    parts = dict(attack_goals=f.ev_share*f.attack*each["five"], defense_goals=f.ev_share*f.defense*each["five"],
                 special_goals=(f.power+f.kill+f.discipline)*each["special"], saving_goals=f.saving*each["goalie"],
                 above_fringe_goals=-f.pos.map(SCALE["fringe"]))
    f = f.assign(**{k: x*f.minutes/60*82 for k, x in parts.items()})
    active = f.last_day >= e["when"]["first"][start]
    others = {"rank": f.rating, "opening_rank": f.opening_rating}
    for k, plan in (("version3_rank", v3.make_plan()), ("role_rank", v3.ROLE)):
        others[k] = v3.version(e, plan)[0][m].rate
    for k, x in others.items():
        f[k] = x[active].groupby(f.pos).rank(ascending=False, method="min")
    f = f[f.hours > 0]
    f["last_day"] = [pd.Timestamp.fromordinal(int(d)).date().isoformat() for d in f.last_day]
    front = ["name", "pos", "rating", "rank", "value", "minutes", *parts, *(k for k in others if k != "rank"),
             "opening_rating", "last_day"]
    f = f[front+[c for c in f if c not in front]].rename_axis("id").sort_values("rating", ascending=False)
    f.to_csv(out/"talent-today.csv")
    weights = {k: {" ".join(filter(None, c)): float(x) for c, x in w[m].items()} for k, w in zip(["five", "special"], fits)}
    (out/"weights.json").write_text(json.dumps(weights, indent=1))
    print("ratings through", f.last_day.max(), int(active.sum()), "active players")


def publish_scale(root, out):
    e = prepare(root)
    tables = version(e, read_blocks(root))[0]
    weight = balance(group_margins(e, tables, load_evidence(root, range(2019, NOW)), LEARN))
    found = fixed_scale(e, tables, weight)
    (out/"scale.json").write_text(json.dumps(found, indent=1))
    print(json.dumps(found, indent=1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["blocks", "scale", "backtest", "check", "current"])
    parser.add_argument("--start", type=date.fromisoformat, help="First game day to test, for check")
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v31"
    folder.mkdir(exist_ok=True)
    if args.step == "blocks":
        save_blocks(args.root)
    elif args.step == "scale":
        publish_scale(args.root, folder)
    elif args.step == "current":
        today(args.root, folder)
    elif args.step == "backtest":
        test(args.root, TESTS, folder, "backtest")
    else:
        first = args.start.toordinal() if args.start else 0
        test(args.root, range(NOW, NOW+1), folder, f"check-{args.start}" if first else "check", first)

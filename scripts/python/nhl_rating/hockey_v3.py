"""Hockey talent, version 3. Every game counts, and each one counts a little less every day.

A rating for any date uses all earlier games, from past seasons and the current one. A game
keeps half its weight after two years. That speed and the credit for each part of the rating are
learned from later games only, never from an earlier rating, votes or salaries. Tests rebuild the
ratings at the start of each month and forecast that month.

states    build player features for each forgetting speed (about ten minutes)
blocks    reduce every month's shifts to the totals needed to fit any plan
speeds    compare forgetting speeds on later shifts
backtest  forecast every month of the seasons ending 2022-26
check     forecast every month of 2026-27 so far, or only games from --start onward
current   write ratings as of the day after the last game
"""
import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from hockey_attribution import comparisons
from hockey_candidate import DEFEND, evidence as load_evidence, load_season, margin_scores, margins
from hockey_candidate_votes import overlap
from hockey_defense import group_ids
from hockey_games import FIRST, NOW
from hockey_offense import planned_ice
from hockey_role import club_strength, clubs
from hockey_state import SKATER, fade, load, player_days, positions, states
from hockey_talent import ATTACK, lineup_matrix
from hockey_v2 import (NOISE, PARTS, WARMUP, TESTS, club_record, collect, compare, forecast,
                       plan as plan_minutes, settings, sides)

HALVES = [180., 365., 730., 1460., np.inf]     # days until a game counts half. inf: all games equal
NAMES = ["180", "365", "730", "1460", "inf"]
BLOCK = ["hours", "gram", "rhs", "kill_hours", "kill_gram", "kill_rhs"]
HALF = "730"                                    # best of the five for skaters and for goalies
HOLD, HOLD_KILL = .55, .58                     # prior strength per hour of evidence, as in version 2
ENOUGH = 600                                    # games needed before a --start test may be scored
BEGIN = 7                                       # first forecast month, once a full season is known


def save_states(args):
    root, half = args
    with threadpool_limits(limits=4):
        seasons, ids = load(root, range(FIRST, NOW+1))
        pos = positions(seasons, ids)
        out = states(seasons, ids, pos, *player_days(seasons, ids, pos), half, BEGIN)
    np.savez_compressed(root/f"hockey-evidence/games/state-{half:g}.npz", ids=ids, months=list(out),
                        values=np.stack([out[m].to_numpy(np.float32) for m in out]))
    return half


def read_states(root, name):
    with np.load(root/f"hockey-evidence/games/state-{name}.npz") as z:
        return dict(zip(z["months"].tolist(), z["values"])), pd.Index(z["ids"])


def last_played(seasons, ids, when):
    """Last game day for each player before the start of each month."""
    last = np.zeros((len(when)+1, len(ids)))
    for s in seasons.values():
        r = s["rows"][s["rows"].time > 0]
        t = pd.DataFrame(dict(month=s["games"].month.reindex(r.game).to_numpy(), id=ids.get_indexer(r.id),
                              day=s["games"].day.reindex(r.game).to_numpy()))
        t = t.groupby(["month", "id"]).day.max()
        last[t.index.get_level_values(0)+1, t.index.get_level_values(1)] = t.to_numpy()
    return np.maximum.accumulate(last, axis=0)


def standard(f, pos, active):
    """Center within position on players active in the past year. Unknown players are neutral."""
    out = np.zeros_like(f, dtype=float)
    gap = np.full(f.shape, np.nan)
    for p in "FD":
        q = (pos == p) & np.isfinite(f[:, 0])
        if (q & active).any():
            gap[q] = f[q]-f[q & active].mean(axis=0)
    ok = np.isfinite(gap[:, 0])
    out[ok] = np.clip(gap[ok]/np.maximum(gap[ok & active].std(axis=0, ddof=1), 1e-6), -4, 4)
    return out


ALL_ATTACK = [*ATTACK, "line", "club_scoring"]
ALL_DEFENSE = ["chances", "usage", "pk_role", "line", "club_prevention"]
ALL_POWER = [*ATTACK, "pp_share"]
NEW = ["new_F", "new_D"]
SHIFT = [("attack", k, "") for k in NEW]+[("defense", k, "") for k in NEW]+[
    ("game", k, "") for k in ("level", "zone", "score")]
KILL = [("other", k, "") for k in ("shooters_D", "killers_D", "zone", "level")]


def inputs(table, pos, active, fields):
    f = table[:, [SKATER.index(k) for k in ["hours", *fields]]].astype(float)
    f[~(f[:, 0] > 0)] = np.nan
    f = np.where(np.isnan(f) & (f[:, :1] > 0), 0, f)
    return standard(f, pos, active)[:, 1:]


def project(args):
    """Reduce one season's shifts to the totals needed to fit or test any set of inputs."""
    root, year, names = args
    with threadpool_limits(limits=3):
        seasons, ids = load(root, range(FIRST, NOW+1))
        pos = positions(seasons, ids)[year].to_numpy()
        when = pd.concat([s["games"].groupby("month").day.agg(["min", "size"]) for s in seasons.values()])
        last, s = last_played(seasons, ids, when), seasons[year]
        tables = {k: read_states(root, k)[0] for k in names}
        out = {}
        opening = s["games"].month.min()
        for m in np.unique(s["games"].month):
            if m < BEGIN:
                continue
            active = last[m] >= when["min"][m]-365
            attack, defense, power, columns, kill_columns = [], [], [], [], []
            for k in names:
                for start in (False, True):
                    # The second copy stops at the season's first game, to show what new games add.
                    t, tag = tables[k][opening if start else m], k+(" preseason" if start else "")
                    attack.append(inputs(t, pos, active, ALL_ATTACK))
                    defense.append(inputs(t, pos, active, ALL_DEFENSE))
                    power.append(inputs(t, pos, active, ALL_POWER))
            tags = [k+q for k in names for q in ("", " preseason")]
            a, d, w = np.hstack(attack), np.hstack(defense), np.hstack(power)
            new = np.column_stack([(last[m] == 0) & (pos == p) for p in "FD"]).astype(float)
            columns = [("attack", f, k) for k in tags for f in ALL_ATTACK]+[
                ("defense", f, k) for k in tags for f in ALL_DEFENSE]+SHIFT
            q = np.isin(s["context"][:, 0], s["games"].index[s["games"].month == m])
            c = s["shifts"][q]
            x = lineup_matrix(c, ids)
            n, hours = len(ids), np.tile(c[:, 10]/3600, 2)
            z = np.hstack([x[:, :n] @ a, -(x[:, n:2*n] @ d), x[:, :n] @ new, -(x[:, n:2*n] @ new),
                           x[:, 2*n:].toarray()])
            y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
            y = y-hours[:, None]*(y.sum(axis=0)/hours.sum())
            pk = s["kills"][np.isin(s["kills"][:, 0], s["games"].index[s["games"].month == m])]
            shooters, killers = group_ids(pk[:, 7:12], ids), group_ids(pk[:, 3:7], ids)
            blue = (pos == "D").astype(float)
            kill_columns = [("power", f, k) for k in tags for f in ALL_POWER]+[
                ("kill", f, k) for k in tags for f in ALL_DEFENSE]+KILL
            v = np.hstack([shooters @ w, -(killers @ d), (shooters @ blue)[:, None], (killers @ blue)[:, None],
                           pk[:, 16:17], np.ones((len(pk), 1))])
            t = pk[:, 13]/3600
            out[int(m)] = dict(year=year, hours=hours.sum(), gram=z.T @ (z*hours[:, None]), rhs=z.T @ y,
                               kill_hours=t.sum(), kill_gram=v.T @ (v*t[:, None]), kill_rhs=v.T @ pk[:, 14:16])
    return out, columns, kill_columns


def penalties(columns, hours):
    """Prior strength grows with the evidence, as in version 2. Newcomer ratings are held loosely."""
    each = {"attack": HOLD, "defense": HOLD, "power": HOLD_KILL, "kill": HOLD_KILL}
    return hours*np.array([HOLD/10 if c[1] in NEW else each.get(c[0], HOLD/1000) for c in columns])


def walk(blocks, columns, speed, kill=False):
    """Weights for the chosen inputs at the start of every month, from earlier months only."""
    gram, rhs, hours = (("kill_" if kill else "")+k for k in ("gram", "rhs", "hours"))
    columns = [tuple(c) for c in columns]
    first, second = ("power", "kill") if kill else ("attack", "defense")
    want = [(first, f, h) for f, h in speed[0].items()]+[(second, f, h) for f, h in speed[1].items()]
    want += KILL if kill else SHIFT
    ix = [columns.index(c) for c in want]
    left, right, seen, out = np.zeros((len(ix),)*2), np.zeros(len(ix)), 0., {}
    for m in sorted(blocks):
        b = blocks[m]
        if seen:
            out[m] = pd.Series(np.linalg.solve(left+np.diag(penalties(want, seen)), right), index=pd.MultiIndex.from_tuples(want))
        left, right, seen = left+b[gram][np.ix_(ix, ix)], right+b[rhs][ix, 1], seen+b[hours]
    out[m+1] = pd.Series(np.linalg.solve(left+np.diag(penalties(want, seen)), right), index=pd.MultiIndex.from_tuples(want))
    return out


def goalie_games(seasons, ids):
    parts = []
    for y, s in seasons.items():
        r = s["rows"][(s["rows"].pos == 2) & (s["rows"].time > 0)]
        parts.append(pd.DataFrame(dict(who=ids.get_indexer(r.id), year=y, month=s["games"].month.reindex(r.game).to_numpy(),
                                       day=s["games"].day.reindex(r.game).to_numpy(), xga=r.xga, allowed=r.allowed,
                                       hours=r.time/3600)))
    return pd.concat(parts, ignore_index=True)


def goalie_table(games, today, half, count):
    """Luck-adjusted goals saved per hour, recent workload and a flag for goalies never seen."""
    g = games[games.day < today]
    # Each season's xG is matched to its goals so far.
    ratio = g.groupby("year").allowed.sum()/g.groupby("year").xga.sum()
    xga, w = g.xga*g.year.map(ratio), fade(g.day, today, half)
    season = pd.DataFrame(dict(x=xga, a=g.allowed)).groupby([g.who, g.year]).sum()
    # Spread between goalies beyond shot luck.
    v = max(0., ((season.x-season.a)**2-season.a).sum()/(season.x**2).sum())
    def total(k):
        return np.bincount(g.who, k, count)
    expected, hours, recent = total(w*xga), total(w*g.hours), total(g.hours*(g.day >= today-365))
    rate = np.divide(expected-total(w*g.allowed), hours, out=np.zeros(count), where=hours > 0)
    return np.column_stack([rate*v*expected/(1+v*expected), recent/max(recent.sum(), 1e-9)*32, total(g.hours) == 0,
                            np.ones(count)])


def saved_rate(games, m, count, start=0):
    # What each goalie did in one month against that month's league average.
    g = games[(games.month == m) & (games.day >= start)]
    xga, allowed, hours = (np.bincount(g.who, g[k], count) for k in ("xga", "allowed", "hours"))
    return np.divide(xga*allowed.sum()/xga.sum()-allowed, hours, out=np.zeros(count), where=hours > 0), hours


def goalie_walk(games, when, half, count, preseason=False):
    """Goalie forecasts for every month and one after the last game, each from earlier games only."""
    left, right, out = np.diag(NOISE/np.array([.5, .1, .1, .1])**2), np.zeros(4), {}
    for m in range(BEGIN, len(when)+1):
        opening = when["first"][when.year == when.year.iloc[min(m, len(when)-1)]].min()
        today = opening if preseason else when["first"][m] if m < len(when) else games.day.max()+1
        x = goalie_table(games, today, half, count)
        out[m] = x @ (np.linalg.solve(left, right)+[1, 0, 0, 0])
        if m < len(when):
            y, hours = saved_rate(games, m, count)
            left, right = left+x.T @ (x*hours[:, None]), right+x.T @ (hours*(y-x[:, 0]))
    return out


def rating(e, m, plan, weights, kill_weights, saving, preseason=False):
    """One month's ratings for every player ever seen, from games before that month."""
    when, ids = e["when"], e["ids"]
    year = when.year.iloc[min(m, len(when)-1)]
    first = when["first"][m] if m < len(when) else e["last"].max()+1
    pos, active = e["pos"][year].to_numpy(), e["last"][m] >= first-365
    source = int(np.flatnonzero(when.year == year)[0]) if preseason else m
    new = {"new_"+p: ((e["last"][m] == 0) & (pos == p)).astype(float) for p in "FD"}
    def total(part, w):
        out = np.zeros(len(ids))
        for (kind, field, name), c in w.items():
            if kind == part:
                out += c*(new[field] if field in NEW else inputs(e["states"][name.split(" ")[0]][source], pos, active,
                                                                [field])[:, 0])
        return out
    f = pd.DataFrame(dict(pos=pos, attack=total("attack", weights), defense=total("defense", weights)), index=ids)
    raw = pd.DataFrame(e["states"][plan["shares"]][source].astype(float), index=ids, columns=SKATER)
    f["hours"], f["last_day"] = raw.hours, e["last"][m]
    f["ev_share"] = raw.ev_share.fillna(raw.ev_share.groupby(pos).transform("mean")).fillna(0)
    f["power"] = raw.pp_share.fillna(0)*total("power", kill_weights)
    f["kill"] = raw.pk_role.fillna(0)*total("kill", kill_weights)
    f["discipline"] = raw.discipline.fillna(0)
    f["saving"] = np.where(pos == "G", saving, 0)
    f.loc[pos == "G", ["attack", "defense", "power", "kill", "discipline"]] = 0
    f["rate"] = f.ev_share.mul(f.attack+f.defense).add(f.power+f.kill+f.discipline).where(pos != "G", f.saving)
    return f


def monthly_sides(s, usual, tables, month):
    """Two rows per game, each rated with what was known at the start of that month."""
    at = month.reindex(s["rows"].game).to_numpy()
    z = [sides(s, usual, tables[m])[at == m] for m in np.unique(at)]
    return pd.concat(z).loc[s["rows"].index]


def monthly_margins(ice, margin, tables, month):
    at, out = month.reindex(margin[:, 0]).to_numpy(), []
    for m in np.unique(at):
        q = np.isin(ice[:, 0], margin[at == m, 0])
        out.append(margins(ice[q], margin[at == m], {k: t[m].rate for k, t in tables.items()}))
    return pd.concat(out)


def full_names(seasons):
    # Recent reports shorten first names. Keep the longest form seen.
    out = {}
    for s in seasons.values():
        for i, name in zip(s["ids"].tolist(), s["names"].tolist()):
            if len(name) >= len(out.get(i, "")):
                out[i] = name
    return out


def gather(root, names):
    """Everything the ratings need, from the saved monthly features."""
    seasons, ids = load(root, range(FIRST, NOW+1))
    when = pd.concat([s["games"].groupby("month").day.agg(first="min", day="mean", games="size").assign(year=y)
                      for y, s in seasons.items()])
    e = dict(root=root, ids=ids, pos=positions(seasons, ids), when=when, last=last_played(seasons, ids, when),
             month=pd.concat([s["games"].month for s in seasons.values()]),
             day=pd.concat([s["games"].day for s in seasons.values()]),
             last_game=pd.concat([s["games"].groupby("month").day.max() for s in seasons.values()]),
             names=full_names(seasons),
             goalies=goalie_games(seasons, ids),
             states={k: read_states(root, k)[0] for k in names})
    with np.load(root/"hockey-evidence/games/blocks.npz", allow_pickle=False) as z:
        e["columns"], e["kill_columns"] = (
            [tuple(x or "" for x in c) for c in json.loads(str(z[k]))] for k in ("columns", "kill_columns"))
        e["blocks"] = {int(m): {k: z[f"{k}-{m}"] for k in BLOCK} for m in z["months"]}
    return e


def version(e, plan, preseason=False):
    """Ratings for every month under one plan. A plan says how fast each part forgets."""
    tag = " preseason" if preseason else ""
    five = [{k: h+tag for k, h in plan[p].items()} for p in ("attack", "defense")]
    special = [{k: h+tag for k, h in plan[p].items()} for p in ("power", "kill")]
    weights = walk(e["blocks"], e["columns"], five)
    kills = walk(e["blocks"], e["kill_columns"], special, True)
    saving = goalie_walk(e["goalies"], e["when"], plan["goalies"], len(e["ids"]), preseason)
    return {m: rating(e, m, plan, weights[m], kills[m], saving[m], preseason) for m in weights
            if m > BEGIN and (m < len(e["when"]) or not preseason)}, weights, kills


def compare_versions(e, tables, evidence, tests, start=0):
    """Forecast each month's games from earlier games only. Scoring level comes from earlier seasons."""
    root, years = e["root"], range(WARMUP, max(tests)+1)
    planned = {y: plan_minutes(evidence[y], evidence[y-1]["frame"]) for y in years}
    rows = {k: pd.concat([monthly_sides(evidence[y], planned[y], t, e["month"]) for y in years], ignore_index=True)
            for k, t in tables.items()}
    base = rows[next(iter(rows))]
    total = {k: z[PARTS].sum(axis=1) for k, z in rows.items()}
    folder = root/"hockey-evidence"
    club = np.concatenate([club_record(club_strength(evidence[y-1]["rows"], clubs(folder, y-1)),
                                       clubs(folder if y < NOW else folder/"games", y), evidence[y]["rows"].hours)
                           for y in years])
    scores, games = [], []
    recent = (base.game.map(e["day"]) >= start).to_numpy()
    for y in tests:
        before, now = (base.year < y).to_numpy(), (base.year == y).to_numpy() & recent
        fitted = settings(base[before], club[before], {k: v[before] for k, v in total.items()})
        scores.append(compare(base[now], club[now], {k: v[now] for k, v in total.items()}, fitted))
        ice, margin = ledger(e, y)
        t = monthly_margins(planned_ice(ice, margin, evidence[y-1]["frame"]), margin, tables, e["month"])
        games.append(t[(t.game.map(e["day"]) >= start).to_numpy()].assign(year=y))
    return pd.concat(scores, ignore_index=True), pd.concat(games, ignore_index=True)


def ledger(e, year):
    # Seconds played (home positive) and goal margin with a goalie in net, for every game.
    with np.load(e["root"]/f"hockey-evidence/games/{year}.npz") as z:
        r, g = z["rows"], z["games"]
    r = r[r[:, 4] > 0]
    return np.column_stack([r[:, 0], r[:, 1], r[:, 4]*r[:, 2]]), g[:, [0, 4]]


def goalie_scores(e, tables, tests, start=0):
    # Rate errors for goalie-months, weighted by ice time, against league average.
    out = []
    for m in np.flatnonzero(np.isin(e["when"].year, tests) & (e["last_game"] >= start)):
        y, hours = saved_rate(e["goalies"], m, len(e["ids"]), start)
        q = hours > 0
        y = y[q]
        for k, t in tables.items():
            p = t[m].saving.reindex(e["ids"]).fillna(0).to_numpy()[q]
            out.append(dict(model=k, year=e["when"].year.iloc[m], hours=hours[q].sum(),
                            saved=(hours[q]*(y**2-(y-p)**2)).sum()))
    t = pd.DataFrame(out).groupby(["model", "year"]).sum()
    t = (1000*t.saved/t.hours).unstack().assign(all=1000*t.saved.groupby(level=0).sum()/t.hours.groupby(level=0).sum())
    return t


def save_blocks(root, names):
    """Shift totals for every month and forgetting speed, so any plan can be fitted in seconds."""
    out, columns = {}, None
    with ProcessPoolExecutor(3) as pool:
        for blocks, columns, kill_columns in pool.map(project, [(root, y, names) for y in range(FIRST+1, NOW+1)]):
            out.update({f"{k}-{m}": b[k] for m, b in blocks.items() for k in BLOCK})
            print(sorted(blocks), flush=True)
    np.savez_compressed(root/"hockey-evidence/games/blocks.npz", columns=json.dumps(columns),
                        kill_columns=json.dumps(kill_columns), **out,
                        months=sorted({int(k.rsplit("-", 1)[1]) for k in out}))


def make_plan(half=HALF, attack=ATTACK, defense=DEFEND):
    return dict(attack=dict.fromkeys(attack, half), defense=dict.fromkeys(defense, half),
                power=dict.fromkeys(ALL_POWER, half), kill=dict.fromkeys(DEFEND, half), shares=half, goalies=float(half))


ROLE = make_plan(attack=["line", "club_scoring"], defense=["line", "club_prevention"])
CHECKS = [("no_players", "club"), ("no_players", "role"), ("no_players", "version2"), ("no_players", "version3"),
          ("role", "version3"), ("version2", "version3"), ("preseason", "version3"), ("equal", "version3")]


def speeds(root):
    """Error removed on later shifts, per 1,000 hours, by forgetting speed and use of new games."""
    e, rows = gather(root, []), []
    year = e["when"].year
    def gains(plan, tag):
        five = [{k: h+tag for k, h in plan[p].items()} for p in ("attack", "defense")]
        fits, out = walk(e["blocks"], e["columns"], five), {}
        for name, w in [("rating", fits), ("shift", walk(e["blocks"], e["columns"], ({}, {})))]:
            for m, b in e["blocks"].items():
                if m in w and year[m] in TESTS:
                    ix = [e["columns"].index(c) for c in w[m].index]
                    c = w[m].to_numpy()
                    gain = 2*c @ b["rhs"][ix][:, ::-1]-c @ b["gram"][np.ix_(ix, ix)] @ c
                    out[m] = out.get(m, 0)+(gain if name == "rating" else -gain)
        hours = sum(e["blocks"][m]["hours"] for m in out)
        return 1000*sum(out.values())/hours
    for half in NAMES:
        for tag in ("", " preseason"):
            goals, xg = gains(make_plan(half), tag)
            rows.append(dict(half_life=half, current_season=not tag, goals=goals, xg=xg))
    return pd.DataFrame(rows)


def build(root, tests):
    e = gather(root, [HALF, "inf"])
    past = load_evidence(root, range(2019, NOW))
    second = collect(root, past)
    if NOW in tests:
        past = {**past, NOW: load_season((root/"hockey-evidence/games", NOW))}
    tables = dict(version3=version(e, make_plan())[0])
    tables["role"] = version(e, ROLE)[0]
    tables["preseason"] = version(e, make_plan(), True)[0]
    tables["equal"] = version(e, make_plan("inf"))[0]
    tables["version2"] = {}
    for y in range(WARMUP, max(tests)+1):
        listed = e["pos"][y]
        f = forecast(second, y, listed[listed != ""])[0]
        tables["version2"].update(dict.fromkeys(e["when"].index[e["when"].year == y], f))
    return e, past, tables


def report(e, past, tables, tests, out, name, start=0):
    if start and (e["day"] >= start).sum() < ENOUGH:
        raise ValueError(f"Only {(e['day'] >= start).sum()} of {ENOUGH} games are ready")
    scores, games = compare_versions(e, tables, past, tests, start)
    five = comparisons(scores, CHECKS)
    order = ["version3", "version2", "role", "preseason", "equal"]
    overall = margin_scores(games, order)
    by = games.groupby("year")[[*order, "actual"]].corr()["actual"].unstack()[order].T
    overall = overall.merge(by, left_on="model", right_index=True)
    goalies = goalie_scores(e, tables, tests, start)
    for k, t in dict(goals=five, margins=overall, goalies=goalies.reset_index()).items():
        t.to_csv(out/f"{name}-{k}.csv", index=False)
        print(t.round(3).to_string(), flush=True)
    return games


def ballots(e, past, tables, out):
    # Outside check. Forecasts use the season's first month. "After" also knows the season itself.
    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/award-votes.csv")
    rows, when = [], e["when"]
    for y in TESTS:
        first, after = (int(when.index[when.year == k][0]) for k in (y, y+1))
        hours = past[y-1]["frame"].groupby("pos").hours.quantile(.75)
        seen = e["ids"][e["last"][first] >= when["first"][first]-365]
        for name, f in [*((k, tables[k][first]) for k in ("version2", "version3", "role")),
                        *((k+" after", tables[k][after]) for k in ("version3", "role"))]:
            f = f[f.index.isin(seen if "after" not in name else e["ids"][e["last"][after] >= when["first"][first]])]
            rows += overlap(f.assign(value=f.rate*f.pos.map(hours), defense=f.ev_share*f.defense+f.kill), votes, y, name)
    t = pd.DataFrame(rows)
    t.to_csv(out/"votes.csv", index=False)
    print(t.groupby(["award", "measure", "model"]).hits.sum().unstack().join(
        t[t.model == "version3"].groupby(["award", "measure"]).entries.sum()).to_string())


def today(root, out):
    """Ratings after the last game, next to the opening-day ratings and the role baseline."""
    e = gather(root, [HALF])
    tables, *fits = version(e, make_plan())
    m, opening = len(e["when"]), int(e["when"].index[e["when"].year == NOW][0])
    f, start, role = tables[m], tables[opening], version(e, ROLE)[0][m]
    last = pd.DataFrame(json.loads((root/f"hockey-evidence/{NOW-1}.json").read_bytes()))
    hours = (last.time/3600).groupby(last.pos).quantile(.75)      # one workload per position
    f = f[f.hours > 0].copy()
    f.insert(0, "name", [e["names"][i] for i in f.index])
    f["goals"], f["role_goals"] = f.rate*f.pos.map(hours), role.rate.reindex(f.index)*f.pos.map(hours)
    f["opening_goals"] = start.rate.reindex(f.index)*f.pos.map(hours)
    active = f[f.last_day >= e["when"]["first"][opening]]
    f["last_day"] = [pd.Timestamp.fromordinal(int(d)).date().isoformat() for d in f.last_day]
    for name, k in [("position_rank", "goals"), ("role_rank", "role_goals"), ("opening_rank", "opening_goals")]:
        f[name] = active.groupby("pos")[k].rank(ascending=False, method="min")
    f.rename_axis("id").sort_values("goals", ascending=False).to_csv(out/"talent-today.csv")
    weights = {k: {" ".join(filter(None, c)): float(x) for c, x in w[m].items()} for k, w in zip(["five", "special"], fits)}
    (out/"weights.json").write_text(json.dumps(weights, indent=1))
    print("ratings through", f.last_day.max(), len(active), "active players")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["states", "blocks", "speeds", "backtest", "check", "current"])
    parser.add_argument("--start", type=date.fromisoformat, help="First game day to test, for check")
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v3"
    folder.mkdir(exist_ok=True)
    if args.step == "states":
        with ProcessPoolExecutor(2) as workers:
            for value in workers.map(save_states, [(args.root, h) for h in HALVES]):
                print(value, flush=True)
    elif args.step == "blocks":
        save_blocks(args.root, NAMES)
    elif args.step == "speeds":
        result = speeds(args.root)
        result.to_csv(folder/"speeds.csv", index=False)
        print(result.round(1).to_string())
    elif args.step == "current":
        today(args.root, folder)
    else:
        seasons = TESTS if args.step == "backtest" else range(NOW, NOW+1)
        evidence_, before, rated = build(args.root, seasons)
        first = args.start.toordinal() if args.start and args.step == "check" else 0
        report(evidence_, before, rated, seasons, folder, f"check-{args.start}" if first else args.step, first)
        if args.step == "backtest":
            ballots(evidence_, before, rated, folder)

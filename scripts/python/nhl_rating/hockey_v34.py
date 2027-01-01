"""Hockey talent, version 3.4. A club's decline without a player can only ever help the player.

Version 3.3 judged on-ice results against the same teammates without the player, so a club that held
up well counted against its own stars. Here the comparison is a bonus that is never negative:
  own rating  version 3.3's formula with plain on-ice results: how the club did with the player on,
              never how it did without. Tough opponents are allowed for. Production, role and special
              teams count as before
  clear       0 until the club's decline without the player is bigger than its usual error, and 1
              once it is three times that. Small changes are luck or schedule
  bonus       clear x whatever linemate-adjusted credit adds to the own rating, never below 0. It levels
              off at LIMIT, because later games gave nothing back for the part of a bonus past that

evidence   on-ice results and the club's decline without each player, at the start of every month
blocks     reduce every month's shifts to the totals needed to fit the own rating
learn      work out version 3.3's two corrections and the fixed scale. Rerun only to publish a new scale
bonus      what later shifts say about the bonus and about other ways to build it
backtest   forecast every month of the seasons ending 2022-26
check      forecast every month of 2026-27 so far, or only games from --start onward
history    each season's best players at every position, with today's formula
current    write ratings as of the day after the last game
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from datetime import date
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse

import hockey_v3 as v3
import hockey_v31 as v31
import hockey_v32 as v32
import hockey_v33 as v33
from hockey_attribution import comparisons
from hockey_candidate import evidence as load_evidence, load_season, margin_scores
from hockey_games import FIRST, NOW
from hockey_state import SKATER, fade, load
from hockey_talent import lineup_matrix
from hockey_v2 import TESTS
from hockey_v3 import BEGIN, HALF
from hockey_v31 import LEARN, opening, prepare, rate, score, season, value
from hockey_v33 import stretched

CREDIT = ["creation", "scoring", "chances"]     # linemate-adjusted credit, replaced by plain on-ice results
HOURS = 12.                                     # hours of average play mixed in, as for the credit itself
NOISE = 1.91                                    # variance of a club's goal and chance margin, per hour
LOW, HIGH = 1., 3.                              # a decline starts to count at LOW errors and counts fully at HIGH
LIMIT = .1                                      # net goals an hour that no bonus goes past
# Set once from the seasons ending 2019-26, so a rating never changes because the pool of players did.
STRETCH = 1.140
SCALE = dict(balance=dict(five=1.202, special=.936, goalie=1.083), fringe=dict(F=-.1537, D=-.1386, G=-.1129),
             average=6.171, best=29.291)


def on_ice(seasons, ids, when, rated):
    """Chances and goals for, and chances prevented, with each player on the ice. Faded daily, per hour.

    Home ice, the start of the shift, the score and the five opponents are allowed for. Teammates are
    not. `rated` holds each month's ratings from earlier games. Months without any skip the opponents.
    """
    n, out = len(ids), {}
    total, hours, left, right = np.zeros((n, 3)), np.zeros(n), np.zeros((3, 3)), np.zeros((3, 2))
    dates = [*when["first"], max(s["games"].day.max() for s in seasons.values())+1]
    for m in range(len(when)+1):
        if m >= BEGIN:
            out[m] = total/(hours[:, None]+HOURS)
        if m == len(when):
            return out
        s = seasons[when.year[m]]
        q = s["games"].month.reindex(s["context"][:, 0]).to_numpy() == m
        c, day = s["shifts"][q], np.tile(s["games"].day.reindex(s["context"][q, 0]), 2)
        x, h = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
        ours, theirs, game = x[:, :n], x[:, n:2*n], x[:, 2*n:].toarray()
        y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
        y = y-h[:, None]*(y.sum(axis=0)/h.sum())
        left, right = left+game.T @ (game*h[:, None]), right+game.T @ y
        y = y-h[:, None]*(game @ np.linalg.solve(left, right))
        stopped, threat = ((h*(side @ rated[m][k].to_numpy()) for side, k in ((theirs, "defense"), (ours, "attack")))
                           if m in rated else (0., 0.))
        older, w = fade(dates[m], dates[m+1], float(HALF)), fade(day, dates[m+1], float(HALF))
        total = older*total+np.column_stack([*(ours.T @ (w*(k+stopped)) for k in y.T),
                                             -(theirs.T @ (w*(y[:, 0]-threat)))])
        hours = older*hours+ours.T @ (w*h)


def with_without(s, ids, year):
    """Every club game while a player belonged to the club, split into time with and without the player.

    A player belongs from the first game for a club until playing for another or the season ends, so
    missed games count as time without. The result is half goals and half expected goals.
    """
    c, g, n, games = s["shifts"], s["games"], len(ids), len(s["games"])
    at, h = g.index.get_indexer(s["context"][:, 0]), c[:, 10]/3600
    y = (c[:, 15]-c[:, 16]+c[:, 13]-c[:, 14])/2
    who = np.r_[ids.get_indexer(c[:, :5].astype(int).ravel()), ids.get_indexer(c[:, 5:10].astype(int).ravel())]
    row = np.r_[np.repeat(at, 5), np.repeat(at+games, 5)]
    hours, margin = (sparse.csr_matrix((np.r_[np.repeat(v, 5), np.repeat(sign*v, 5)], (row, who)), (2*games, n))
                     for v, sign in ((h, 1), (y, -1)))
    club = pd.DataFrame(dict(row=np.arange(2*games), club=np.r_[g.home, g.away], day=np.tile(g.day, 2).astype(float),
                             month=np.tile(g.month, 2), hours=np.tile(np.bincount(at, h, games), 2),
                             margin=np.r_[np.bincount(at, y, games), -np.bincount(at, y, games)]))
    played = hours.tocoo()
    t = pd.DataFrame(dict(who=played.col, club=club.club.to_numpy()[played.row], day=club.day.to_numpy()[played.row]))
    t = t.groupby(["who", "club"]).day.min().reset_index().sort_values(["who", "day"])
    t["until"] = t.groupby("who").day.shift(-1).fillna(np.inf)
    t = t.rename(columns=dict(day="since")).merge(club, on="club")
    t = t[(t.day >= t.since) & (t.day < t.until)]
    for k, x in (("hours", hours), ("margin", margin)):
        mine = np.asarray(x[t.row.to_numpy(), t.who.to_numpy()]).ravel()
        t[k+"_on"], t[k+"_off"] = mine, t[k]-mine
    return t.assign(year=year)[["who", "club", "year", "month", "day", "hours_on", "margin_on", "hours_off",
                                "margin_off"]]


def decline(t, count):
    """How much worse each club did an hour without the player, and the usual error of that difference.

    Each stay is judged against the same club in the same season. `w` is the weight of each game.
    """
    sums = {f"{k}_{p}": t.w*t[f"{k}_{p}"] for p in ("on", "off") for k in ("hours", "margin")}
    sums.update({f"square_{p}": t.w**2*t[f"hours_{p}"] for p in ("on", "off")})
    s = pd.DataFrame(sums).groupby([t.who, t.club, t.year]).sum()
    s = s[(s.hours_on > 0) & (s.hours_off > 1e-9)]
    sure = 1/(s.square_on/s.hours_on**2+s.square_off/s.hours_off**2)
    gap = s.margin_on/s.hours_on-s.margin_off/s.hours_off
    who = s.index.get_level_values(0)
    sure, gap = np.bincount(who, sure, count), np.bincount(who, sure*gap, count)
    seen = sure > 0
    return (np.divide(gap, sure, out=np.zeros(count), where=seen),
            np.sqrt(np.divide(NOISE, sure, out=np.full(count, np.inf), where=seen)))


def clear(drop, error):
    """0 for no decline or one that could be luck, rising to 1 for an obvious one."""
    return np.clip((np.divide(drop, error, out=np.zeros(len(drop)), where=np.isfinite(error))-LOW)/(HIGH-LOW), 0, 1)


def save_evidence(root):
    """Save both tables, with plain on-ice results in the columns where version 3.3 keeps credit."""
    seasons, ids = load(root, range(FIRST, NOW+1))
    when = pd.concat([s["games"].groupby("month").day.agg(first="min").assign(year=y) for y, s in seasons.items()])
    credited = v32.version(prepare(root), v32.read_blocks(root), v31.read_blocks(root))[0]
    results, (states, _) = on_ice(seasons, ids, when, credited), v3.read_states(root, HALF)
    t = pd.concat([with_without(s, ids, y) for y, s in seasons.items()], ignore_index=True)
    ix, own, drops = [SKATER.index(k) for k in CREDIT], [], []
    for m in sorted(results):
        today = when["first"][m] if m < len(when) else t.day.max()+1
        q = t[t.month < m]
        drops.append(np.column_stack(decline(q.assign(w=fade(q.day, today, float(HALF))), len(ids))))
        table = states[m].copy()
        table[:, ix] = results[m]
        own.append(table)
    np.savez_compressed(root/"hockey-evidence/games/state-own.npz", ids=ids, months=sorted(results),
                        values=np.stack(own))
    np.savez_compressed(root/"hockey-evidence/games/without.npz", months=sorted(results), values=np.stack(drops))


def project(args):
    # The same totals as versions 3.1 and 3.2, read from the own-rating table. Runs in its own process.
    v31.read_states = v32.read_states = lambda root, _: v3.read_states(root, "own")
    special, five = v31.project(args), v32.project(args)
    return {m: {**{k: special[m][k] for k in ("kill_hours", "kill_gram", "kill_rhs")}, **five[m]} for m in five}


def save_blocks(root):
    out = {}
    with ProcessPoolExecutor(3) as pool:
        for blocks in pool.map(project, [(root, y) for y in range(FIRST+1, NOW+1)]):
            out.update({f"{k}-{m}": x for m, b in blocks.items() for k, x in b.items()})
    np.savez_compressed(root/"hockey-evidence/games/blocks34.npz", **out,
                        months=sorted({int(k.rsplit("-", 1)[1]) for k in out}))


def gather(root):
    """Version 3.3's evidence plus the own-rating table, its totals and each club's decline."""
    e = prepare(root)
    with np.load(root/"hockey-evidence/games/without.npz") as z:
        e["without"] = dict(zip(z["months"].tolist(), z["values"]))
    with np.load(root/"hockey-evidence/games/blocks34.npz") as z:
        keys = ("hours", "gram", "rhs", "kill_hours", "kill_gram", "kill_rhs")
        e["own_blocks"] = {int(m): {k: z[f"{k}-{m}"] for k in keys} for m in z["months"]}
    e["own"] = {**e, "states": {HALF: v3.read_states(root, "own")[0]}}
    return e


def net(t):
    return t.attack+t.defense


def capped(gain):
    return LIMIT*np.tanh(gain/LIMIT)            # small bonuses are paid almost in full, big ones level off


def combine(own, credited, sure, pay=capped):
    """The own rating plus the bonus. Credit that would lower a player is ignored."""
    gain = (net(credited)-net(own)).clip(lower=0)
    bonus = pay(sure*gain)
    share = (bonus/gain).where(gain > 0, 0.)
    return own.assign(**{k: own[k]+share*(credited[k]-own[k]) for k in ("attack", "defense")}, bonus=bonus)


def version(e, root, stretch=STRETCH):
    """Ratings for every month, each from earlier games only."""
    own, weights, kills = v32.version(e["own"], e["own_blocks"], e["own_blocks"])
    credited, *fits = v32.version(e, v32.read_blocks(root), v31.read_blocks(root))
    return ({m: stretched(combine(t, credited[m], clear(*e["without"][m].T)), stretch) for m, t in own.items()},
            (weights, kills), fits)


def publish(root, out):
    """Learn both of version 3.3's corrections again for these ratings, then set the scale."""
    e, past = gather(root), load_evidence(root, range(2019, NOW))
    rated = version(e, root, 1.)[0]
    first = v31.balance(v31.group_margins(e, rated, past, LEARN))
    found = v33.learn(v33.position_evidence(e, rated, past, LEARN), first)
    tables = {m: stretched(t, found["stretch"]) for m, t in rated.items()}
    weight = v31.balance(v31.group_margins(e, tables, past, LEARN))
    found["scale"] = v33.fixed_scale(e, tables, weight, found["miss"])
    (out/"learned.json").write_text(json.dumps(found, indent=1))
    print(json.dumps(found, indent=1))


def bonus_evidence(root, out):
    """What later shifts say about the bonus, its alternatives and the penalty this version drops.

    Weights are later net results per point of each item, next to the own rating. The own rating
    itself is worth a little over 1, so a bonus worth about the same is the right size.
    """
    e = gather(root)
    own = v32.version(e["own"], e["own_blocks"], e["own_blocks"])[0]
    credited = v32.version(e, v32.read_blocks(root), v31.read_blocks(root))[0]
    seasons, ids = load(root, range(FIRST, NOW+1))
    n, left, right, square, count = len(ids), 0, 0, 0, 0
    for y in LEARN:
        s, pos = seasons[y], e["pos"][y].to_numpy()
        month = s["games"].month.reindex(s["context"][:, 0]).to_numpy()
        for m in np.unique(month):
            c, t, (drop, error) = s["shifts"][month == m], own[m], e["without"][m].T
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            ours, theirs = x[:, :n], x[:, n:2*n]
            gap, sure = (net(credited[m])-net(t)).to_numpy(), clear(drop, error)
            raw = np.maximum(drop-np.where(np.isfinite(error), error, 0), 0)
            full = sure*np.maximum(gap, 0)      # the bonus before the limit
            items = {"bonus": full, "up to the limit": np.minimum(full, LIMIT),
                     "past the limit": np.maximum(full-LIMIT, 0), "unclear gain": (1-sure)*np.maximum(gap, 0),
                     "penalty": np.minimum(gap, 0), "raw decline": raw, "raw decline, riders": raw*(gap <= 0)}
            z = [x[:, 2*n:].toarray()]
            for p in "FD":
                q = pos == p
                z.append(ours @ (t.attack.to_numpy()*q)-theirs @ (t.defense.to_numpy()*q))
                z += [ours @ (f*q/2)-theirs @ (f*q/2) for f in items.values()]
            z = np.column_stack(z)
            target = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
            target = target-hours[:, None]*(target.sum(axis=0)/hours.sum())
            left, right = left+z.T @ (z*hours[:, None]), right+z.T @ target
            square, count = square+(target**2/hours[:, None]).sum(axis=0), count+len(z)
    names = [(k, "") for k in ("level", "zone", "score")]+[(k, p) for p in "FD" for k in ("own", *items)]
    rows = []
    for test in (["bonus"], ["raw decline"], ["bonus", "raw decline"], ["raw decline", "raw decline, riders"],
                 ["bonus", "unclear gain", "penalty"], ["up to the limit", "past the limit"]):
        ix = [i for i, (k, p) in enumerate(names) if not p or k in ("own", *test)]
        for j, kind in enumerate(("xg", "goals")):
            c, cover = v33.solve(left[np.ix_(ix, ix)], right[ix, j], square[j], count)
            rows += [dict(test=" + ".join(test), item=names[i][0], pos=names[i][1], target=kind, weight=c[k],
                          error=np.sqrt(cover[k, k])) for k, i in enumerate(ix) if names[i][1]]
    t = pd.DataFrame(rows)
    t.to_csv(out/"bonus.csv", index=False)
    print(t.set_index(["test", "item", "pos", "target"]).unstack().round(2).to_string())


CHECKS = [("no_players", k) for k in ("role", "version3", "version33", "version34")]+[
    (k, "version34") for k in ("role", "version3", "version33")]


def test(root, tests, out, name, start=0):
    """The same games, expected minutes and scoring as the earlier versions' tests."""
    e, past = gather(root), load_evidence(root, range(2019, NOW))
    if NOW in tests:
        past = {**past, NOW: load_season((root/"hockey-evidence/games", NOW))}
    if start and (e["day"] >= start).sum() < v3.ENOUGH:
        raise ValueError(f"Only {(e['day'] >= start).sum()} of {v3.ENOUGH} games are ready")
    plain = dict(version34=version(e, root, 1.)[0], version33=v33.version(e, root, 1.)[0])
    scales, fixed, tables, weights = dict(version34=SCALE, version33=v33.SCALE), {}, {}, {}
    for k, old in plain.items():
        by = dict.fromkeys(range(NOW+1), dict(version34=STRETCH, version33=v33.STRETCH)[k])
        if NOW not in tests:                    # each season's stretch comes from earlier seasons
            stats = v33.position_evidence(e, old, past, LEARN)
            by = {y: v33.learn({q: s for q, s in stats.items() if q < y}, v32.SCALE["balance"])["stretch"] for y in by}
        fixed[k] = {m: stretched(t, by[season(e, m)]) for m, t in old.items()}
        tables[k], weights[k] = v32.balanced(e, fixed[k], past, scales[k]["balance"] if NOW in tests else None)
    tables.update(version3=v3.version(e, v3.make_plan())[0], role=v3.version(e, v3.ROLE)[0])
    scores, games = v3.compare_versions(e, tables, past, tests, start)
    by = games.groupby("year")[[*tables, "actual"]].corr()["actual"].unstack()[list(tables)].T
    results = dict(goals=comparisons(scores, CHECKS),
                   margins=margin_scores(games, list(tables)).merge(by, left_on="model", right_index=True))
    if NOW not in tests:
        results["votes"] = v33.ballots(e, tables, weights, scales)
    for k, t in results.items():
        t.to_csv(out/f"{name}-{k}.csv", index=False)
        shown = t.groupby(["award", "measure", "model"]).hits.sum().unstack() if k == "votes" else t
        print(shown.round(3).to_string(), flush=True)


def rerated(e, m, fits, credit_fits, saving):
    """Everyone's rating on one day with the latest formula, so seasons can be compared fairly."""
    own, credited = (v32.rating(k, m, w[max(w)], x[max(x)], saving[m])
                     for k, (w, x) in ((e["own"], fits), (e, credit_fits)))
    t = stretched(combine(own, credited, clear(*e["without"][m].T)), STRETCH)
    return t.assign(rating=score(value(t, e["minutes"][m], SCALE["balance"], SCALE["fringe"]), SCALE))


def history(root, out):
    e, rows = gather(root), []
    fits = version(e, root)[1:]
    saving = v3.goalie_walk(e["goalies"], e["when"], float(HALF), len(e["ids"]))
    for y in range(2019, NOW+1):
        m = int(e["when"].index[e["when"].year == y+1][0]) if y < NOW else len(e["when"])
        t = rerated(e, m, *fits, saving)
        t = t[(e["last"][m] >= e["when"]["first"][int(e["when"].index[e["when"].year == y][0])]) & (t.pos != "")]
        rows.append(t[["pos", "rating"]].assign(season=y, name=[e["names"][i] for i in t.index],
                                                rank=t.groupby("pos").rating.rank(ascending=False, method="min"),
                                                overall_rank=t.rating.rank(ascending=False, method="min")))
    t = pd.concat(rows).rename_axis("id").reset_index()
    t.sort_values(["season", "rating"], ascending=[True, False]).to_csv(out/"history.csv", index=False)
    for p, top in (("F", 5), ("D", 5), ("G", 3)):
        for y, q in t[t.pos == p].groupby("season"):
            print(p, y, ", ".join(f"{a} {b:.0f}" for a, b in q.nlargest(top, "rating")[["name", "rating"]].to_numpy()))
    best = t[t.overall_rank <= 50].groupby(["season", "pos"]).size().unstack(fill_value=0)
    print("top 50 by position", best.to_dict("index"))


def today(root, out):
    """Every player's rating after the last game, next to opening day, version 3.3 and the role baseline."""
    e = gather(root)
    tables, fits, _ = version(e, root)
    m, start = len(e["when"]), int(e["when"].index[e["when"].year == NOW][0])
    now = {k: value(tables[k], e["minutes"][k], SCALE["balance"], SCALE["fringe"]) for k in (m, start)}
    drop, error = e["without"][m].T
    f = tables[m].assign(name=[e["names"][i] for i in e["ids"]], minutes=e["minutes"][m], value=now[m],
                         rating=score(now[m], SCALE), opening_rating=score(now[start], SCALE),
                         club_decline=drop, decline_error=np.where(np.isfinite(error), error, np.nan),
                         clear=clear(drop, error))
    old = value(v33.version(e, root)[0][m], e["minutes"][m], v33.SCALE["balance"], v33.SCALE["fringe"])
    f["version33_rating"] = score(old, v33.SCALE)
    # The same value split into its parts, in goals over 82 games. The bonus is already inside attack and defense.
    each = SCALE["balance"]
    parts = dict(attack_goals=f.ev_share*f.attack*each["five"], defense_goals=f.ev_share*f.defense*each["five"],
                 special_goals=(f.power+f.kill+f.discipline)*each["special"], saving_goals=f.saving*each["goalie"],
                 above_fringe_goals=-f.pos.map(SCALE["fringe"]),
                 bonus_goals=f.ev_share*f.bonus*each["five"]*np.where(f.pos == "D", STRETCH, 1))
    f = f.assign(**{k: x*f.minutes/60*82 for k, x in parts.items()})
    f["bonus_points"] = 50*f.bonus_goals/(SCALE["best"]-SCALE["average"])
    active = f.last_day >= e["when"]["first"][start]
    f["overall_rank"] = f.rating[active].rank(ascending=False, method="min")
    others = {"rank": f.rating, "opening_rank": f.opening_rating, "version33_rank": old,
              "role_rank": v3.version(e, v3.ROLE)[0][m].rate}
    for k, x in others.items():
        f[k] = x[active].groupby(f.pos).rank(ascending=False, method="min")
    f = f[f.hours > 0]
    f["last_day"] = [pd.Timestamp.fromordinal(int(d)).date().isoformat() for d in f.last_day]
    front = ["name", "pos", "rating", "overall_rank", "rank", "bonus_points", "club_decline", "decline_error", "clear",
             "value", "minutes", *parts, "version33_rating", "version33_rank", "role_rank", "opening_rating",
             "opening_rank", "last_day"]
    f = f[front+[c for c in f if c not in front]].rename_axis("id").sort_values("rating", ascending=False)
    f.to_csv(out/"talent-today.csv")
    weights = {k: {" ".join(filter(None, c)): float(x) for c, x in w[m].items()}
               for k, w in zip(["five", "special"], fits)}
    (out/"weights.json").write_text(json.dumps(weights, indent=1))
    print("ratings through", f.last_day.max(), int(active.sum()), "active players")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["evidence", "blocks", "learn", "bonus", "backtest", "check", "history",
                                         "current"])
    parser.add_argument("--start", type=date.fromisoformat, help="First game day to test, for check")
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v34"
    folder.mkdir(exist_ok=True)
    if args.step == "evidence":
        save_evidence(args.root)
    elif args.step == "blocks":
        save_blocks(args.root)
    elif args.step == "backtest":
        test(args.root, TESTS, folder, "backtest")
    elif args.step == "check":
        first = args.start.toordinal() if args.start else 0
        test(args.root, range(NOW, NOW+1), folder, f"check-{args.start}" if first else "check", first)
    else:
        dict(learn=publish, bonus=bonus_evidence, history=history, current=today)[args.step](args.root, folder)

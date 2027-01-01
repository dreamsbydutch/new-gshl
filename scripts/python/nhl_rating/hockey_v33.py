"""Hockey talent, version 3.3. Version 3.2 with the best estimate of how positions compare.

Version 3.2 counted a point of rating the same for forwards and defensemen because no single check
proved otherwise. Every check leaned the same way, so this version uses them together:
  stretch   how much more a defenseman's five-on-five rating should count, from shifts and whole games
  fringe    how much worse fringe players did than their ratings, one number for every position
Both start from no correction and move only as far as later results push them.

learn      work out both corrections and the fixed scale. Rerun only to publish a new scale
backtest   forecast every month of the seasons ending 2022-26
check      forecast every month of 2026-27 so far, or only games from --start onward
history    each season's best players at every position, with today's formula
current    write ratings as of the day after the last game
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
from hockey_attribution import comparisons
from hockey_candidate import evidence as load_evidence, load_season, margin_scores
from hockey_candidate_votes import overlap
from hockey_games import FIRST, NOW
from hockey_offense import planned_ice
from hockey_state import load
from hockey_talent import lineup_matrix
from hockey_v2 import TESTS
from hockey_v31 import LEARN, opening, prepare, rate, score, season, value

JOBS = {p: n*v32.CLUBS for p, n in v31.REGULARS.items()}
SAVE_NOISE = 3.3                                # variance of a goalie-month's saved goals, per hour played
LOOSE = .2                                      # how far the stretch may stray from equal before evidence
# Set once from the seasons ending 2019-26, so a rating never changes because the pool of players did.
STRETCH = 1.086
SCALE = dict(balance=dict(five=1.492, special=1.041, goalie=.955), fringe=dict(F=-.2013, D=-.1865, G=-.1099),
             average=7.170, best=37.058)


def fringe(e, m, pos):
    """Players outside the league's most used at their position over the past year: nobody's regular."""
    first, n = opening(e, m), len(pos)
    used = np.zeros(n)
    for t in (e["skaters"], e["nets"]):
        t = t[(t.month < m) & (t.day >= first-365)]
        used += np.bincount(t.who, t.minutes, n)
    rank = pd.Series(used).groupby(pos).rank(ascending=False, method="first").to_numpy()
    return rank > pd.Series(pos).map(JOBS).fillna(np.inf).to_numpy()


def position_evidence(e, rated, past, years):
    """Each season's totals for the two corrections, from ratings made before each month."""
    seasons, ids = load(e["root"], range(FIRST, NOW+1))
    n, out = len(ids), {}
    for y in years:
        s, pos = seasons[y], e["pos"][y].to_numpy()
        month = s["games"].month.reindex(s["context"][:, 0]).to_numpy()
        left, right, square, count, saves = 0, 0, 0, 0, np.zeros(2)
        outside = {m: fringe(e, m, pos) for m in np.unique(month)}
        for m, out_of_job in outside.items():
            c, t = s["shifts"][month == m], rated[m]
            x, hours = lineup_matrix(c, ids), np.tile(c[:, 10]/3600, 2)
            goals = np.r_[c[:, 15], c[:, 16]]
            goals = goals-hours*goals.sum()/hours.sum()
            ours, theirs = x[:, :n], x[:, n:2*n]
            z = np.column_stack([ours @ (t.attack.to_numpy()*(pos == p))-theirs @ (t.defense.to_numpy()*(pos == p))
                                 for p in "FD"]+[q @ (out_of_job & (pos == p)).astype(float)
                                                 for p in "FD" for q in (ours, -theirs)]+[x[:, 2*n:].toarray()])
            left, right = left+z.T @ (z*hours[:, None]), right+z.T @ goals
            square, count = square+(goals**2/hours).sum(), count+len(z)
            saved, ice = v3.saved_rate(e["goalies"], m, n)
            q = out_of_job & (ice > 0)
            saves += [((saved-t.saving.to_numpy())*ice)[q].sum(), ice[q].sum()]
        ledger, margin = v3.ledger(e, y)
        split = {p: {m: rated[m].assign(rate=v31.groups(rated[m]).five.where(rated[m].pos == p, 0)) for m in outside}
                 for p in "FD"}
        split.update({k: {m: rated[m].assign(rate=v31.groups(rated[m])[k]) for m in outside}
                      for k in ("special", "goalie")})
        split.update({"fringe_"+p: {m: rated[m].assign(rate=(q & (pos == p)).astype(float)) for m, q in outside.items()}
                      for p in "FDG"})
        whole = v3.monthly_margins(planned_ice(ledger, margin, past[y-1]["frame"]), margin, split, e["month"])
        out[y] = dict(left=left, right=right, square=square, count=count, saves=saves, whole=whole)
    return out


def solve(left, right, square, count):
    c, inverse = np.linalg.solve(left, right), np.linalg.inv(left)
    return c, inverse*(square-c @ right)/(count-len(c))


def pool(pairs):
    # Average of (estimate, standard error) pairs by precision.
    weight = np.array([1/error**2 for _, error in pairs])
    return float(weight @ [x for x, _ in pairs]/weight.sum()), float(weight.sum()**-.5)


def learn(stats, weight):
    """The two corrections and what each rests on, as (estimate, standard error)."""
    if not stats:
        return dict(stretch=1., miss=0.)
    left, right, square, count = (sum(s[k] for s in stats.values()) for k in ("left", "right", "square", "count"))
    plain = np.r_[0:2, 6:len(left)]             # ratings and game state, without the fringe columns
    c, cover = solve(left[np.ix_(plain, plain)], right[plain], square, count)
    found = {"stretch on shifts": ratio(c, cover)}
    w = pd.concat([s["whole"] for s in stats.values()])
    z, y = np.column_stack([w[["F", "D", "special", "goalie"]], np.ones(len(w))]), w.actual.to_numpy(float)
    c, cover = solve(z.T @ z, z.T @ y, y @ y, len(y))
    found["stretch in whole games"] = ratio(c, cover)
    stretch, _ = pool([(0., LOOSE), *(found[k] for k in ("stretch on shifts", "stretch in whole games"))])
    # Net goals an hour that fringe players fell short of their ratings. Skaters play about .8 of it at five-on-five.
    c, cover = solve(left, right, square, count)
    for p, i in (("F", 2), ("D", 4)):
        pick = np.zeros(len(c))
        pick[i:i+2] = .8
        found[f"fringe {p} on shifts"] = float(pick @ c), float(np.sqrt(pick @ cover @ pick))
    total, hours = sum(s["saves"] for s in stats.values())
    found["fringe G on shots"] = float(total/hours), float(np.sqrt(SAVE_NOISE/hours))
    rated = weight["five"]*(w.F+w.D)+weight["special"]*w.special+weight["goalie"]*w.goalie
    z, y = np.column_stack([w[["fringe_F", "fringe_D", "fringe_G"]], np.ones(len(w))]), (w.actual-rated).to_numpy(float)
    c, cover = solve(z.T @ z, z.T @ y, y @ y, len(y))
    for i, p in enumerate("FDG"):
        found[f"fringe {p} in whole games"] = float(c[i]), float(np.sqrt(cover[i, i]))
    miss, error = pool([v for k, v in found.items() if k.startswith("fringe")])
    return dict(stretch=float(np.exp(stretch)), miss=miss, miss_error=error, found=found)


def ratio(c, cover):
    # Defensemen's weight over forwards', in logs so that half and double are equally far from equal.
    if min(c[:2]) <= 0:                         # too few games to say anything
        return 0., np.inf
    slope = np.r_[-1/c[0], 1/c[1]]
    return float(np.log(c[1]/c[0])), float(np.sqrt(slope @ cover[:2, :2] @ slope))


def stretched(t, by):
    return t.assign(**{k: t[k].where(t.pos != "D", t[k]*by) for k in ("attack", "defense")})


def version(e, root, stretch=STRETCH):
    """Version 3.2's ratings with defensemen's five-on-five play stretched."""
    rated, weights, kills = v32.version(e, v32.read_blocks(root), v31.read_blocks(root))
    return {m: stretched(t, stretch) for m, t in rated.items()}, weights, kills


def fixed_scale(e, tables, weight, miss):
    """Version 3.1's scale, with the fringe level moved by what fringe players fell short of."""
    found = v31.fixed_scale(e, tables, weight)
    level, regular, best = {p: x+miss for p, x in found["fringe"].items()}, [], []
    for y in range(2019, NOW):
        m = int(e["when"].index[e["when"].year == y+1][0])
        worth = value(tables[m], e["minutes"][m], weight, level)
        jobs = v31.regular(e, y, tables[m].pos.to_numpy())[1]
        regular.append(worth[jobs].mean())
        best.append(worth[jobs].max())
    return dict(balance=weight, fringe=level, average=float(np.mean(regular)), best=float(np.mean(best)))


def publish(root, out):
    """Learn both corrections from every season through the last finished one, then set the scale."""
    e, past = prepare(root), load_evidence(root, range(2019, NOW))
    rated = version(e, root, 1.)[0]
    found = learn(position_evidence(e, rated, past, LEARN), v32.SCALE["balance"])
    tables = {m: stretched(t, found["stretch"]) for m, t in rated.items()}
    weight = v31.balance(v31.group_margins(e, tables, past, LEARN))
    found["scale"] = fixed_scale(e, tables, weight, found["miss"])
    (out/"learned.json").write_text(json.dumps(found, indent=1))
    print(json.dumps(found, indent=1))


CHECKS = [("no_players", k) for k in ("role", "version3", "version32", "version33")]+[
    (k, "version33") for k in ("role", "version3", "version32")]


def test(root, tests, out, name, start=0):
    """The same games, expected minutes and scoring as the earlier versions' tests."""
    e, past = prepare(root), load_evidence(root, range(2019, NOW))
    if NOW in tests:
        past = {**past, NOW: load_season((root/"hockey-evidence/games", NOW))}
    if start and (e["day"] >= start).sum() < v3.ENOUGH:
        raise ValueError(f"Only {(e['day'] >= start).sum()} of {v3.ENOUGH} games are ready")
    old, tables, weights = version(e, root, 1.)[0], {}, {}
    if NOW in tests:
        new = {m: stretched(t, STRETCH) for m, t in old.items()}
    else:                                       # each season's stretch comes from earlier seasons
        stats = position_evidence(e, old, past, LEARN)
        by = {y: learn({k: s for k, s in stats.items() if k < y}, v32.SCALE["balance"])["stretch"]
              for y in range(NOW+1)}
        print("stretch by season", {y: round(by[y], 2) for y in range(2021, NOW+1)}, flush=True)
        new = {m: stretched(t, by[season(e, m)]) for m, t in old.items()}
    scales = dict(version33=SCALE, version32=v32.SCALE)
    for k, t in dict(version33=new, version32=old).items():
        tables[k], weights[k] = v32.balanced(e, t, past, scales[k]["balance"] if NOW in tests else None)
    tables.update(version3=v3.version(e, v3.make_plan())[0], role=v3.version(e, v3.ROLE)[0])
    scores, games = v3.compare_versions(e, tables, past, tests, start)
    by = games.groupby("year")[[*tables, "actual"]].corr()["actual"].unstack()[list(tables)].T
    results = dict(goals=comparisons(scores, CHECKS),
                   margins=margin_scores(games, list(tables)).merge(by, left_on="model", right_index=True))
    if NOW not in tests:
        results["votes"] = ballots(e, tables, weights, scales)
    for k, t in results.items():
        t.to_csv(out/f"{name}-{k}.csv", index=False)
        shown = t.groupby(["award", "measure", "model"]).hits.sum().unstack() if k == "votes" else t
        print(shown.round(3).to_string(), flush=True)


def ballots(e, tables, weights, scales):
    # Outside check only. "After" also knows the season being voted on.
    votes, when, rows = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/war31-votes.csv"), e["when"], []
    for y in TESTS:
        first, after = (int(when.index[when.year == k][0]) for k in (y, y+1))
        for m, tag, since in ((first, "", when["first"][first]-365), (after, " after", when["first"][first])):
            for k, scale in scales.items():
                f = tables[k][m]
                worth = value(f, e["minutes"][m], weights[k][season(e, m)], scale["fringe"])
                f = f.assign(value=worth, defense=f.ev_share*f.defense+f.kill)[e["last"][m] >= since]
                rows += overlap(f, votes, y, k+tag)
    return pd.DataFrame(rows)


def rerated(e, m, weights, kills, saving):
    """Everyone's rating on one day with the latest formula, so seasons can be compared fairly."""
    t = stretched(v32.rating(e, m, weights[max(weights)], kills[max(kills)], saving[m]), STRETCH)
    return t.assign(rating=score(value(t, e["minutes"][m], SCALE["balance"], SCALE["fringe"]), SCALE))


def history(root, out):
    e, rows = prepare(root), []
    fits = version(e, root)[1:]
    saving = v3.goalie_walk(e["goalies"], e["when"], float(v31.HALF), len(e["ids"]))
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
    """Every player's rating after the last game, next to opening day, version 3.2 and the role baseline."""
    e = prepare(root)
    tables, *fits = version(e, root)
    m, start = len(e["when"]), int(e["when"].index[e["when"].year == NOW][0])
    now = {k: value(tables[k], e["minutes"][k], SCALE["balance"], SCALE["fringe"]) for k in (m, start)}
    f = tables[m].assign(name=[e["names"][i] for i in e["ids"]], minutes=e["minutes"][m], value=now[m],
                         rating=score(now[m], SCALE), opening_rating=score(now[start], SCALE))
    before = stretched(tables[m], 1/STRETCH)
    f["version32_rating"] = score(value(before, e["minutes"][m], v32.SCALE["balance"], v32.SCALE["fringe"]), v32.SCALE)
    # The same value split into its parts, in goals over 82 games.
    each = SCALE["balance"]
    parts = dict(attack_goals=f.ev_share*f.attack*each["five"], defense_goals=f.ev_share*f.defense*each["five"],
                 special_goals=(f.power+f.kill+f.discipline)*each["special"], saving_goals=f.saving*each["goalie"],
                 above_fringe_goals=-f.pos.map(SCALE["fringe"]))
    f = f.assign(**{k: x*f.minutes/60*82 for k, x in parts.items()})
    active = f.last_day >= e["when"]["first"][start]
    f["overall_rank"] = f.rating[active].rank(ascending=False, method="min")
    others = {"rank": f.rating, "opening_rank": f.opening_rating, "version32_rank": f.version32_rating,
              "role_rank": v3.version(e, v3.ROLE)[0][m].rate}
    for k, x in others.items():
        f[k] = x[active].groupby(f.pos).rank(ascending=False, method="min")
    f = f[f.hours > 0]
    f["last_day"] = [pd.Timestamp.fromordinal(int(d)).date().isoformat() for d in f.last_day]
    front = ["name", "pos", "rating", "overall_rank", "rank", "value", "minutes", *parts, "version32_rating",
             "version32_rank", "role_rank", "opening_rating", "opening_rank", "last_day"]
    f = f[front+[c for c in f if c not in front]].rename_axis("id").sort_values("rating", ascending=False)
    f.to_csv(out/"talent-today.csv")
    weights = {k: {" ".join(filter(None, c)): float(x) for c, x in w[m].items()}
               for k, w in zip(["five", "special"], fits)}
    (out/"weights.json").write_text(json.dumps(weights, indent=1))
    print("ratings through", f.last_day.max(), int(active.sum()), "active players")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["learn", "backtest", "check", "history", "current"])
    parser.add_argument("--start", type=date.fromisoformat, help="First game day to test, for check")
    args = parser.parse_args()
    folder = args.root/"hockey-evidence/v33"
    folder.mkdir(exist_ok=True)
    if args.step == "backtest":
        test(args.root, TESTS, folder, "backtest")
    elif args.step == "check":
        first = args.start.toordinal() if args.start else 0
        test(args.root, range(NOW, NOW+1), folder, f"check-{args.start}" if first else "check", first)
    else:
        dict(learn=publish, history=history, current=today)[args.step](args.root, folder)

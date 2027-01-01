"""Why does the locked candidate cut offense? Completed seasons only; 2026-27 is never read.

Compares scales fitted on whole games with scales fitted shift by shift, then replaces the
minutes players received with the minutes expected before the game.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from hockey_attribution import comparisons, indicators
from hockey_candidate import (FIRST, SIDES, TARGET, archive_games, calibrate, evidence, first_model,
                              fit_environment, margin_scores, margins, matchup, offset, rate, replay,
                              side_scores, war23)
from hockey_candidate_votes import overlap
from hockey_talent import lineup_matrix

TESTS = range(2024, TARGET)
ARMS = ["locked", "none", "planned", "shift"]


def shifts(args):
    # Forecast sums for everyone on the ice, one row per attacking side per shift.
    folder, year, ids, goalies, f = args
    s, c = np.load(folder/f"{year}.npy"), np.load(folder/f"context-{year}.npy")
    n, x, r = len(ids), lineup_matrix(s, ids), f.reindex(ids)
    rows = {}
    for pos in "FD":
        own = (r.pos == pos).to_numpy()
        rows[pos+"_attack"] = x[:, :n] @ np.where(own, r.attack.fillna(0), 0)
        rows[pos+"_defense"] = -(x[:, n:2*n] @ np.where(own, r.defense.fillna(0), 0))
    keeper = indicators(np.r_[c[:, 5], c[:, 4]], goalies)
    home, zone, score = x[:, -3:].toarray().T
    return pd.DataFrame(dict(
        **rows, G=-(keeper @ f.saving.reindex(goalies, fill_value=0).to_numpy()),
        home=home, zone=zone, score=score, hours=np.tile(s[:, 10]/3600, 2),
        xg=np.r_[s[:, 13], s[:, 14]], goals=np.r_[s[:, 15], s[:, 16]], game=np.tile(c[:, 0], 2),
        side=np.repeat([0, 1], len(s)), year=year))


def moments(d, target, level):
    # Hours-weighted cross products per game, so whole games can be resampled.
    context = ["home", "zone", "score"] if level != "within" else ["zone", "score"]
    y = d[target].to_numpy()/d.hours.to_numpy()-d.G.to_numpy()
    z = [d[k].to_numpy(float) for k in SIDES+context]
    if level != "within":
        z += [(d.year == v).to_numpy(float) for v in sorted(d.year.unique())]
    z = np.column_stack([*z, y])
    game = pd.factorize(d.game)[0]
    side, w = 2*game+d.side.to_numpy(), d.hours.to_numpy()
    m, k = 2*(game.max()+1), z.shape[1]
    t = np.empty((m, k, k))
    for a in range(k):
        for b in range(a, k):
            t[:, a, b] = t[:, b, a] = np.bincount(side, w*z[:, a]*z[:, b], m)
    if level == "within":
        # Compare lines with other lines of the same team in the same game.
        total = np.column_stack([np.bincount(side, w*z[:, j], m) for j in range(k)])
        hours = np.bincount(side, w, m)
        t -= total[:, :, None]*total[:, None, :]/np.where(hours > 0, hours, 1)[:, None, None]
    return t.reshape(-1, 2, k, k).sum(axis=1)


def solve(t, weight):
    a = np.tensordot(weight, t, 1)
    k = t.shape[1]-1
    return np.linalg.solve(a[..., :k, :k]+1e-9*np.eye(k), a[..., :k, k:])[..., 0][..., :4]


def shift_scales(d, target="goals", level="pooled", draws=0):
    t = moments(d, target, level)
    point = solve(t, np.ones(len(t)))
    if not draws:
        return dict(zip(SIDES, point))
    n = len(t)
    weight = np.random.default_rng(58).multinomial(n, np.full(n, 1/n), size=draws).astype(float)
    return point, np.percentile(solve(t, weight), [2.5, 97.5], axis=0)


def expected_minutes(played, game, usual):
    """Minutes implied by who dressed and what they played before this game.

    Rows alternate by half: home sides, then the same games' visitors. The team total stays
    fixed. Nothing about tonight's distribution of ice time is used.
    """
    count = len(played)//2
    total, seen, out = usual*5, np.full(played.shape[1], 5.), np.zeros_like(played)
    for g in np.argsort(game[:count], kind="stable"):
        for r in (g, g+count):
            share = np.where(played[r] > 0, total/seen, 0)
            out[r] = share*played[r].sum()/share.sum()
        for r in (g, g+count):
            total += played[r]
            seen += played[r] > 0
    return out


def usual_minutes(last, ids, pos, column):
    # Last season's average. A newcomer starts from the lower quartile of the position.
    per = (last[column]/last.gp).reindex(ids)
    low = per.groupby(pos).quantile(.25)
    return per.fillna(pd.Series(pos, index=ids).map(low)).to_numpy()


def planned_matchup(s, f, last):
    n, ids = len(s["ids"]), s["ids"]
    pos = s["frame"].pos.reindex(ids).to_numpy()
    own = expected_minutes(s["ice"][:, :n].toarray(), s["rows"].game.to_numpy(),
                           usual_minutes(last[last.pos != "G"], ids, pos, "ev"))
    against = np.vstack(np.split(own, 2)[::-1])
    # Credit the goalie who played most for the whole game.
    nets = s["ice"][:, 2*n:].toarray()
    starter = np.zeros_like(nets)
    starter[np.arange(len(nets)), nets.argmax(axis=1)] = nets.sum(axis=1)
    z = s["rows"].copy()
    for p in "FD":
        q = f[f.pos == p]
        z[p+"_attack"] = own @ q.attack.reindex(ids, fill_value=0).to_numpy()
        z[p+"_defense"] = -(against @ q.defense.reindex(ids, fill_value=0).to_numpy())
    z["G"] = -(starter @ f.saving.reindex(s["goalies"], fill_value=0).to_numpy())
    return z


def planned_ice(ice, margin, last):
    # Full-game version of the same idea, from the per-game ice time ledger.
    ids, player = np.unique(ice[:, 1].astype(int), return_inverse=True)
    games, where = np.unique(ice[:, 0].astype(int), return_inverse=True)
    if set(games) != set(margin[:, 0]):
        raise ValueError("Unmatched games")
    m = len(games)
    played = np.zeros((2*m, len(ids)))
    np.add.at(played, (where+m*(ice[:, 2] < 0), player), np.abs(ice[:, 2]))
    pos = last.pos.reindex(ids)
    keeper = (pos == "G").to_numpy() | (played.max(axis=0) > 2700)
    nets = np.where(keeper, played, 0)
    out = expected_minutes(np.where(keeper, 0, played), np.r_[games, games],
                           usual_minutes(last, pd.Index(ids), pos.fillna("F").to_numpy(), "time"))
    out[np.arange(2*m), nets.argmax(axis=1)] = nets.sum(axis=1)
    out[m:] *= -1
    r, c = np.nonzero(out)
    return np.column_stack([np.r_[games, games][r], ids[c], out[r, c]])


def game_scales(z, target, draws=500):
    pairs = np.argsort(pd.factorize(z.year.astype(str)+z.game.astype(str))[0], kind="stable").reshape(-1, 2)
    x, y = z[SIDES+["hours", "home"]].to_numpy(), (z[target]-z.G).to_numpy()
    xx = np.einsum("gia,gib->gab", x[pairs], x[pairs])
    xy = np.einsum("gia,gi->ga", x[pairs], y[pairs])
    n = len(pairs)
    w = np.random.default_rng(58).multinomial(n, np.full(n, 1/n), size=draws).astype(float)
    w = np.vstack([np.ones(n), w])
    coef = np.linalg.solve(np.tensordot(w, xx, 1), (w @ xy)[:, :, None])[:, :4, 0]
    return coef[0], np.percentile(coef[1:], [2.5, 97.5], axis=0)


def team_deviation(z, sides, target="goals", draws=500):
    # Game to game within a team-season. Do goals rise when better players get more ice?
    team = pd.factorize(sides)[0]
    h = z.hours.to_numpy()
    v = np.column_stack([z[SIDES+["home"]], z[target]-z.G])/h[:, None]
    total = np.bincount(team, h)
    v -= np.column_stack([np.bincount(team, h*c)/total for c in v.T])[team]
    pairs = np.argsort(pd.factorize(z.year.astype(str)+z.game.astype(str))[0], kind="stable").reshape(-1, 2)
    cross = np.einsum("gia,gib,gi->gab", v[pairs], v[pairs], h[pairs])
    n = len(pairs)
    w = np.random.default_rng(58).multinomial(n, np.full(n, 1/n), size=draws).astype(float)
    a = np.tensordot(np.vstack([np.ones(n), w]), cross, 1)
    coef = np.linalg.solve(a[:, :5, :5], a[:, :5, 5:])[:, :4, 0]
    return coef[0], np.percentile(coef[1:], [2.5, 97.5], axis=0)


def star_lines(seasons, forecasts, arms):
    # On-ice goals above expectation by offense tier, after all ten skaters and context.
    rows = []
    for y in range(FIRST, TARGET):
        s, f = seasons[y], forecasts[y][0].reindex(seasons[y]["ids"])
        n, g = len(f), s["gram"]
        rank = f.groupby("pos").attack.rank(ascending=False)
        for arm, scale in arms.items():
            a, d = [f.pos.map({p: scale[p+"_"+k] for p in "FD"}).fillna(0)*f[k].fillna(0)
                    for k in ("attack", "defense")]
            left = s["rhs"]-g[:, :-3] @ np.r_[a, -d]
            left -= g[:, -3:] @ np.linalg.solve(g[-3:, -3:], left[-3:])
            rows.append(pd.DataFrame(dict(arm=arm, pos=f.pos, rank=rank, hours=np.diag(g)[:n], extra=left[:n])))
    t = pd.concat(rows).dropna(subset=["pos"])
    t["tier"] = np.where(t["rank"] <= 10, "top 10", np.where(t["rank"] <= 30, "11-30",
                         np.where(t["rank"] <= 90, "31-90", "91+")))
    t = t.groupby(["pos", "tier", "arm"])[["hours", "extra"]].sum()
    return (t.extra/t.hours).unstack().reset_index()


def with_unknowns(r, f, ids, pos, year):
    # A player without a forecast is usually a newcomer. Use the lower quartile, not the average.
    low = r[f.last_seen == year-1].groupby(f.pos).quantile(.25)
    return r.reindex(ids).fillna(pd.Series(pos.map(low), index=ids))


def table(rows):
    return pd.DataFrame([dict(**k, scale=s, value=p, low=l, high=u)
                         for k, (point, (lo, hi)) in rows for s, p, l, u in zip(SIDES, point, lo, hi)])


def run(root):
    out = root/"hockey-evidence/offense"
    out.mkdir(exist_ok=True)
    seasons = evidence(root, range(2019, TARGET))
    study(root, out, seasons, *replay(seasons))


def study(root, out, seasons, histories, forecasts, past):
    jobs = [(root/"hockey-evidence", y, seasons[y]["ids"], seasons[y]["goalies"], forecasts[y][0])
            for y in range(FIRST, TARGET)]
    with ProcessPoolExecutor(3) as pool:
        d = pd.concat(list(pool.map(shifts, jobs)), ignore_index=True)
        ledgers = list(pool.map(archive_games, [(root, y) for y in TESTS]))
    # The per-shift table must add up to the team-game table used by the locked model.
    check = d[SIDES+["G"]].mul(d.hours, axis=0).groupby([d.year, d.side, d.game]).sum()
    np.testing.assert_allclose(check, past.assign(side=np.where(past.home > 0, 0, 1)).groupby(
        ["year", "side", "game"])[SIDES+["G"]].sum(), atol=1e-7)
    plan = pd.concat([planned_matchup(seasons[y], forecasts[y][0], seasons[y-1]["frame"])
                      for y in range(FIRST, TARGET)], ignore_index=True)
    sides = team_sides(root, seasons)
    rows = []
    for target in ["goals", "xg"]:
        for level in ["pooled", "within"]:
            rows.append((dict(fit="shift "+level, target=target), shift_scales(d, target, level, 200)))
        for name, z in [("actual", past), ("planned", plan)]:
            rows.append((dict(fit="game "+name, target=target), game_scales(z, target)))
            rows.append((dict(fit="game to game "+name, target=target), team_deviation(z, sides, target)))
    scales = table(rows)
    scales.to_csv(out/"scales.csv", index=False)
    print(scales.assign(v=[f"{a:.2f} [{b:.2f}, {c:.2f}]" for a, b, c in scales[["value", "low", "high"]].values])
          .pivot(index=["target", "fit"], columns="scale", values="v")[SIDES].to_string())

    fits = {y: dict(locked=calibrate(past[past.year < y]), none=dict.fromkeys(SIDES, 1.),
                    planned=calibrate(plan[plan.year < y]), shift=shift_scales(d[d.year < y]))
            for y in [*TESTS, TARGET]}
    pd.concat({y: pd.DataFrame(v).T for y, v in fits.items()}).rename_axis(["year", "arm"]).to_csv(out/"fits.csv")
    print(pd.DataFrame(fits[TARGET]).round(2).to_string())
    stars = star_lines(seasons, forecasts, fits[TARGET])
    stars.to_csv(out/"stars.csv", index=False)
    print(stars.round(2).to_string())

    results = []
    for label, z in [("planned", plan), ("actual", past)]:
        scores = []
        for y in TESTS:
            before, now = z.year < y, z.year == y
            value = dict(no_players=0*z.G, **{k: offset(z, fits[y][k]) for k in ARMS})
            env = fit_environment(z[before], {k: v[before] for k, v in value.items()})
            scores.append(side_scores(z[now], {k: v[now] for k, v in value.items()}, env))
        checks = [("no_players", k) for k in ARMS]+[("locked", k) for k in ARMS[1:]]+[("none", "shift")]
        results.append(comparisons(pd.concat(scores, ignore_index=True), checks).assign(minutes=label))
    results = pd.concat(results)
    results.to_csv(out/"goals.csv", index=False)
    print(results.round(3).to_string())

    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/war31-votes.csv")
    frames, ballots = {"actual": [], "planned": []}, []
    for y, ice, margin in ledgers:
        f, first = forecasts[y][0], first_model(root, y)
        ratings = {k: rate(f, fits[y][k]) for k in ARMS}
        hours = seasons[y-1]["frame"].groupby("pos").hours.quantile(.75)
        active = f[f.last_seen == y-1]
        for k, r in ratings.items():
            ballots += overlap(active.assign(value=r.reindex(active.index)*active.pos.map(hours)), votes, y, k)
        ballots += overlap(first.assign(value=first.skill_goals, defense=first.defense_rate), votes, y, "first_model")
        war = war23(root, y)
        ratings.update(first_model=first.skill_rate, war23=war)
        # Two diagnostic changes to the uncalibrated ratings, to locate the gap with WAR 2.3.
        ids = pd.Index(np.unique(ice[:, 1].astype(int)))
        pos = pd.concat([f.pos, seasons[y]["frame"].pos])
        pos = pos[~pos.index.duplicated()].reindex(ids)
        filled = with_unknowns(ratings["none"], f, ids, pos, y)
        ratings.update(filled=filled, filled_war_goalies=filled.where(pos != "G", war.reindex(ids)))
        for label, table_ in [("actual", ice), ("planned", planned_ice(ice, margin, seasons[y-1]["frame"]))]:
            frames[label].append(margins(table_, margin, ratings))
    names = ["war23", *ARMS, "first_model", "filled", "filled_war_goalies"]
    t = pd.concat([margin_scores(pd.concat(v), names).assign(minutes=k) for k, v in frames.items()])
    t.to_csv(out/"margins.csv", index=False)
    print(t.round(3).to_string())
    b = pd.DataFrame(ballots)
    b.to_csv(out/"votes.csv", index=False)
    print(b.groupby(["award", "measure", "model"]).hits.sum().unstack().to_string())
    f = forecasts[TARGET][0]
    f = f[f.last_seen == TARGET-1].copy()
    hours = seasons[TARGET-1]["frame"].groupby("pos").hours.quantile(.75)
    for k in ARMS:
        f[k] = rate(f, fits[TARGET][k])*f.pos.map(hours)
        f[k+"_rank"] = f.groupby("pos")[k].rank(ascending=False, method="min")
        f[k+"_overall"] = f[k].rank(ascending=False, method="min")
    f.sort_values("shift", ascending=False).to_csv(out/"talent-2027.csv")


def team_sides(root, seasons):
    # Attacking club and season for each team-game row, in the row order of the evidence.
    out = []
    for y in range(FIRST, TARGET):
        c = np.load(root/f"hockey-evidence/context-{y}.npy")
        _, first = np.unique(c[:, 0], return_index=True)
        out.append(y*1000+np.r_[c[first, 2], c[first, 3]])
    return np.concatenate(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    run(parser.parse_args().root)

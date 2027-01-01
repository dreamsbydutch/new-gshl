"""Locked hockey talent candidate for 2026-27. No earlier WAR, salary or vote enters a fit.

backtest  compare the candidate on completed seasons (ending 2024-26)
freeze    fit once on seasons through 2025-26 and write the forecast with its digest
score     open the 2026-27 games once, using only the frozen file
"""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse
from threadpoolctl import threadpool_limits

from hockey_attribution import attribute, comparisons, skill_features
from hockey_evidence import observe
from hockey_talent import ATTACK, season

HERE = Path(__file__).resolve().parent
TARGET = 2027
FIRST = 2022                    # earliest season with three prior seasons of evidence
MEMORY = .6                     # weight lost per season of age
DEFEND = ["chances", "usage", "pk_role"]   # goals allowed and penalty-kill results are left out
RATES = ["creation", "scoring", "chances"]
COUNTS = ["goals", "ixg", "a1", "a2", "pp_play", "discipline"]
SIDES = ["F_attack", "F_defense", "D_attack", "D_defense"]
EVENTS = "goals ixg a1 a2 drawn committed faced xga allowed".split()
CODE = ["hockey_candidate.py", "hockey_attribution.py", "hockey_talent.py", "hockey_evidence.py"]


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load_season(args):
    # Season evidence plus each player's five-on-five exposure in every team-game.
    folder, year = args
    with threadpool_limits(limits=1):
        people, (ids, gram, rhs, _) = season(folder, year)
        sk, g, _, ice, rows = attribute(folder, year, people)
    frame = pd.concat([sk, g])
    frame["expected"] = frame.allowed+frame.season_goals
    keep = 2*len(sk)
    ice = sparse.hstack([ice[:, :keep], ice[:, keep+3:keep+3+len(g)]], format="csr")
    return dict(year=year, frame=frame, ids=ids, gram=gram, rhs=rhs, ice=ice, rows=rows,
                goalies=g.index)


def luck(seasons, year):
    # Share of goalie results that is not shot noise, from completed seasons only.
    past = pd.concat([seasons[y]["frame"] for y in seasons if y < year])
    past = past[past.pos == "G"]
    return max(0., (past.season_goals.pow(2)-past.allowed).sum()/past.expected.pow(2).sum())


def history(seasons, year):
    # Up to three prior seasons. A player who missed last season keeps earlier evidence.
    past = pd.concat([seasons[y]["frame"].assign(year=y).reset_index()
                      for y in range(max(2019, year-3), year)])
    pool = past.drop_duplicates("id", keep="last").set_index("id")[["name", "pos", "year"]]
    pool = pool.rename(columns={"year": "last_seen"})
    past = past.merge(pool[["pos"]], on=["id", "pos"], validate="many_to_one")
    weight = MEMORY**(year-1-past.year)
    past[RATES] = past[RATES].mul(past.ev, axis=0)
    cols = ["hours", "ev", "gp", "pk", "season_goals", "expected", *RATES, *COUNTS]
    h = past[cols].mul(weight, axis=0).groupby(past.id).sum()
    h[RATES] = h[RATES].div(h.ev.clip(lower=1), axis=0)
    h[COUNTS] = h[COUNTS].div(h.hours+5, axis=0)
    h["usage"] = h.hours*60/h.gp
    h["pk_role"] = h.pk/(3600*h.hours)
    h["ev_share"] = h.ev/h.hours
    v = luck(seasons, year)
    h["saving"] = h.season_goals/h.hours*v*h.expected/(1+v*h.expected)
    return pool.join(h)


def standard(h, fields, year):
    # Center within position on last season's players. Unknown players are neutral.
    sk = h[h.pos != "G"]
    active = sk[sk.last_seen == year-1]
    means = active.groupby("pos")[fields].mean()
    gap = active[fields]-means.loc[active.pos].set_axis(active.index)
    z = (sk[fields]-means.loc[sk.pos].set_axis(sk.index))/gap.std().clip(lower=1e-6)
    return z.clip(-4, 4)


def train(seasons, histories, year):
    # Credit players for later five-on-five goals given the ten skaters on the ice.
    size = len(ATTACK)+len(DEFEND)+3
    gram, rhs = np.zeros((size, size)), np.zeros(size)
    for y in range(2020, year):
        s, h = seasons[y], histories[y]
        a = standard(h, ATTACK, y).reindex(s["ids"], fill_value=0)
        d = standard(h, DEFEND, y).reindex(s["ids"], fill_value=0)
        x = sparse.block_diag([a.values, -d.values, np.eye(3)]).toarray()
        gram += x.T @ s["gram"] @ x
        rhs += x.T @ s["rhs"]
    penalty = np.full(size, 1000.*(year-2020))
    penalty[-3:] = 1
    return np.linalg.solve(gram+np.diag(penalty), rhs)


def forecast(seasons, histories, year):
    h = histories[year]
    coef = train(seasons, histories, year)
    f = h[["name", "pos", "last_seen", "hours", "ev_share", "pp_play", "discipline", "saving"]].copy()
    k = len(ATTACK)
    f["attack"] = standard(h, ATTACK, year) @ coef[:k]
    f["defense"] = standard(h, DEFEND, year) @ coef[k:-3]
    f.loc[f.pos == "G", ["attack", "defense", "pp_play", "discipline"]] = 0
    f.loc[f.pos != "G", "saving"] = 0
    return f, coef


def matchup(s, f):
    # Expected contribution of each group to five-on-five goals, one row per attacking side.
    n = len(s["ids"])
    z = s["rows"].copy()
    for pos in "FD":
        p = f[f.pos == pos]
        z[pos+"_attack"] = s["ice"][:, :n] @ p.attack.reindex(s["ids"], fill_value=0).values
        z[pos+"_defense"] = -(s["ice"][:, n:2*n] @ p.defense.reindex(s["ids"], fill_value=0).values)
    z["G"] = -(s["ice"][:, 2*n:] @ f.saving.reindex(s["goalies"], fill_value=0).values)
    return z


def calibrate(past):
    # Separate attack and defense scales for forwards and defensemen. Goalies stay fixed.
    fields = ["hours", "home", *SIDES]
    if past.year.nunique() < 2:
        raise ValueError("Need two forecast seasons")
    coef = np.linalg.lstsq(past[fields], past.goals-past.G, rcond=None)[0]
    return dict(zip(SIDES, coef[2:]))


def rate(f, slopes):
    # Goals per hour of total ice relative to an average player at the position.
    five = sum(f[k].mul(f.pos.map({p: slopes[p+"_"+k] for p in "FD"}), fill_value=0)
               for k in ["attack", "defense"])
    return (five*f.ev_share+f.pp_play+f.discipline).where(f.pos != "G", f.saving)


def offset(z, slopes):
    return z.G+sum(z[k]*slopes[k] for k in SIDES)


def environment(past, value, target):
    # League scoring and home ice are refitted the same way for every model.
    return np.linalg.lstsq(past[["hours", "home"]], past[target]-value, rcond=None)[0]


def read_games(args):
    """Player ice time and goalie-in-net goal margin per eligible game, with a digest check."""
    path, audit_path, year = args
    audit = json.loads(audit_path.read_bytes())
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != audit["outputGzipSha256"] or audit["year"] != year:
        raise ValueError("Unverified game archive")
    text, decoder, i = gzip.decompress(raw).decode(), json.JSONDecoder(), 0
    people, totals, shifts, context = {}, defaultdict(Counter), [], []
    events = defaultdict(Counter)
    ice, margin, seen = [], [], set()
    while text[i] != "]":
        g, i = decoder.raw_decode(text, i+1)
        if g["gameId"] in seen or g["gameId"]//10000 != (year-1)*100+2:
            raise ValueError("Unexpected game")
        seen.add(g["gameId"])
        observe(g, people, totals, shifts, context)
        if not g["eligible"]:
            continue
        for p in g["penalties"]:
            for k in ("drawn", "committed"):
                if p[k]:
                    events[p[k]][k] += min(5, p["minutes"])
        diff = 0
        for s in sorted(g["shots"], key=lambda s: (s["period"], s["second"], s["eventId"])):
            goal = int(s["kind"] == "GOAL")
            events[s["shooter"]]["ixg"] += s["xg"]
            events[s["shooter"]]["goals"] += goal
            if s["goalie"]:
                events[s["goalie"]]["faced"] += 1
                events[s["goalie"]]["xga"] += s["xg"]
                events[s["goalie"]]["allowed"] += goal
                diff += goal if s["home"] else -goal
        margin.append([g["gameId"], diff])
        ice.extend([g["gameId"], p["id"], p["seconds"] if p["team"] == g["homeTeam"] else -p["seconds"]]
                   for p in g["players"] if p["seconds"] > 0)
    if len(seen) != audit["expectedGames"] or len(margin) != audit["eligible"]:
        raise ValueError("Game coverage mismatch")
    for player, (first, second) in audit.get("assists", {}).items():
        events[int(player)].update(a1=first, a2=second)
    rows = []
    for pid, name in sorted(people.items()):
        t = totals[pid]
        rows.append(dict(year=year, id=pid, name=name, pos=max("FDG", key=lambda k: t[k]),
                         **{k: events[pid].get(k, 0) for k in EVENTS},
                         **{k: t[k] for k in "gp time pp pk ppx pkx ppg pkg".split()}))
    return rows, np.asarray(shifts), np.asarray(context, dtype=np.int64), np.asarray(ice), np.asarray(margin)


def archive_games(args):
    # Replay completed seasons through the same reader used for the new season.
    root, year = args
    out = root/"hockey-evidence/candidate"/f"games-{year}.npz"
    if not out.exists():
        base = root/"expanded-joint-2018-anchor-20261025-v1/prepared"
        rows, shifts, context, ice, margin = read_games(
            (base/f"stints-{year}.json.gz", base/f"stints-{year}-audit.json", year))
        folder = root/"hockey-evidence"
        known = json.loads((folder/f"{year}.json").read_bytes())
        same = pd.DataFrame(rows).drop(columns=["a1", "a2"])
        pd.testing.assert_frame_equal(same, pd.DataFrame(known)[same.columns], check_dtype=False,
                                      rtol=0, atol=1e-9)
        np.testing.assert_array_equal(shifts, np.load(folder/f"{year}.npy"))
        np.testing.assert_array_equal(context, np.load(folder/f"context-{year}.npy"))
        np.savez_compressed(out, ice=ice, margin=margin)
    with np.load(out) as z:
        return year, z["ice"], z["margin"]


def margins(ice, margin, ratings):
    # Total rating times actual ice time, home minus visitors. Unknown players count as zero.
    games = pd.DataFrame(margin, columns=["game", "actual"])
    where = pd.Index(games.game).get_indexer(ice[:, 0].astype(int))
    if (where < 0).any():
        raise ValueError("Ice time without a game")
    for name, r in ratings.items():
        value = r.reindex(ice[:, 1].astype(int)).fillna(0).to_numpy()*ice[:, 2]/3600
        games[name] = np.bincount(where, weights=value, minlength=len(games))
    return games


def margin_scores(games, names, draws=2000):
    # Correlation needs no scale, so ratings with different zero points can be compared.
    rng = np.random.default_rng(927)
    y = games.actual.to_numpy(float)
    x = games[names].to_numpy(float)
    pick = rng.integers(len(y), size=(draws, len(y)))
    def corr(a, b):
        a, b = a-a.mean(axis=-1, keepdims=True), b-b.mean(axis=-1, keepdims=True)
        return (a*b).sum(-1)/np.sqrt((a*a).sum(-1)*(b*b).sum(-1))
    point = np.array([corr(x[:, j], y) for j in range(len(names))])
    boot = np.stack([corr(x[pick, j], y[pick]) for j in range(len(names))])
    rows = []
    for j, k in enumerate(names):
        gap = boot[0]-boot[j]
        rows.append(dict(model=k, games=len(y), r=point[j], low=np.percentile(boot[j], 2.5),
                         high=np.percentile(boot[j], 97.5), behind=point[0]-point[j],
                         behind_low=np.percentile(gap, 2.5), behind_high=np.percentile(gap, 97.5)))
    return pd.DataFrame(rows)


def first_model(root, year):
    # Comparison only. The first independent forecast.
    return pd.read_csv(root/"hockey-evidence/skills.csv").query("year==@year").set_index("id")


def war23(root, year):
    # Comparison only. Preseason WAR 2.3, read when a completed forecast is scored.
    prior = json.loads((root/f"war-direct/verified/hybrid-fits/prior-{year}.json").read_bytes())
    return pd.DataFrame(prior["rows"]).set_index("id").live.astype(float)


def evidence(root, years):
    folder = root/"hockey-evidence"
    with ProcessPoolExecutor(4) as pool:
        seasons = {s["year"]: s for s in pool.map(load_season, [(folder, y) for y in years])}
    return seasons


def replay(seasons):
    # Every forecast uses only seasons that ended before it.
    last = max(seasons)
    histories = {y: history({k: v for k, v in seasons.items() if k < y}, y) for y in range(2020, last+2)}
    forecasts = {y: forecast(seasons, histories, y) for y in range(FIRST, last+2)}
    past = pd.concat([matchup(seasons[y], forecasts[y][0]) for y in range(FIRST, last+1)],
                     ignore_index=True)
    return histories, forecasts, past


def first_value(s, first):
    # Unit-slope value of the first model. It expects three context columns after the skaters.
    n = 2*len(s["ids"])
    ice = sparse.hstack([s["ice"][:, :n], sparse.csr_matrix((s["ice"].shape[0], 3)), s["ice"][:, n:]],
                        format="csr")
    f = s["frame"]
    z = skill_features((f[f.pos != "G"], f[f.pos == "G"], None, ice, s["rows"]), first)
    return z[[*SIDES, "G"]].sum(axis=1)


def values(root, seasons, past):
    first = pd.concat([first_value(seasons[y], first_model(root, y))
                       for y in sorted(seasons) if y >= FIRST], ignore_index=True)
    if len(first) != len(past):
        raise ValueError("Misaligned games")
    return first


def side_scores(rows, value, fits):
    # Two rows per game. Each model has its own fitted scoring level and home ice.
    out = []
    for target in ["goals", "xg"]:
        o = rows[["year", "game"]].assign(target=target, actual=rows[target])
        for name in value:
            a, b = fits[target][name]
            o[name] = a*rows.hours+b*rows.home+value[name]
        out.append(o)
    return pd.concat(out, ignore_index=True)


def fit_environment(past, value):
    return {t: {k: environment(past, v, t).tolist() for k, v in value.items()} for t in ["goals", "xg"]}


def five_on_five(past, first, years):
    # Same-scale comparison of the locked candidate, the first model and no player information.
    scores = []
    for year in years:
        before, now = past.year < year, past.year == year
        value = dict(no_players=0*first, first_model=first, candidate=offset(past, calibrate(past[before])))
        fits = fit_environment(past[before], {k: v[before] for k, v in value.items()})
        scores.append(side_scores(past[now], {k: v[now] for k, v in value.items()}, fits))
    return pd.concat(scores, ignore_index=True)


CHECKS = [("no_players", "candidate"), ("first_model", "candidate"), ("no_players", "first_model")]


def goalie_errors(seasons, histories, years):
    rows = []
    for y in years:
        now = seasons[y]["frame"]
        now = now[(now.pos == "G") & (now.hours >= 10)]
        h = histories[y].query("pos=='G' and hours>=10")
        g = h[["season_goals", "hours", "saving"]].join(now[["season_goals", "hours"]], rsuffix="_now",
                                                        how="inner")
        actual = g.season_goals_now/g.hours_now
        for name, value in [("average", 0), ("raw", g.season_goals/g.hours), ("adjusted", g.saving)]:
            rows.append(dict(year=y, model=name, n=len(g), hours=g.hours_now.sum(),
                             loss=((actual-value)**2*g.hours_now).sum()))
    return pd.DataFrame(rows)


def backtest(root):
    out = root/"hockey-evidence/candidate"
    out.mkdir(exist_ok=True)
    seasons = evidence(root, range(2019, TARGET))
    histories, forecasts, past = replay(seasons)
    years = range(2024, TARGET)
    scores = five_on_five(past, values(root, seasons, past), years)
    table = comparisons(scores, CHECKS)
    table.to_csv(out/"backtest-5v5.csv", index=False)
    print(table.round(3).to_string())
    # How large a gain can one partial season show? Resample 641 whole games.
    rng = np.random.default_rng(641)
    for target, sample in scores.groupby("target"):
        loss = sample[["no_players", "first_model", "candidate"]].sub(sample.actual, axis=0).pow(2)
        loss = loss.groupby([sample.year, sample.game]).mean().to_numpy()
        draw = loss[rng.integers(len(loss), size=(2000, 641))].mean(axis=1)
        for j, k in enumerate(["no_players", "first_model"]):
            gain = 100*(1-np.sqrt(draw[:, 2]/draw[:, j]))
            print("641 games", target, "candidate vs", k, np.percentile(gain, [2.5, 50, 97.5]).round(2),
                  "positive", (gain > 0).mean().round(2))
    with ProcessPoolExecutor(3) as pool:
        ledgers = list(pool.map(archive_games, [(root, y) for y in years]))
    frames = []
    for y, ice, margin in ledgers:
        slopes = calibrate(past[past.year < y])
        frames.append(margins(ice, margin, dict(candidate=rate(forecasts[y][0], slopes),
                                                first_model=first_model(root, y).skill_rate,
                                                war23=war23(root, y))).assign(year=y))
    games = pd.concat(frames)
    for label, g in [*games.groupby("year"), ("all", games)]:
        t = margin_scores(g, ["candidate", "first_model", "war23"])
        print(label, t.round(3).to_string())
    margin_scores(games, ["candidate", "first_model", "war23"]).to_csv(out/"backtest-margin.csv", index=False)
    ahead = [t.r[0] > t.r[2] for t in (margin_scores(games.iloc[rng.integers(len(games), size=641)],
             ["candidate", "first_model", "war23"], draws=2) for _ in range(1000))]
    print("641 games margin, candidate ahead of WAR 2.3", np.mean(ahead))
    goalies = goalie_errors(seasons, histories, range(FIRST, TARGET))
    goalies.to_csv(out/"backtest-goalies.csv", index=False)
    print(np.sqrt(goalies.groupby("model").loss.sum()/goalies.groupby("model").hours.sum()))
    print(pd.DataFrame({y: calibrate(past[past.year < y]) for y in range(2024, TARGET+1)}).round(3))


# Written before any 2026-27 result was opened. Each rule is judged once.
RULES = {
    "chances": "Candidate beats no player information on five-on-five xG, with its 95% interval above zero",
    "goals": "Candidate beats no player information on five-on-five goals",
    "upgrade": "Candidate beats the first independent model on five-on-five goals",
    "overall": "Candidate correlates with full-game goal margin at least as well as preseason WAR 2.3",
    "goalies": "Luck-adjusted goalie rates have less error than raw goalie rates",
}


def freeze(root):
    out = root/"hockey-evidence/candidate"
    if any((out/f"{TARGET}.{k}").exists() for k in ("json", "npy")) or (out/"score.json").exists():
        raise ValueError("The new season is already open")
    seasons = evidence(root, range(2019, TARGET))
    histories, forecasts, past = replay(seasons)
    f, coef = forecasts[TARGET]
    slopes = calibrate(past)
    first = values(root, seasons, past)
    value = dict(no_players=0*first, first_model=first, candidate=offset(past, slopes))
    f["rate"] = rate(f, slopes)
    f = f.join(histories[TARGET][["season_goals", "hours"]].add_prefix("past_"))
    hours = seasons[TARGET-1]["frame"].groupby("pos").hours.quantile(.75)
    inputs = [root/"hockey-evidence"/k for y in range(2019, TARGET)
              for k in (f"{y}.json", f"{y}.npy", f"context-{y}.npy")]
    inputs += [root/"hockey-evidence/skills.csv", root/f"war-direct/verified/hybrid-fits/prior-{TARGET}.json"]
    locked = dict(
        target=TARGET, frozenAt=datetime.now(timezone.utc).isoformat(timespec="seconds"), rules=RULES,
        attack=dict(zip(ATTACK, coef)), defense=dict(zip(DEFEND, coef[len(ATTACK):])),
        slopes=slopes, luck=luck(seasons, TARGET), environment=fit_environment(past, value),
        hours=hours.to_dict(), code={k: digest(HERE/k) for k in CODE},
        inputs={p.relative_to(root).as_posix(): digest(p) for p in inputs},
        players=json.loads(f.reset_index().to_json(orient="records", double_precision=15)))
    with (out/"locked.json").open("x", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(locked, indent=1, allow_nan=False))
    # Standard workload keeps this a talent ranking. Players who missed 2025-26 are listed apart.
    f["goals"] = f.rate*f.pos.map(hours)
    active = f.last_seen == TARGET-1
    f["position_rank"] = f[active].groupby("pos").goals.rank(ascending=False, method="min")
    f["overall_rank"] = f[active].goals.rank(ascending=False, method="min")
    f["defense_rank"] = f[active & (f.pos != "G")].groupby("pos").defense.rank(ascending=False, method="min")
    f.sort_values("goals", ascending=False).to_csv(out/"talent-2027.csv")
    print("frozen", locked["frozenAt"], digest(out/"locked.json"))


def score(root, digest_expected, archive):
    out = root/"hockey-evidence/candidate"
    if (out/"score.json").exists():
        raise ValueError("The 2026-27 games have already been scored")
    if digest(out/"locked.json") != digest_expected:
        raise ValueError("The locked candidate changed")
    locked = json.loads((out/"locked.json").read_bytes())
    if any(digest(HERE/k) != v for k, v in locked["code"].items()):
        raise ValueError("Model code changed after the freeze")
    if any(digest(root/k) != v for k, v in locked["inputs"].items()):
        raise ValueError("Evidence changed after the freeze")
    rows, shifts, context, ice, margin = read_games(
        (archive/f"stints-{TARGET}.json.gz", archive/f"stints-{TARGET}-audit.json", TARGET))
    np.save(out/f"{TARGET}.npy", shifts)
    np.save(out/f"context-{TARGET}.npy", context)
    (out/f"{TARGET}.json").write_text(json.dumps(rows))
    now = load_season((out, TARGET))
    f = pd.DataFrame(locked["players"]).set_index("id")
    first = first_model(root, TARGET)
    z = matchup(now, f)
    value = dict(no_players=0*z.G, first_model=first_value(now, first), candidate=offset(z, locked["slopes"]))
    sides = comparisons(side_scores(z, value, locked["environment"]), CHECKS)
    games = margins(ice, margin, dict(candidate=f.rate, first_model=first.skill_rate,
                                       war23=war23(root, TARGET)))
    overall = margin_scores(games, ["candidate", "first_model", "war23"])
    g = now["frame"].query("pos=='G'")[["season_goals", "hours"]].join(
        f[["past_season_goals", "past_hours", "saving"]], how="inner").query("hours>=5 and past_hours>=10")
    errors = {k: float(np.sqrt(((g.season_goals/g.hours-v)**2*g.hours).sum()/g.hours.sum()))
              for k, v in dict(average=0, raw=g.past_season_goals/g.past_hours, adjusted=g.saving).items()}
    gain = sides.set_index(["target", "control", "trial"])
    r = overall.set_index("model").r
    verdict = dict(
        chances=gain.low["xg", "no_players", "candidate"] > 0,
        goals=gain.gain["goals", "no_players", "candidate"] > 0,
        upgrade=gain.gain["goals", "first_model", "candidate"] > 0,
        overall=r.candidate >= r.war23, goalies=errors["adjusted"] < errors["raw"])
    # Descriptive only. Does the locked defense rating match chance prevention this season?
    sk = now["frame"].query("pos!='G' and ev>=5").join(f[["defense"]].add_prefix("locked_"))
    sk = sk.join(first[["defense_rate"]]).dropna(subset=["relative_xg", "locked_defense", "defense_rate"])
    players = [dict(pos=pos, n=len(q), outcome=k, candidate=q.locked_defense.corr(q[k], method="spearman"),
                    first_model=q.defense_rate.corr(q[k], method="spearman"))
               for pos, q in sk.groupby("pos") for k in ("relative_xg", "relative_goals")]
    seen = np.abs(ice[:, 2])
    result = dict(
        scoredAt=datetime.now(timezone.utc).isoformat(timespec="seconds"), locked=digest_expected,
        archive=json.loads((archive/f"stints-{TARGET}-audit.json").read_bytes())["outputGzipSha256"],
        games=len(margin), iceTimeWithForecast=float(seen[np.isin(ice[:, 1], f.index)].sum()/seen.sum()),
        verdict={k: bool(v) for k, v in verdict.items()}, sides=sides.to_dict("records"),
        overall=overall.to_dict("records"), goalies=dict(n=len(g), **errors), defense=players)
    with (out/"score.json").open("x", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(result, indent=1))
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("step", choices=["backtest", "freeze", "score"])
    parser.add_argument("--locked", help="SHA-256 printed by freeze")
    parser.add_argument("--archive", type=Path, help="Folder from export-hockey-season")
    args = parser.parse_args()
    if args.step == "score":
        if not args.locked or not args.archive:
            parser.error("score needs --locked and --archive")
        score(args.root, args.locked, args.archive)
    else:
        (backtest if args.step == "backtest" else freeze)(args.root)

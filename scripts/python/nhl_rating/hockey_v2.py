"""Hockey talent, version 2. Built and judged on NHL results only, never on an earlier rating.

Changes from the locked candidate: no game-level calibration, a learned starting point for
newcomers, special-teams value learned from later power plays, and a goalie forecast with
longer memory and workload.
The rating to beat is the role baseline in hockey_role.py: a player's line and club, nothing else.
Every comparison uses minutes expected before the game.

backtest  compare versions on completed seasons (ending 2022-26)
freeze    fit once on seasons through 2025-26 and write the forecast with its digest
score     test the frozen file once, on games from December 31, 2026 onward
"""
import argparse
import gzip
import json
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse

from hockey_attribution import comparisons
from hockey_candidate import (DEFEND, HERE, MEMORY, TARGET, archive_games, digest, environment, evidence,
                              history, load_season, margin_scores, margins, read_games, side_scores,
                              standard)
from hockey_candidate_votes import overlap
from hockey_defense import group_ids
from hockey_offense import expected_minutes, planned_ice, usual_minutes
from hockey_role import (ROLE_ATTACK, ROLE_DEFENSE, club_strength, clubs, line_study, past_roles,
                         season_roles)
from hockey_talent import ATTACK

WARMUP = 2021                  # first forecast; only sets scoring level and home ice for later tests
TESTS = range(2022, TARGET)
GOALIE_FIRST = 2017            # goalie records reach back two seasons further than skater shifts
GOALIE_MEMORY = .8
NOISE = 2.7                    # goals per hour, so shot luck has this variance per goalie hour
POWER_PRIOR = 700.             # hours. Power-play noise of 7 goals per hour over a spread of 0.1
POWER = [*ATTACK, "pp_share"]
PARTS = ["F_attack", "F_defense", "D_attack", "D_defense", "G"]
START = 20261231               # earlier 2026-27 games were already used to test the first candidate
ENOUGH = 600                   # games needed before the frozen forecast may be scored
CODE = [f"hockey_{k}.py" for k in ("v2", "role", "offense", "defense", "candidate", "candidate_votes",
                                   "attribution", "talent", "evidence", "defense_events")]
RULES = dict(
    chances="Version 2 beats no player information on five-on-five xG, with its 95% interval above zero",
    goals="Version 2 beats no player information on five-on-five goals",
    baseline="Version 2 beats the role baseline on five-on-five goals",
    margin="Version 2 correlates with full-game goal margin better than the role baseline",
    goalies="Version 2 goalie rates have less error than league average")
CHECKS = [("no_players", "club"), ("no_players", "role"), ("no_players", "version2"), ("club", "role"),
          ("club", "version2"), ("role", "version2")]


FIELDS = {"own": (ATTACK, DEFEND), "role": (ROLE_ATTACK, ROLE_DEFENSE),
          "both": (ATTACK+ROLE_ATTACK, DEFEND+ROLE_DEFENSE)}


def past_evidence(seasons, roles, year):
    h = history({y: s for y, s in seasons.items() if y < year}, year)
    past = pd.concat([seasons[y]["frame"][["time", "pp", "pk"]].mul(MEMORY**(year-1-y))
                      for y in range(max(2019, year-3), year)]).groupby(level=0).sum()
    h["pp_share"], h["pk_share"] = past.pp/past.time, past.pk/past.time
    return h.join(past_roles(roles, year, MEMORY))


def inputs(h, year, ids, pos, learn, use="own"):
    # Attack and defense inputs for everyone in a season, including players never seen before.
    a, d = (standard(h, k, year).reindex(ids, fill_value=0) for k in FIELDS[use])
    if learn:
        new = pd.Series(~ids.isin(h.index), index=ids).astype(float)
        for p in "FD":
            a["new_"+p] = d["new_"+p] = new.where(pos == p, 0)
    return a, d


def train(seasons, histories, year, learn, use="own"):
    # Credit for later five-on-five goals, shift by shift, with all ten skaters accounted for.
    gram = rhs = 0
    for y in range(2020, year):
        s = seasons[y]
        a, d = inputs(histories[y], y, s["ids"], s["frame"].pos.reindex(s["ids"]), learn, use)
        x = sparse.block_diag([a.values, -d.values, np.eye(3)]).toarray()
        gram = gram+x.T @ s["gram"] @ x
        rhs = rhs+x.T @ s["rhs"]
    penalty = np.array([100. if "new" in k else 1000. for k in [*a, *d]]+[1/(year-2020)]*3)*(year-2020)
    coef = np.linalg.solve(gram+np.diag(penalty), rhs)
    return pd.Series(coef[:a.shape[1]], index=a.columns), pd.Series(coef[a.shape[1]:-3], index=d.columns)


def special_fit(folder, seasons, histories, year):
    # The same question at five on four: whose presence predicts later power-play goals?
    gram = rhs = 0
    for y in range(2020, year):
        pk = np.load(folder/f"defense/pk-{y}.npy")
        ids, h = seasons[y]["ids"], histories[y]
        shooters, killers = group_ids(pk[:, 7:12], ids), group_ids(pk[:, 3:7], ids)
        blue = (seasons[y]["frame"].pos.reindex(ids) == "D").to_numpy(float)
        x = np.column_stack([shooters @ standard(h, POWER, y).reindex(ids, fill_value=0).values,
                             -(killers @ standard(h, DEFEND, y).reindex(ids, fill_value=0).values),
                             shooters @ blue, killers @ blue, pk[:, 16], np.ones(len(pk))])
        hours = pk[:, 13]/3600
        gram = gram+x.T @ (x*hours[:, None])
        rhs = rhs+x.T @ pk[:, 15]
    k = len(POWER)+len(DEFEND)
    coef = np.linalg.solve(gram+np.diag([POWER_PRIOR]*k+[1.]*4), rhs)
    return pd.Series(coef[:len(POWER)], index=POWER), pd.Series(coef[len(POWER):k], index=DEFEND)


def goalie_seasons(root):
    # Two extra seasons of goalie records from the same audited archive and shot model.
    out = root/"hockey-evidence/v2/goalies.json"
    if not out.exists():
        out.parent.mkdir(exist_ok=True)
        base, rows = root/"expanded-joint-2018-anchor-20261025-v1/prepared", []
        for y in range(GOALIE_FIRST, 2019):
            found = read_games((base/f"stints-{y}.json.gz", base/f"stints-{y}-audit.json", y))[0]
            rows += [{k: r[k] for k in ("year", "id", "xga", "allowed", "time")} for r in found if r["pos"] == "G"]
        out.write_text(json.dumps(rows))
    g = pd.DataFrame(json.loads(out.read_text()))
    # Match each season's expected goals to its actual total, as the later seasons do.
    g["expected"] = g.xga*g.groupby("year").allowed.transform("sum")/g.groupby("year").xga.transform("sum")
    g["season_goals"], g["hours"] = g.expected-g.allowed, g.time/3600
    return {y: q.set_index("id") for y, q in g.groupby("year")}


def goalie_records(root, seasons):
    records = goalie_seasons(root)
    for y, s in seasons.items():
        records[y] = s["frame"].query("pos=='G' and hours>0")
    columns = ["season_goals", "expected", "allowed", "hours"]
    # Workload is a goalie's share of an average club's net.
    return {y: g[columns].assign(workload=g.hours/(g.hours.sum()/(30 if y < 2018 else 31 if y < 2022 else 32)))
            for y, g in records.items()}


def goalie_inputs(records, year, ids):
    past = [records[y] for y in range(GOALIE_FIRST, year)]
    h = pd.concat([g.mul(GOALIE_MEMORY**(len(past)-1-i)) for i, g in enumerate(past)]).groupby(level=0).sum()
    every = pd.concat(past)
    # Spread between goalies beyond shot luck, estimated from completed seasons.
    v = max(0., (every.season_goals.pow(2)-every.allowed).sum()/every.expected.pow(2).sum())
    x = pd.DataFrame(index=ids)
    x["saved"] = (h.season_goals/h.hours*v*h.expected/(1+v*h.expected)).reindex(ids).fillna(0)
    x["workload"] = records[year-1].workload.reindex(ids).fillna(0)
    x["new"] = (~ids.isin(h.index)).astype(float)
    x["level"] = 1.
    return x


def goalie_fit(records, year):
    # Start from the luck-adjusted record. Learn how far workload and inexperience move it.
    x = [goalie_inputs(records, y, records[y].index) for y in range(GOALIE_FIRST+1, year)]
    now = pd.concat([records[y] for y in range(GOALIE_FIRST+1, year)])
    x, w = pd.concat(x).to_numpy(), now.hours.to_numpy()
    y = (now.season_goals/now.hours).to_numpy()-x[:, 0]
    # Prior spreads: half the record's weight, and a tenth of a goal per hour for the rest.
    penalty = NOISE/np.array([.5, .1, .1, .1])**2
    coef = np.linalg.solve(x.T @ (x*w[:, None])+np.diag(penalty), x.T @ (w*y))
    return pd.Series(coef+[1, 0, 0, 0], index=["saved", "workload", "new", "level"])


def forecast(e, year, who=None, newcomers=True, special=True, goalies=True, use="own"):
    """Ratings for every player with evidence, plus anyone in `who` (id to position)."""
    seasons, h = e["seasons"], e["histories"][year]
    pos = h.pos if who is None else pd.concat([h.pos, who[~who.index.isin(h.index)]])
    f = h.reindex(pos.index)[["name", "last_seen", "hours", "ev_share", "pp_share", "pk_share", "pp_play",
                              "discipline"]].assign(pos=pos)
    a, d = inputs(h, year, f.index, pos, newcomers, use)
    fit = dict(zip(["attack", "defense"], train(seasons, e["histories"], year, newcomers, use)))
    f["attack"], f["defense"] = a @ fit["attack"], d @ fit["defense"]
    f["ev_share"] = f.ev_share.fillna(f.groupby("pos").ev_share.transform("mean"))
    f = f.fillna(dict(pp_play=0, discipline=0, pp_share=0, pk_share=0))
    if special:
        fit["power"], fit["kill"] = special_fit(e["folder"], seasons, e["histories"], year)
        f["power"] = f.pp_share*(standard(h, POWER, year).reindex(f.index, fill_value=0) @ fit["power"])
        f["kill"] = f.pk_share*(standard(h, DEFEND, year).reindex(f.index, fill_value=0) @ fit["kill"])
    else:
        f["power"], f["kill"] = f.pp_play, 0.
    g = pos == "G"
    f["saving"] = 0.
    if goalies:
        fit["goalie"] = goalie_fit(e["goalies"], year)
        f.loc[g, "saving"] = goalie_inputs(e["goalies"], year, f.index[g]) @ fit["goalie"]
    else:
        f.loc[g, "saving"] = h.saving.reindex(f.index[g]).fillna(0)
    f.loc[g, ["attack", "defense", "power", "kill", "discipline"]] = 0
    f["rate"] = (f.ev_share*(f.attack+f.defense)+f.power+f.kill+f.discipline).where(~g, f.saving)
    return f.drop(columns="pp_play"), fit


def collect(root, seasons):
    folder = root/"hockey-evidence"
    roles = {y: season_roles(s, clubs(folder, y)) for y, s in seasons.items()}
    return dict(folder=folder, seasons=seasons, goalies=goalie_records(root, seasons), roles=roles,
                histories={y: past_evidence(seasons, roles, y) for y in range(2020, max(seasons)+2)})


def plan(s, last):
    # Expected five-on-five exposure for one season. It does not depend on any rating.
    n, ids = len(s["ids"]), s["ids"]
    own = expected_minutes(s["ice"][:, :n].toarray(), s["rows"].game.to_numpy(), usual_minutes(
        last[last.pos != "G"], ids, s["frame"].pos.reindex(ids).to_numpy(), "ev"))
    nets = s["ice"][:, 2*n:].toarray()
    starter = np.zeros_like(nets)
    starter[np.arange(len(nets)), nets.argmax(axis=1)] = nets.sum(axis=1)
    return own, starter


def sides(s, planned, f):
    own, starter = planned
    r = f.reindex(s["ids"])
    against = np.vstack(np.split(own, 2)[::-1])
    z = s["rows"].copy()
    for p in "FD":
        z[p+"_attack"] = own @ r.attack.where(r.pos == p, 0).to_numpy()
        z[p+"_defense"] = -(against @ r.defense.where(r.pos == p, 0).to_numpy())
    z["G"] = -(starter @ f.saving.reindex(s["goalies"]).to_numpy())
    if z.isna().any().any():
        raise ValueError("A player has no rating")
    return z


def club_record(strength, now, hours):
    # Yardstick outside the player ratings: what each club did at five-on-five last season.
    us, them = np.r_[now[:, 0], now[:, 1]], np.r_[now[:, 1], now[:, 0]]
    side = pd.Series(us).map(strength.club_scoring).fillna(0)-pd.Series(them).map(strength.club_prevention).fillna(0)
    return side.to_numpy()*np.asarray(hours)


def settings(past, club, value):
    # Scoring level, home ice and the club slope, fitted the same way for every version.
    out = {}
    for target in ["goals", "xg"]:
        slope = np.linalg.lstsq(np.column_stack([past.hours, past.home, club]), past[target], rcond=None)[0][2]
        totals = dict(no_players=0*past.hours, club=slope*club, **value)
        out[target] = dict(slope=float(slope),
                           fits={k: environment(past, v, target).tolist() for k, v in totals.items()})
    return out


def compare(now, club, value, fitted):
    out = []
    for target, q in fitted.items():
        totals = dict(no_players=0*now.hours, club=pd.Series(q["slope"]*club, index=now.index), **value)
        s = side_scores(now, totals, dict(goals=q["fits"], xg=q["fits"]))
        out.append(s[s.target == target])
    return pd.concat(out, ignore_index=True)


OFF = dict(newcomers=False, special=False, goalies=False)
VERSIONS = {"previous": OFF, **{k: {**OFF, k: True} for k in OFF}, "version2": dict.fromkeys(OFF, True)}
# The role baseline shares version 2's goalies and special teams, so only skaters differ.
VERSIONS.update(role=dict(use="role"), both=dict(use="both"))


def goalie_errors(seasons, forecasts):
    rows = []
    for y in TESTS:
        now = seasons[y]["frame"].query("pos=='G' and hours>0")
        actual = now.season_goals/now.hours
        for k, value in [("average", 0*actual), *((v, forecasts[y, v].saving.reindex(now.index))
                                                   for v in ("previous", "version2"))]:
            c = np.cov(value, actual, aweights=now.hours) if k != "average" else np.zeros((2, 2))
            rows.append(dict(year=y, model=k, n=len(now), hours=now.hours.sum(), cov=c[0, 1], var=c[0, 0],
                             loss=((actual-value)**2*now.hours).sum()))
    return pd.DataFrame(rows)


def past_club(e, year):
    s = e["seasons"]
    strength = club_strength(s[year-1]["rows"], clubs(e["folder"], year-1))
    return club_record(strength, clubs(e["folder"], year), s[year]["rows"].hours)


def study(root, seasons):
    folder, out = root/"hockey-evidence", root/"hockey-evidence/v2"
    out.mkdir(exist_ok=True)
    e = collect(root, seasons)
    years, names = range(WARMUP, TARGET), list(VERSIONS)
    with ProcessPoolExecutor(3) as pool:
        ledgers = {y: (ice, margin) for y, ice, margin in pool.map(archive_games, [(root, y) for y in TESTS])}
    who = {}
    for y in years:
        # Everyone who dressed, with the position listed that season.
        who[y] = seasons[y]["frame"].pos
        if y in ledgers:
            seen = np.unique(ledgers[y][0][:, 1].astype(int))
            who[y] = pd.concat([who[y], pd.Series("F", index=seen[~np.isin(seen, who[y].index)])])
    forecasts = {(y, k): forecast(e, y, who[y], **flags)[0] for y in years for k, flags in VERSIONS.items()}
    planned = {y: plan(seasons[y], seasons[y-1]["frame"]) for y in years}
    rows = {k: pd.concat([sides(seasons[y], planned[y], forecasts[y, k]) for y in years], ignore_index=True)
            for k in names}
    club = {y: past_club(e, y) for y in years}
    scores = []
    for y in TESTS:
        # Walk forward. Everything fitted comes from earlier seasons.
        base, every = rows[names[0]], np.concatenate(list(club.values()))
        before, now = (base.year < y).to_numpy(), (base.year == y).to_numpy()
        total = {k: rows[k][PARTS].sum(axis=1) for k in names}
        fitted = settings(base[before], every[before], {k: v[before] for k, v in total.items()})
        scores.append(compare(base[now], every[now], {k: v[now] for k, v in total.items()}, fitted))
    result = comparisons(pd.concat(scores, ignore_index=True), CHECKS+[("version2", "both")]+[
        ("previous", k) for k in ("newcomers", "goalies", "version2")])
    result.to_csv(out/"goals.csv", index=False)
    print(result.round(3).to_string())

    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/award-votes.csv")
    games, ballots, parts = [], [], []
    for y, (ice, margin) in ledgers.items():
        table = planned_ice(ice, margin, seasons[y-1]["frame"])
        t = margins(table, margin, {k: forecasts[y, k].rate for k in names})
        n = len(t)
        t["club"] = pd.Series(club[y][:n]-club[y][n:], index=seasons[y]["rows"].game[:n]).reindex(t.game).to_numpy()
        games.append(t.assign(year=y))
        for k in ("previous", "version2"):
            f = forecasts[y, k]
            parts.append(margins(table, margin, dict(even=f.ev_share.mul(f.attack+f.defense).where(f.pos != "G", 0),
                power=f.power, kill=f.kill, discipline=f.discipline, goalie=f.saving)).assign(year=y, model=k))
        hours = seasons[y-1]["frame"].groupby("pos").hours.quantile(.75)
        for k in names:
            q = forecasts[y, k]
            q = q[q.last_seen == y-1]
            ballots += overlap(q.assign(value=q.rate*q.pos.map(hours),
                                        defense=q.ev_share*q.defense+q.kill), votes, y, k)
    games = pd.concat(games)
    order = ["version2", "both", "role", "previous", "newcomers", "special", "goalies", "club"]
    t = margin_scores(games, order)
    by = games.groupby("year")[[*order, "actual"]].corr()["actual"].unstack()[order].T
    t = t.merge(by, left_on="model", right_index=True)
    t.to_csv(out/"margins.csv", index=False)
    print(t.round(3).to_string())
    scale = pd.concat([part_scales(q).assign(model=k) for k, q in pd.concat(parts).groupby("model")])
    scale.to_csv(out/"parts.csv", index=False)
    print(scale.round(2).to_string())
    g = goalie_errors(seasons, forecasts)
    g.to_csv(out/"goalies.csv", index=False)
    s = g.groupby("model")[["loss", "hours", "cov", "var"]].sum()
    print(pd.DataFrame(dict(error=np.sqrt(s.loss/s.hours), scale=s["cov"]/s["var"])).round(4))
    print(g.assign(e=np.sqrt(g.loss/g.hours)).pivot(index="year", columns="model", values="e").round(4))
    lines = line_study(seasons, e["roles"], {y: clubs(folder, y) for y in seasons})
    lines.to_csv(out/"lines.csv", index=False)
    print(lines.round(3).to_string())
    b = pd.DataFrame(ballots)
    b.to_csv(out/"votes.csv", index=False)
    print(b.groupby(["award", "measure", "model"]).hits.sum().unstack()[names].join(
        b[b.model == "version2"].groupby(["award", "measure"]).entries.sum()).to_string())
    return e, forecasts


def part_scales(p):
    # One means a part of the rating is worth exactly what it claims in full games.
    names = [k for k in ("even", "power", "kill", "discipline", "goalie") if p[k].abs().sum()]
    x = np.column_stack([p[names], np.ones(len(p))])
    coef, left = np.linalg.lstsq(x, p.actual, rcond=None)[:2]
    se = np.sqrt(np.diag(np.linalg.inv(x.T @ x))*left[0]/(len(x)-x.shape[1]))
    return pd.DataFrame(dict(part=[*names, "home"], scale=coef, low=coef-1.96*se, high=coef+1.96*se))


def freeze(root, seasons, year=TARGET, out=None):
    """Fit on earlier seasons and write everything the later test needs."""
    out = out or root/"hockey-evidence/v2"
    e = collect(root, {y: s for y, s in seasons.items() if y < year})
    names = dict(version2={}, role=dict(use="role"))
    # Negative ids hold the rating of a player with no NHL evidence at each position.
    unseen = pd.Series(["F", "D", "G"], index=pd.Index([-1, -2, -3], name="id"))
    table, fits, total = {}, {}, {}
    for k, flags in names.items():
        table[k], fits[k] = forecast(e, year, unseen, **flags)
        parts = []
        for y in range(WARMUP, year):
            s = e["seasons"][y]
            parts.append(sides(s, plan(s, e["seasons"][y-1]["frame"]), forecast(e, y, s["frame"].pos, **flags)[0]))
        past = pd.concat(parts, ignore_index=True)
        total[k] = past[PARTS].sum(axis=1)
    club = np.concatenate([past_club(e, y) for y in range(WARMUP, year)])
    f = table["version2"].join(table["role"][["attack", "defense", "rate"]].add_prefix("role_"))
    f = f.join(e["roles"][year-1].line.mul(-1).rename("last_line"))
    folder = root/"hockey-evidence"
    inputs = [folder/k for y in range(2019, year) for k in (f"{y}.json", f"{y}.npy", f"context-{y}.npy")]
    inputs += [folder/f"defense/pk-{y}.npy" for y in range(2020, year)]+[folder/"v2/goalies.json"]
    last = e["seasons"][year-1]
    locked = dict(
        target=year, frozenAt=datetime.now(timezone.utc).isoformat(timespec="seconds"), rules=RULES,
        weights={k: {part: w.to_dict() for part, w in fit.items()} for k, fit in fits.items()},
        settings=settings(past, club, total),
        clubs=json.loads(club_strength(last["rows"], clubs(folder, year-1)).to_json(double_precision=15)),
        hours=last["frame"].groupby("pos").hours.quantile(.75).to_dict(),
        code={k: digest(HERE/k) for k in CODE},
        inputs={p.relative_to(root).as_posix(): digest(p) for p in inputs},
        players=json.loads(f.rename_axis("id").reset_index().to_json(orient="records", double_precision=15)))
    with (out/"locked.json").open("x", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(locked, indent=1, allow_nan=False))
    ranking(f[f.index > 0], locked["hours"], year).to_csv(out/f"talent-{year}.csv")
    print("frozen", locked["frozenAt"], digest(out/"locked.json"))


def ranking(f, hours, year):
    # Standard workload keeps this a talent ranking. Players who missed last season are unranked.
    f = f.assign(goals=f.rate*f.pos.map(hours), role_goals=f.role_rate*f.pos.map(hours))
    active = f[f.last_seen == year-1]
    for name, column in [("position_rank", "goals"), ("role_rank", "role_goals")]:
        f[name] = active.groupby("pos")[column].rank(ascending=False, method="min")
    f["overall_rank"] = active.goals.rank(ascending=False, method="min")
    # Positive means the evidence rates the player above that line on that club.
    f["above_role"] = f.goals-f.role_goals
    return f.sort_values("goals", ascending=False)


def score(root, expected, archive, year=TARGET, start=START, out=None):
    out = out or root/"hockey-evidence/v2"
    if (out/"score.json").exists():
        raise ValueError("The frozen forecast has already been scored")
    if digest(out/"locked.json") != expected:
        raise ValueError("The frozen forecast changed")
    locked = json.loads((out/"locked.json").read_bytes())
    if any(digest(HERE/k) != v for k, v in locked["code"].items()):
        raise ValueError("Model code changed after the freeze")
    if any(digest(root/k) != v for k, v in locked["inputs"].items()):
        raise ValueError("Evidence changed after the freeze")
    people, shifts, context, ice, margin = read_games(
        (archive/f"stints-{year}.json.gz", archive/f"stints-{year}-audit.json", year))
    fresh = np.unique(context[context[:, 1] >= start, 0])
    if len(fresh) < ENOUGH:
        # Checked before any result is computed, so waiting for more games is safe.
        raise ValueError(f"Only {len(fresh)} of {ENOUGH} games are ready")
    np.save(out/f"{year}.npy", shifts)
    np.save(out/f"context-{year}.npy", context)
    (out/f"{year}.json").write_text(json.dumps(people))
    now, last = load_season((out, year)), load_season((root/"hockey-evidence", year-1))["frame"]
    f = pd.DataFrame(locked["players"]).set_index("id")
    roster = now["frame"].pos.copy()
    dressed = np.unique(ice[:, 1].astype(int))
    roster = pd.concat([roster, pd.Series("F", index=dressed[~np.isin(dressed, roster.index)])])
    rates = with_newcomers(f, roster)
    # Earlier games set expected minutes. Only games from the start date are scored.
    planned = plan(now, last)
    z = {k: sides(now, planned, r) for k, r in rates.items()}
    keep = now["rows"].game.isin(fresh).to_numpy()
    club = club_record(pd.DataFrame(locked["clubs"]).rename(index=int), clubs(out, year), now["rows"].hours)
    five = comparisons(compare(now["rows"][keep], club[keep], {k: v[PARTS].sum(axis=1)[keep] for k, v in z.items()},
                               locked["settings"]), CHECKS)
    games = margins(planned_ice(ice, margin, last), margin, {k: r.rate for k, r in rates.items()})
    overall = margin_scores(games[games.game.isin(fresh)].reset_index(drop=True), list(rates))
    g = goalie_games(people, archive, year, fresh)
    saving = rates["version2"].saving.reindex(g.index)
    errors = {k: float(np.sqrt(((g.saved/g.hours-v)**2*g.hours).sum()/g.hours.sum()))
              for k, v in dict(average=0., version2=saving).items()}
    gain, r = five.set_index(["target", "control", "trial"]), overall.set_index("model").r
    verdict = dict(chances=gain.low["xg", "no_players", "version2"] > 0,
                   goals=gain.gain["goals", "no_players", "version2"] > 0,
                   baseline=gain.gain["goals", "role", "version2"] > 0,
                   margin=r.version2 > r.role, goalies=errors["version2"] < errors["average"])
    result = dict(scoredAt=datetime.now(timezone.utc).isoformat(timespec="seconds"), locked=expected,
                  archive=json.loads((archive/f"stints-{year}-audit.json").read_bytes())["outputGzipSha256"],
                  games=len(fresh), start=start, verdict={k: bool(v) for k, v in verdict.items()},
                  five_on_five=five.to_dict("records"), margin=overall.to_dict("records"),
                  goalies=dict(n=len(g), **errors))
    with (out/"score.json").open("x", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(result, indent=1))
    print(json.dumps(result, indent=1))
    return result


def with_newcomers(f, roster):
    # Frozen ratings for everyone who dressed. A new player gets the frozen newcomer rating.
    source = roster.index.where(roster.index.isin(f.index), roster.map({"F": -1, "D": -2, "G": -3}))
    r = f.reindex(source).set_axis(roster.index)
    role = r.assign(attack=r.role_attack, defense=r.role_defense, rate=r.role_rate)
    return dict(version2=r, role=role)


def goalie_games(people, archive, year, fresh):
    # Goals saved above expected in the tested games only.
    totals = {}
    text, decoder, i = gzip.decompress((archive/f"stints-{year}.json.gz").read_bytes()).decode(), json.JSONDecoder(), 0
    fresh = set(fresh.tolist())
    goalies = {p["id"] for p in people if p["pos"] == "G"}
    while text[i] != "]":
        g, i = decoder.raw_decode(text, i+1)
        if g["gameId"] not in fresh:
            continue
        for p in g["players"]:
            if p["id"] in goalies:
                totals.setdefault(p["id"], np.zeros(3))[2] += p["seconds"]/3600
        for s in g["shots"]:
            if s["goalie"]:
                totals.setdefault(s["goalie"], np.zeros(3))[:2] += s["xg"], s["kind"] == "GOAL"
    t = pd.DataFrame.from_dict(totals, orient="index", columns=["xg", "allowed", "hours"])
    t["saved"] = t.xg*t.allowed.sum()/t.xg.sum()-t.allowed
    return t[t.hours > 0]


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
        (study if args.step == "backtest" else freeze)(args.root, evidence(args.root, range(2019, TARGET)))

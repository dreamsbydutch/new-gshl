"""Offline recorded-WAR sensitivity study. No projection or production writes."""

import sys, json, hashlib
from pathlib import Path
from collections import defaultdict
import numpy as np
import pandas as pd
from war2_research import GPW, load
from war2_depth import roles

ARMS = [
    "recorded",
    "stable",
    "workload",
    "era",
    "glm_mix",
    "context",
    "reliability",
    "conversion",
    "war22",
    "all_six",
    "reserve",
    "reserve_conversion",
    "half",
]
PERIODS = {
    "all": (2009, 2026),
    "early": (2009, 2014),
    "middle": (2015, 2020),
    "modern": (2021, 2026),
    "better_coverage": (2011, 2026),
    "post_warmup": (2012, 2026),
}


def verified(source, name):
    f = next(f for f in source["files"] if Path(f["path"]).name == name)
    raw = Path(f["path"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != f["sha256"]:
        raise ValueError(name)
    return json.loads(raw)


def stable_gap(current, minutes, past):
    if not past:
        return current
    return (current * minutes + 10000 * np.mean(past[-3:])) / (minutes + 10000)


def reserve_gap(past, fallback):
    if len(past) < 3:
        return fallback
    goals, hours = np.sum(past[-3:], axis=0)
    return -goals / hours if hours > 0 else fallback


def weights(history):
    # Regress centered team wins on positional WAR, shrinking slopes to 1.
    if len(history) < 3:
        return np.ones(3)
    a = pd.concat(history)
    x = a[list("FDG")].to_numpy()
    return np.clip(
        1
        + np.linalg.solve(
            x.T @ x + 1000 * np.eye(3), x.T @ (a.w.to_numpy() - x.sum(axis=1))
        ),
        0.5,
        1.5,
    )


def teammate(data):
    # Leave out all of the focal goalie's own minutes, including trades.
    totals = defaultdict(lambda: np.zeros(2))
    for r in data.itertuples():
        for t, w in r.shares.items():
            totals[t] += w * np.array([r.centered, r.hours])
    result = []
    for r in data.itertuples():
        val = 0
        for t, w in r.shares.items():
            saving, hours = totals[t] - w * np.array([r.centered, r.hours])
            val += w * saving / (hours + 25)
        result.append(val)
    return np.array(result)


def alternatives(g, gap, stable, coverage):
    h = g.hours
    non_save = g.gar - g.saving

    # Keep the season's total saving constant for shot and teammate alternatives.
    def neutral(delta):
        return delta - delta.sum() * h / h.sum()

    raw = g.faced * g.ga.sum() / g.faced.sum() - g.ga
    era = neutral((raw - g.centered) * (1 - coverage))
    context = neutral(-0.5 * h * teammate(g))
    cap = np.minimum(h, 55 * g.schedule / 82)
    adjusted = g.centered * g.faced / (g.faced + 1000)
    return dict(
        stable=g.gar + h * (stable - gap),
        workload=g.gar - (h - cap) * gap,
        era=g.gar + era,
        glm_mix=g.gar + neutral((g.glm - g.saving) * 0.5),
        context=g.gar + context,
        reliability=non_save + adjusted + h * gap,
        war22=non_save + g.centered + era + context + h * stable,
        all_six=non_save
        + (g.centered + era + context) * g.faced / (g.faced + 1000)
        + cap * stable,
    )


def club_totals(players, games):
    a = pd.DataFrame.from_dict(games["teams"], orient="index")
    if not np.isclose(sum(a.gd), 0):
        raise ValueError("schedule")
    for k in ["w", "pts", "gd"]:
        a[k] = a[k] * 82 / a.gp
    sums = defaultdict(lambda: np.zeros(len(ARMS) + 3))
    for r in players.itertuples():
        for t, w in r.shares.items():
            sums[t][: len(ARMS)] += w * np.array([getattr(r, k) for k in ARMS])
            sums[t][len(ARMS) + "FDG".index(r.pos)] += w * r.recorded
    if set(sums) != set(a.index):
        raise ValueError("club allocation")
    for k, v in zip(ARMS + list("FDG"), np.array([sums[t] for t in a.index]).T):
        a[k] = v * 82 / a.gp
    a.index = [{"ATL": "WPG", "PHX": "UTA", "ARI": "UTA"}.get(t, t) for t in a.index]
    a.index.name = "club"
    return a


def build(root, folder):
    data = load(root / "native-components-20261025-v1/dataset.json")
    source = load(root / "goalie-workload-20261024/dataset.json")
    role = roles(source)
    obs = {(p["year"], p["nhlPlayerId"]): p for p in source["observations"]}
    history = []
    past = []
    reserves = []
    players = []
    clubs = []
    audit = []
    for s, meta in zip(data["seasons"], data["provenance"]["sources"], strict=True):
        y = s["year"]
        if y != 2009 + len(history) or meta["year"] != y:
            raise ValueError(y)
        games = load(folder / f"games-{y}.json")
        if sum(v["gp"] for v in games["teams"].values()) != 2 * sum(
            t["year"] == y for t in source["games"]
        ):
            raise ValueError("scope")
        shots = list(games["shots"].values())
        n = sum(t["faced"] for t in shots)
        coverage = sum(t.get("located", 0) for t in shots) / n
        overall = verified(meta, "overall.json")
        gb = {r["playerId"]: r for r in overall["gb"]["ratings"]}
        glm = {r["playerId"]: r for r in overall["glm"]["ratings"]}
        official = {
            r["playerId"]: r for r in verified(meta, "source.json")["nhl"]["goalies"]
        }
        ref = overall["gb"]["references"]["G"]
        rows = []
        for p in s["players"]:
            gar = p["goalsAboveReplacement"]
            if gar is None:
                continue
            i = p["nhlPlayerId"]
            pos = p["position"]
            if abs(gb[i]["overallValue"] - gar) > 1e-6:
                raise ValueError(i)
            row = dict(
                year=y,
                id=i,
                pos=pos,
                gar=gar,
                hours=p["minutes"] / 60,
                name=gb[i]["name"],
            )
            if pos == "G":
                o = obs[y, i]
                if not np.isclose(o["minutes"], p["minutes"]):
                    raise ValueError(i)
                r = role[y, str(i)]
                row.update(
                    shares={
                        t["teamAbbr"]: t["minutes"] / p["minutes"]
                        for t in o["teams"]
                        if t["minutes"] > 0
                    },
                    saving=p["components"]["saving"],
                    glm=glm[i]["components"]["saving"],
                    ga=official[i]["goalsAgainst"],
                    faced=official[i]["shotsAgainst"],
                    depth=r["rank"] >= 3,
                    schedule=r["schedule"],
                )
            else:
                apps = games["appearances"][str(i)]
                row["shares"] = {t: v / sum(apps.values()) for t, v in apps.items()}
            if not np.isclose(sum(row["shares"].values()), 1):
                raise ValueError(i)
            rows.append(row)
        a = pd.DataFrame(rows)
        g = a[a.pos == "G"].copy()
        gap = g.saving.sum() / g.hours.sum()
        g["centered"] = g.saving - gap * g.hours
        stable = stable_gap(gap, ref["officialMinutes"], past)
        past.append(gap)
        for k in ARMS:
            a[k] = a.gar / GPW
        for k, v in alternatives(g, gap, stable, coverage).items():
            a.loc[g.index, k] = v / GPW
        reference = reserve_gap(reserves, gap)
        depth = g[g.depth == True]
        reserves.append((depth.centered.sum(), depth.hours.sum()))
        for k in ["reserve", "reserve_conversion"]:
            a.loc[g.index, k] = (g.gar + (reference - gap) * g.hours) / GPW
        coefs = dict(zip("FDG", weights(history)))
        for k in ["conversion", "all_six", "reserve_conversion"]:
            a[k] *= a.pos.map(coefs)
        a["half"] = (a.recorded + a.reserve_conversion) / 2
        c = club_totals(a, games)
        tr = c[list("FDG") + ["w"]]
        history.append(tr - tr.mean())
        clubs.append(c.reset_index().assign(year=y))
        players.append(a)
        audit.append(
            dict(
                year=y,
                rated=len(a),
                goalies=len(g),
                shots=n,
                located=coverage,
                ref_minutes=ref["officialMinutes"],
                gap=gap,
                stable=stable,
                reserve=reference,
                **coefs,
            )
        )
    return (
        pd.concat(players, ignore_index=True),
        pd.concat(clubs, ignore_index=True),
        pd.DataFrame(audit),
        dict(
            seasonStartYear=2026,
            reservePer60=reserve_gap(reserves, gap),
            preseasonSavingPer60=float(np.mean(past[-3:])),
            **dict(zip("FDG", weights(history))),
        ),
    )


def uncertainty(t, arms=ARMS, anchor="recorded"):
    # Paired resampling of season-level correlation differences.
    out = []
    for lag in [0, 1]:
        frame = t[t.lag == lag]
        for metric in ["w", "pts", "gd"]:
            wide = frame.pivot(index="year", columns="model", values=metric)
            delta = wide.subtract(wide[anchor], axis=0)
            draws = np.random.default_rng(22).integers(
                len(delta), size=(10000, len(delta))
            )
            for k in arms:
                change = delta[k].to_numpy()
                low, high = np.percentile(change[draws].mean(axis=1), [2.5, 97.5])
                out.append(
                    dict(
                        lag=lag,
                        target=metric,
                        model=k,
                        mean=change.mean(),
                        low=low,
                        high=high,
                    )
                )
    return pd.DataFrame(out)


def summarize(players, clubs, arms=ARMS):
    annual = []
    team = []
    repeat = []
    leaders = []
    for y, a in players.groupby("year"):
        for k in arms:
            ranked = a.sort_values([k, "id"], ascending=[False, True])
            g = ranked[ranked.pos == "G"]
            depth = g[g.depth == True]
            annual.append(
                dict(
                    year=y,
                    model=k,
                    top1=int(ranked.iloc[0].pos == "G"),
                    top10=(ranked.head(10).pos == "G").sum(),
                    top50=(ranked.head(50).pos == "G").sum(),
                    peak=g[k].max(),
                    positive_share=g[k].clip(lower=0).sum() / a[k].clip(lower=0).sum(),
                    depth_n=len(depth),
                    depth_war=depth[k].sum(),
                    depth_hours=depth.hours.sum(),
                )
            )
            for rank, r in enumerate(ranked.head(10).itertuples(), 1):
                leaders.append(
                    dict(
                        year=y,
                        model=k,
                        rank=rank,
                        id=r.id,
                        name=r.name,
                        pos=r.pos,
                        war=getattr(r, k),
                    )
                )
    for lag in [0, 1]:
        ratings = clubs[["year", "club", *arms]].copy()
        ratings.year += lag
        joined = ratings.merge(
            clubs[["year", "club", "w", "pts", "gd"]],
            on=["year", "club"],
            validate="one_to_one",
        )
        for y, t in joined.groupby("year"):
            for k in arms:
                team.append(
                    dict(
                        year=y,
                        lag=lag,
                        model=k,
                        n=len(t),
                        **{
                            target: t[k].corr(t[target])
                            for target in ["w", "pts", "gd"]
                        },
                    )
                )
    goalies = players[players.pos == "G"].copy()
    future = goalies[["year", "id", "hours", "recorded"]].copy()
    future["target"] = future.recorded / future.hours
    future.year -= 1
    both = goalies.merge(
        future[["year", "id", "target"]], on=["year", "id"], validate="one_to_one"
    )
    for y, g in both.groupby("year"):
        for k in arms:
            rate = g[k] / g.hours
            repeat.append(
                dict(
                    year=y + 1,
                    model=k,
                    n=len(g),
                    rank=rate.rank().corr(g.target.rank()),
                    mse=((rate - g.target) ** 2).mean(),
                )
            )
    a = pd.DataFrame(annual)
    t = pd.DataFrame(team)
    r = pd.DataFrame(repeat)
    summary = []
    for label, (start, end) in PERIODS.items():
        for k in arms:

            def portion(frame):
                return frame[(frame.model == k) & frame.year.between(start, end)]

            h = portion(a)
            u = portion(t)
            v = portion(r)
            summary.append(
                dict(
                    period=label,
                    model=k,
                    **h[["top1", "top10", "top50", "depth_n"]].sum().to_dict(),
                    depth_rate=h.depth_war.sum() / h.depth_hours.sum(),
                    mean_positive_share=h.positive_share.mean(),
                    repeat_rank=v["rank"].mean(),
                    repeat_rmse=np.sqrt(np.average(v.mse, weights=v.n)),
                    **{
                        f"{prefix}_{z}": u.loc[u.lag == lag, z].mean()
                        for lag, prefix in enumerate(["same", "next"])
                        for z in ["w", "pts", "gd"]
                    },
                )
            )
    career = players.groupby(["id", "pos"], as_index=False)[arms].sum()
    career["name"] = career.id.map(
        players.drop_duplicates("id", keep="last").set_index("id").name
    )
    for k in arms:
        career[k + "_rank"] = career[k].rank(ascending=False, method="min").astype(int)
    return dict(
        uncertainty=uncertainty(t, arms),
        summary=pd.DataFrame(summary),
        annual=a,
        teams=t,
        repeat=r,
        leaders=pd.DataFrame(leaders),
        career=career.sort_values(arms[0] + "_rank"),
        seasons=players[["year", "id", "name", "pos", "hours", *arms]],
    )


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    players, clubs, audit, current = build(root, folder)
    if len(audit) != 18 or not np.isfinite(players[ARMS].to_numpy()).all():
        raise ValueError("Incomplete replay")
    results = summarize(players, clubs)
    calibration = {
        "version": "nhl-war-v2.2",
        "strength": 0.8,
        "current": current,
        "seasons": [
            dict(
                seasonStartYear=int(r.year) - 1,
                F=r.F,
                D=r.D,
                G=r.G,
                goalieDeltaPer60=r.reserve - r.gap,
            )
            for r in audit.itertuples()
        ],
    }
    dest.mkdir()
    (dest / "nhl-war22.json").write_text(
        json.dumps(calibration, allow_nan=False, indent=2) + "\n", encoding="utf-8"
    )
    for name, frame in dict(audit=audit, **results).items():
        if frame.isna().any().any():
            raise ValueError(name)
        frame.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")

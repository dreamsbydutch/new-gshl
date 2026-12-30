"""Offline hybrid. Compare verified production update and allocation in war23-replay.cjs."""

import sys, json
from pathlib import Path
import numpy as np
import pandas as pd
from war23 import games, preseason, workload, features, fit, KEY
from war22_projected import replay_inputs, goalie_variant
from war2_research import GPW, load


def prepare(root, w, out):
    df, _, archive, _, _ = replay_inputs(root, w, w / "war22-inputs")
    df = df[
        KEY
        + "pos age age2 career trend relative apart partner peers competition war21 war22 minutes recorded22".split()
    ].copy()
    df["live"] = goalie_variant(df, 50)
    daily, a = games(w / "war23-daily")
    df, _, _ = preseason(df, a)
    df = workload(df, a, root, predictions=True)
    df["hybrid"] = df.live.where(df.pos != "G", (df.goalie_age + df.shot_weight) / 2)
    goalies = archive[archive.pos == "G"].groupby("year")[["saving", "hours"]].sum()
    gap = goalies.saving / goalies.hours
    config = load(Path("src/lib/data/nhl-war22.json"))
    for y in range(2022, 2028):
        if y == 2027:
            calibration = config["current"]
        else:
            c = next(s for s in config["seasons"] if s["seasonStartYear"] == y - 1)
            calibration = dict(
                c,
                reservePer60=gap[y] + c["goalieDeltaPer60"],
                preseasonSavingPer60=gap.loc[y - 3 : y - 1].mean(),
            )
        f = df[df.year == y].copy()
        if y == 2022:
            f["pred_appear"] = f.gp82
            f["pred_toi"] = f.min82
        clubs = load(w / f"{y-1}.json")["minutes"]
        f["team"] = [max(clubs, key=lambda c: clubs[c].get(i, 0)) for i in f.id]
        if any(clubs[c].get(i, 0) <= 0 for c, i in zip(f.team, f.id)):
            raise ValueError("Missing club")
        f["id"] = f.id.astype(int)
        cols = "id pos team war21 live hybrid pred_appear pred_toi minutes recorded22".split()
        if (
            not np.isfinite(f[["live", "hybrid", "pred_appear", "pred_toi"]])
            .all()
            .all()
        ):
            raise ValueError("Invalid forecast")
        with (out / f"prior-{y}.json").open("x") as dest:
            json.dump(
                dict(
                    calibration=calibration,
                    rows=f[cols]
                    .astype(object)
                    .where(f[cols].notna(), None)
                    .to_dict("records"),
                ),
                dest,
                allow_nan=False,
            )


if __name__ == "__main__" and sys.argv[1] == "prepare":
    prepare(*map(Path, sys.argv[2:]))


def lineups(out):
    evaluations = []
    counts = []
    exported = []
    for year in range(2024, 2028):
        prior = pd.DataFrame(load(out / f"prior-{year}.json")["rows"]).set_index("id")
        teams = load(out / f"lineup-{year}.json")
        frames = {}
        for model, rows in teams.items():
            players = pd.DataFrame(rows).set_index("id")
            if not players.index.is_unique:
                raise ValueError("Duplicate allocation")
            frames[model] = players
            counts.append(
                dict(
                    year=year,
                    model=model,
                    slots=len(players),
                    rated=players.gar.notna().sum(),
                )
            )
            if year == 2027:
                exported.append(
                    players.reset_index()
                    .assign(model=model, war=players.gar / GPW)
                    .drop(columns="gar")
                )
        if year == 2027:
            continue
        idx = prior.index[prior.recorded22.notna()]
        for team in frames.values():
            idx = idx.intersection(team.index[team.gar.notna()])
        paired = prior.loc[idx].copy()
        paired["year"] = year
        paired["target"] = paired.recorded22 * paired.minutes / (60 * GPW)
        for name, t in frames.items():
            paired[name + "_war"] = t.loc[idx, "gar"] / GPW
            paired[name + "_minutes"] = t.loc[idx, "minutes"]
        evaluations.append(paired.reset_index())
    return (
        pd.concat(evaluations, ignore_index=True),
        pd.DataFrame(counts),
        pd.concat(exported, ignore_index=True),
    )


def checkpoint_inputs(daily, out, cuts=(25, 50, 75), years=range(2022, 2027)):
    raw, _ = games(daily)
    all_rows = []
    for year in years:
        for pct in cuts:
            s = load(out / f"split-{year}-{pct}.json")
            if (s["year"], s["pct"]) != (year, pct):
                raise ValueError("Wrong split")
            prefix = raw[(raw.year == year) & (raw.date <= s["cutoff"])]
            if prefix.gid.nunique() != s["train"] or s["train"] + s["test"] != 1312:
                raise ValueError("Wrong calendar")
            # Frozen skater process features and prefix-only boosted goalie features.
            from war23 import aggregate

            game_features = features(aggregate(prefix)).reset_index()
            game_features.id = game_features.id.astype(int)
            z = pd.DataFrame(s["pairs"]).assign(
                year=year, pct=pct, cutoff=s["cutoff"], early_games=s["train"]
            )
            z = z.merge(game_features, on=KEY, how="left", validate="one_to_one")
            if z.usage.isna().any():
                raise ValueError("Missing game history")
            z["adjusted_prior"] = z.night + (1 - z.weight) * (z.hybrid - z.live)
            z["signal"] = z.observed - z.live
            z["exposure"] = np.log1p(z.early)
            z["high"] = z.hi / (z.hshots + 120)
            z["low"] = z.lo / (z.lshots + 450)
            z["quality"] = (z.hi + z.lo) / (z.variance + 40)
            z["rebounds"] = z.reb / (z.hshots + z.lshots + 300)
            z["second"] = z.rebValue / (z.reb + 50)
            all_rows.append(z)
    return pd.concat(all_rows, ignore_index=True)


def checkpoints(*args, **kwargs):
    return update(checkpoint_inputs(*args, **kwargs))


def update(a):
    a = a.copy()
    for (pct, pos), t in a.groupby(["pct", "pos"]):
        fields = "signal exposure weight".split()
        fields += (
            "high low quality rebounds second"
            if pos == "G"
            else "shots_rate ixg_rate finish_rate assist_rate net_rate pp_rate pk_rate pen_rate"
        ).split()
        for year in range(2024, 2027):
            tr = t[t.year < year]
            te = t[t.year == year]
            if te.empty:
                continue
            for base, name in [("night", "dynamic"), ("adjusted_prior", "combined")]:
                delta = fit(
                    tr,
                    te,
                    fields,
                    tr.actual - tr[base],
                    tr.minutes.clip(upper=1500),
                    alpha=1,
                    intercept=False,
                )
                a.loc[te.index, name] = te[base] + delta
    return a[a.year >= 2024].copy()


def summary(a, models, target, weights):
    result = []
    for model in models:
        error = a[model] - a[target]
        if not np.isfinite(error).all():
            raise ValueError(model)
        year_stats = []
        for _, g in a.groupby("year"):
            rank = g[model].rank().corr(g[target].rank())
            hits = len(
                set(g.nlargest(50, model).index) & set(g.nlargest(50, target).index)
            )
            year_stats.append([rank, hits])
        result.append(
            dict(
                model=model,
                n=len(a),
                players=a.id.nunique(),
                rmse=np.sqrt(np.average(error**2, weights=weights)),
                mae=np.average(error.abs(), weights=weights),
                bias=np.average(error, weights=weights),
                rank=np.mean(year_stats, axis=0)[0],
                hits=sum(p[1] for p in year_stats),
            )
        )
    return result


def comparison(a, lineup=False):
    models = (
        ["live_war", "rates_war", "usage_war", "hybrid_war"]
        if lineup
        else ["live", "night", "adjusted_prior", "dynamic", "combined"]
    )
    target = "target" if lineup else "actual"
    result = []
    for period, sample in [("all", a), *a.groupby("year")]:
        for pos, group in [("ALL", sample), *sample.groupby("pos")]:
            for pct, sub in ([(0, group)] if lineup else group.groupby("pct")):
                w = np.ones(len(sub)) if lineup else sub.minutes.clip(upper=1500)
                for row in summary(sub, models, target, w):
                    if lineup:
                        err = (
                            sub[row["model"].replace("_war", "_minutes")] - sub.minutes
                        )
                        row["minutes_rmse"] = np.sqrt(np.mean(err**2))
                    result.append(dict(period=period, pos=pos, pct=pct, **row))
    return pd.DataFrame(result)


def intervals(a, lineup=False, candidate=None):
    # Paired bootstrap keeps all appearances of a player together.
    rng = np.random.default_rng(2301)
    rows = []
    for pct, g in ([(0, a)] if lineup else a.groupby("pct")):
        for pos, sub in [("ALL", g), *g.groupby("pos")]:
            base, target = "live_war" if lineup else "night", (
                "target" if lineup else "actual"
            )
            cand = candidate or ("hybrid_war" if lineup else "combined")
            w = (
                pd.Series(1.0, index=sub.index)
                if lineup
                else sub.minutes.clip(upper=1500)
            )
            grouped = (
                pd.DataFrame(
                    dict(
                        w=w,
                        b=w * (sub[base] - sub[target]) ** 2,
                        h=w * (sub[cand] - sub[target]) ** 2,
                    )
                )
                .groupby(sub.id)
                .sum()
                .to_numpy()
            )

            def gain(t):
                return 100 * (1 - np.sqrt(t[..., 2] / t[..., 1]))

            bootstrap = np.concatenate(
                [
                    gain(
                        grouped[
                            rng.integers(len(grouped), size=(100, len(grouped)))
                        ].sum(axis=1)
                    )
                    for _ in range(50)
                ]
            )
            rows.append(
                dict(
                    pct=pct,
                    pos=pos,
                    model=cand,
                    gain_pct=gain(grouped.sum(axis=0)),
                    low=np.quantile(bootstrap, 0.025),
                    high=np.quantile(bootstrap, 0.975),
                )
            )
    return pd.DataFrame(rows)


def report(w, out, dest):
    p, counts, forecasts = lineups(out)
    a = checkpoints(w / "war23-daily", out)
    reports = dict(
        lineup=comparison(p, True),
        nightly=comparison(a),
        counts=counts,
        forecast=forecasts,
        lineup_intervals=pd.concat(
            [intervals(p, True, m) for m in ("rates_war", "usage_war", "hybrid_war")]
        ),
        nightly_intervals=pd.concat(
            [intervals(a, False, m) for m in ("adjusted_prior", "dynamic", "combined")]
        ),
        cuts=a.groupby(["year", "pct", "cutoff", "early_games"])
        .size()
        .reset_index(name="paired"),
    )
    dest.mkdir(parents=True, exist_ok=False)
    for name, table in reports.items():
        table.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")


if __name__ == "__main__" and sys.argv[1] == "report":
    report(*map(Path, sys.argv[2:]))

"""WAR 2.3 offline walk-forward experiments. Seasons are labeled by ending year."""

from pathlib import Path

import sys
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from war22_projected import replay_inputs, goalie_variant, metrics
from war2_research import GPW, teams, load

KEY = ["year", "id"]
CHECKS = [10, 20, 40, 60]


def aggregate(g):
    a = g.groupby(KEY).sum(numeric_only=True).drop(columns=["team", "gid"])
    a["appear"] = g.groupby(KEY).size()
    main = (
        g.groupby(KEY + ["team"])
        .toi.sum()
        .reset_index()
        .sort_values("toi")
        .drop_duplicates(KEY, keep="last")
    )
    a["club"] = main.set_index(KEY).team
    return a


def games(folder):
    g = pd.concat(
        [
            pd.read_csv(folder / f"{y}.csv.gz", dtype={"id": str})
            for y in range(2019, 2027)
        ],
        ignore_index=True,
    )
    if g.duplicated(["id", "gid"]).any():
        raise ValueError("Duplicate appearances")
    games = g.drop_duplicates("gid").sort_values(["date", "gid"])
    n = g.groupby("year").team.nunique()
    games["stage"] = 2 * (games.groupby("year").cumcount() + 1) / games.year.map(n)
    g["stage"] = g.gid.map(games.set_index("gid").stage)
    annual = aggregate(g)
    annual["schedule"] = annual.index.get_level_values(0).map(
        games.groupby("year").stage.max()
    )
    return g, annual


def features(a):
    # Independent exposure denominators. No target-year normalization.
    f = pd.DataFrame(index=a.index)
    for k in ["hi", "lo"]:
        f[k + "rate"] = a[k] / (
            a["hshots" if k == "hi" else "lshots"] + (120 if k == "hi" else 450)
        )
    f["variance_rate"] = a.variance / (a.faced + 200)
    f["shot_signal"] = a.saved / (a.variance + 40)
    f["shot_volume"] = a.faced / (a.covered + 400)
    f["rebound_freq"] = a.second / (a.faced + 300)
    f["rebound_cost"] = a.secondx / (a.faced + 300)
    f["rebound_skill"] = a.secondsave / (a.second + 50)
    f["goal_rate"] = a.saved * 60 / (a.covered + 600)
    for k, b in dict(
        shots=150,
        ixg=200,
        assist=350,
        pen=300,
        net=500,
        pp=150,
        pk=200,
        score=400,
        zone=400,
    ).items():
        f[k + "_rate"] = 60 * a[k] / (a.covered + b)
    f["finish_rate"] = 60 * (a.goals - a.ixg) / (a.covered + 800)
    f["usage"] = a.toi / a.appear.clip(lower=1)
    f["exposure"] = np.log1p(a.toi)
    f["coverage"] = a.covered / a.toi.clip(lower=1)
    return f


def lag(a, years):
    b = a.reset_index()
    b.year += years
    return b


def fit(train, test, cols, y, weight=None, alpha=1, intercept=True):
    model = make_pipeline(
        StandardScaler(), Ridge(alpha=alpha * len(train), fit_intercept=intercept)
    )
    kw = {} if weight is None else {"ridge__sample_weight": weight / weight.mean()}
    model.fit(train[cols], y, **kw)
    return model.predict(test[cols])


def train_rate(df, cols, positions, alpha=2):
    out = df.live.copy()
    for year in range(2023, 2028):
        for pos in positions:
            tr = df[(df.year < year) & (df.pos == pos) & df.recorded22.notna()]
            te = df[(df.year == year) & (df.pos == pos)]
            if te.empty or tr.empty:
                continue
            out.loc[te.index] += fit(
                tr, te, cols, tr.recorded22 - tr.live, tr.minutes**2, alpha, False
            )
    return out


def preseason(df, annual):
    lagged = features(annual)
    df = df.merge(lag(lagged, 1), how="left", on=KEY, validate="one_to_one")
    df = df.merge(
        lag(annual[["club", "schedule", "appear", "toi"]], 1),
        how="left",
        on=KEY,
        validate="one_to_one",
    )
    if df.usage.isna().any():
        raise ValueError("Missing prior appearances")
    changes = [
        "ixg_rate",
        "assist_rate",
        "shots_rate",
        "usage",
        "pp_rate",
        "net_rate",
        "goal_rate",
    ]
    old = (
        lag(lagged[changes], 2)
        .set_index(KEY)
        .reindex(pd.MultiIndex.from_frame(df[KEY]))
    )
    for col in changes:
        df["change_" + col] = df[col] - old[col].reset_index(drop=True).fillna(df[col])
    df["youth"] = (25 - df.age).clip(lower=0)
    df["age_decline"] = (df.age - 31).clip(lower=0)
    df["young_trend"] = df.youth * df.change_usage
    df["veteran_trend"] = df.age_decline * df.change_usage
    df["young_attack"] = df.youth * df.change_ixg_rate
    df["team_net"] = df.groupby(["year", "club"]).net_rate.transform("mean")
    df["partner_exposure"] = df.partner * df.peers
    df["opposition_gap"] = df.competition - df.peers
    df["young_save"] = df.youth * df.change_goal_rate
    df["old_save"] = df.age_decline * df.change_goal_rate
    # Main club ID changes include relocations. Diagnostic only.
    df["club_change"] = (
        df.club != annual.club.reindex(pd.MultiIndex.from_frame(df[KEY])).to_numpy()
    )
    # Separate a lasting trajectory from a single change.
    third = (
        lag(lagged[["ixg_rate", "usage"]], 3)
        .set_index(KEY)
        .reindex(pd.MultiIndex.from_frame(df[KEY]))
        .reset_index(drop=True)
    )
    for c in ["ixg_rate", "usage"]:
        prior = old[c].reset_index(drop=True)
        earlier = prior - third[c]
        recent = df["change_" + c]
        df["sustained_" + c] = np.where(
            earlier * recent > 0,
            np.sign(recent) * np.minimum(abs(earlier), abs(recent)),
            0,
        )
    arms = {
        "linemates": (
            "FD",
            "partner_exposure relative apart partner peers competition",
        ),
        "systems": ("FD", "team_net zone_rate score_rate"),
        "trajectory": ("FD", "sustained_usage sustained_ixg_rate youth age_decline"),
        "shot_weight": ("G", "shot_signal shot_volume variance_rate"),
        "danger": ("G", "hirate lorate shot_signal shot_volume"),
        "rebounds": ("G", "rebound_freq rebound_cost rebound_skill"),
        "goalie_age": (
            "G",
            "youth age_decline change_goal_rate young_save old_save career",
        ),
        "development": (
            "FD",
            "youth age_decline young_trend veteran_trend young_attack change_ixg_rate change_assist_rate change_shots_rate change_pp_rate change_usage change_net_rate",
        ),
        "context": (
            "FD",
            "team_net partner_exposure opposition_gap zone_rate score_rate relative apart partner peers competition",
        ),
        "deployment": (
            "FD",
            "usage change_usage change_pp_rate pp_rate pk_rate exposure",
        ),
    }
    for name, (positions, cols) in arms.items():
        df[name] = train_rate(df, cols.split(), positions)
    # Earlier out-of-year errors choose components for the next season only.
    df["candidate"] = df.live
    records = []
    for y in range(2024, 2028):
        for pos in "FDG":
            past = df[
                (df.year < y)
                & (df.year >= 2023)
                & (df.pos == pos)
                & df.recorded22.notna()
            ]
            match = (df.year == y) & (df.pos == pos)
            loss = lambda k: (((past[k] - past.recorded22) * past.minutes) ** 2).mean()
            selected = [
                k for k, (ps, _) in arms.items() if pos in ps and loss(k) < loss("live")
            ]
            if selected:
                df.loc[match, "candidate"] = df.loc[match, selected].mean(axis=1)
            records.append(dict(year=y, pos=pos, selected=" ".join(selected) or "live"))
    return df, arms, pd.DataFrame(records)


def compare(df, arms):
    rows = []
    for period, group in [("full", df), *df.groupby("year")]:
        for segment in ["ALL", "F", "D", "G", "moved", "young", "older"]:
            a = (
                group
                if segment == "ALL"
                else (
                    group[group.club_change]
                    if segment == "moved"
                    else (
                        group[group.age <= 24]
                        if segment == "young"
                        else (
                            group[group.age >= 32]
                            if segment == "older"
                            else group[group.pos == segment]
                        )
                    )
                )
            )
            for k in ["live", *arms, "candidate"]:
                rows.append(
                    dict(
                        period=period,
                        segment=segment,
                        model=k,
                        **metrics(a, k, "recorded22"),
                    )
                )
    return pd.DataFrame(rows)


def workload(df, annual, root, *, predictions=False):
    a = df.copy()
    target = annual.reindex(pd.MultiIndex.from_frame(a[KEY])).reset_index(drop=True)
    a["gp82"] = a.appear * 82 / a.schedule
    a["min82"] = a.toi * 82 / a.schedule
    for k in ["appear", "toi", "pp", "pk", "ev"]:
        a["next_" + k] = target[k].fillna(0)
    starts = {
        (o["year"], str(o["nhlPlayerId"])): o["starts"]
        for o in load(root / "goalie-workload-20261024/dataset.json")["observations"]
    }
    a["next_starts"] = [starts.get((y, i), 0) for y, i in zip(a.year, a.id)]
    a["prior_starts"] = (
        [starts.get((y - 1, i), 0) for y, i in zip(a.year, a.id)]
        * np.ones(len(a))
        * 82
        / a.schedule
    )
    prior = (
        lag(annual[["pp", "pk", "ev", "covered"]], 1)
        .set_index(KEY)
        .reindex(pd.MultiIndex.from_frame(a[KEY]))
        .reset_index(drop=True)
    )
    for k in ["pp", "pk", "ev"]:
        a["prior_" + k] = prior[k] * a.min82 / prior.covered.clip(lower=1)
        a["next_" + k] = (
            a["next_" + k] * a.next_toi / target.covered.fillna(0).clip(lower=1)
        )
    # Previous schedule exposure vs learned workload including nonreturners.
    cols = (
        "age age2 career usage gp82 min82 change_usage pp_rate pk_rate exposure".split()
    )
    for pos in "FDG":
        for y in range(2023, 2028 if predictions else 2027):
            train = a[(a.year < y) & (a.pos == pos)]
            test = a[(a.year == y) & (a.pos == pos)]
            for k in ["appear", "toi", "pp", "pk", "ev", "starts"]:
                a.loc[test.index, "pred_" + k] = fit(
                    train,
                    test,
                    (
                        cols + ["prior_starts", "prior_" + k]
                        if k in ["ev", "pp", "pk"]
                        else cols + ["prior_starts"]
                    ),
                    train["next_" + k],
                    alpha=0.12,
                ).clip(0, 82 if k in ["appear", "starts"] else 4200)
    if predictions:
        return a
    scores = []
    for pos in "FDG":
        group = a[(a.year >= 2024) & (a.pos == pos)]
        targets = ["appear", "toi"] + (["starts"] if pos == "G" else ["ev", "pp", "pk"])
        for key in targets:
            label = {"appear": "games", "toi": "minutes"}.get(key, key)
            for arm, col in [
                ("repeat", {"appear": "gp82", "toi": "min82"}.get(key, "prior_" + key)),
                ("learned", "pred_" + key),
            ]:
                err = group[col] - group["next_" + key]
                scores.append(
                    dict(
                        pos=pos,
                        metric=label,
                        model=arm,
                        n=len(err),
                        rmse=np.sqrt((err**2).mean()),
                        bias=err.mean(),
                    )
                )
        g = group[group.recorded22.notna()]
        for arm, rate, minutes in [
            ("repeat", "live", "min82"),
            ("learned", "live", "pred_toi"),
            ("combined", "candidate", "pred_toi"),
        ]:
            err = (g[rate] * g[minutes] - g.recorded22 * g.minutes) / (60 * GPW)
            scores.append(
                dict(
                    pos=pos,
                    metric="war",
                    model=arm,
                    n=len(g),
                    rmse=np.sqrt((err**2).mean()),
                    bias=err.mean(),
                )
            )
    # Realized movement labels are used for evaluation only.
    for pos in "FDG":
        sub = a[(a.pos == pos) & (a.year >= 2024)]
        threshold = 600 if pos == "G" else 300
        for k in ["min82", "pred_toi"]:
            for label, direction in [("promotion", 1), ("decline", -1)]:
                # Prior minutes carried forward predict no role change. Use a
                # prior-trend comparator for directional identification.
                forecast = (
                    sub.pred_toi
                    if k == "pred_toi"
                    else sub.min82 + sub.trend * sub.gp82
                )
                actual = (sub.next_toi - sub.min82) * direction >= threshold
                pred = (forecast - sub.min82) * direction >= threshold
                scores.append(
                    dict(
                        pos=pos,
                        metric=label,
                        model="trend" if k == "min82" else "learned",
                        n=len(sub),
                        actual=actual.sum(),
                        predicted=pred.sum(),
                        hits=(pred & actual).sum(),
                    )
                )
    return pd.DataFrame(scores)


def partial(df, g):
    rows = []
    future = []
    annual_errors = []
    daily = g[g.year >= 2022]
    for n in CHECKS:
        first = aggregate(daily[daily.stage <= n])
        rest = aggregate(daily[daily.stage > n])
        x = features(first)
        x["common"] = first.covered / (first.covered + 400)
        x["box"] = 60 * (first.goals + first.assist) / (first.covered + 400)
        x["goal"] = 60 * first.saved / (first.covered + 400)
        for col in ["shots", "ixg", "assist", "pen", "net", "pp", "pk"]:
            x["fixed_" + col] = 60 * first[col] / (first.covered + 400)
        x["fixed_finish"] = 60 * (first.goals - first.ixg) / (first.covered + 400)
        a = df[df.recorded22.notna()].merge(
            x.add_prefix("now_").reset_index(), on=KEY, how="left"
        )
        cols = a.filter(regex="^now_").columns
        a[cols] = a[cols].fillna(0)
        a["now_prior"] = a.live * a.now_common
        for pos in "FDG":
            group = a[a.pos == pos].copy()
            skater = "shots ixg assist pen net pp pk finish".split()
            common = ["now_common", "now_prior"]
            signals = {
                "simple": common + ["now_goal" if pos == "G" else "now_box"],
                "fixed": common
                + (["now_goal"] if pos == "G" else ["now_fixed_" + c for c in skater]),
                "dynamic": common
                + (
                    [
                        "now_hirate",
                        "now_lorate",
                        "now_rebound_freq",
                        "now_rebound_skill",
                        "now_shot_signal",
                        "now_goal_rate",
                    ]
                    if pos == "G"
                    else ["now_" + c + "_rate" for c in skater]
                ),
            }
            for y in range(2024, 2027):
                tr = group[group.year < y]
                te = group[group.year == y]
                for name, columns in signals.items():
                    gain = fit(
                        tr, te, columns, tr.recorded22 - tr.live, tr.minutes**2, 0.25
                    )
                    a.loc[te.index, name] = te.live + gain
                    if name == "dynamic":
                        a.loc[te.index, "combined"] = te.candidate + gain
            # Separate untouched future components. No final-season WAR in features.
            targets = (
                {"saved": "saved"}
                if pos == "G"
                else {
                    "shots": "shots",
                    "points": "points",
                    "finishing": "finishing",
                    "net": "net",
                    "penalties": "pen",
                    "pp": "pp",
                }
            )
            rest["points"] = rest.goals + rest.assist
            rest["finishing"] = rest.goals - rest.ixg
            b = group.merge(
                rest[["covered", *targets.values()]]
                .reset_index()
                .rename(columns={k: "future_" + k for k in targets.values()}),
                on=KEY,
            )
            b = b[b.covered >= 120].copy()
            base = (
                ["live", "age", "usage", "goal_rate"]
                if pos == "G"
                else [
                    "live",
                    "age",
                    "usage",
                    "ixg_rate",
                    "assist_rate",
                    "pp_rate",
                    "net_rate",
                    "finish_rate",
                ]
            )
            for label, key in targets.items():
                b["response"] = 60 * b["future_" + key] / b.covered
                for name, cols in [
                    ("prior", base),
                    ("fixed", base + signals["fixed"]),
                    ("dynamic", base + signals["dynamic"]),
                ]:
                    for y in range(2024, 2027):
                        tr = b[b.year < y]
                        te = b[b.year == y]
                        b.loc[te.index, "pred"] = fit(
                            tr, te, cols, tr.response, tr.covered, 0.25
                        )
                    z = b[b.year >= 2024]
                    for season, chunk in z.groupby("year"):
                        annual_errors.append(
                            dict(
                                year=season,
                                checkpoint=n,
                                pos=pos,
                                signal=label,
                                model=name,
                                n=len(chunk),
                                rmse=np.sqrt(
                                    np.average(
                                        (chunk.pred - chunk.response) ** 2,
                                        weights=chunk.covered,
                                    )
                                ),
                            )
                        )
                    future.append(
                        dict(
                            checkpoint=n,
                            pos=pos,
                            signal=label,
                            model=name,
                            n=len(z),
                            rmse=np.sqrt(
                                np.average(
                                    (z.pred - z.response) ** 2, weights=z.covered
                                )
                            ),
                        )
                    )
        a = a[a.year >= 2024]
        for pos in ["ALL", "F", "D", "G"]:
            z = a if pos == "ALL" else a[a.pos == pos]
            for k in ["live", "simple", "fixed", "dynamic", "combined"]:
                if not np.isfinite(z[k]).all():
                    raise ValueError(k)
                rows.append(
                    dict(checkpoint=n, pos=pos, model=k, **metrics(z, k, "recorded22"))
                )
    return pd.DataFrame(rows), pd.DataFrame(future), pd.DataFrame(annual_errors)


def era(archive, annual, folder):
    # Retrospective normalization diagnostics using within-season context.
    a = archive.copy()
    a["live"] = 0.2 * a.recorded + 0.8 * a.reserve_conversion
    a["rate"] = a.live / a.hours
    g = a[a.pos == "G"].copy()
    league = g.groupby("year")[["ga", "hours", "faced"]].sum()
    league["scoring"] = league.ga / league.hours
    league["spread"] = g[g.hours >= 15].groupby("year").rate.std()
    league["save_pct"] = 1 - league.ga / league.faced
    clubs = {}
    for y in league.index:
        raw = load(folder / f"games-{y}.json")
        clubs[y] = raw["teams"]
        league.loc[y, "teams"] = len(clubs[y])
        league.loc[y, "location"] = sum(
            x.get("located", 0) for x in raw["shots"].values()
        ) / sum(x["faced"] for x in raw["shots"].values())
    special = annual.groupby("year")[["pp", "ev", "pk"]].sum()
    league["pp_share"] = special.pp / special.sum(axis=1)
    a["scoring"] = a.live * 3 / a.year.map(league.scoring)
    a["expansion"] = a.live * 30 / a.year.map(league.teams)
    avg = a.groupby(["year", "pos"]).live.transform("sum") / a.groupby(
        ["year", "pos"]
    ).hours.transform("sum")
    center = avg * a.hours
    past = league.spread.shift().rolling(3).mean() / league.spread
    a["dispersion"] = center + (a.live - center) * a.year.map(
        past.clip(0.7, 1.3)
    ).fillna(1).where(a.pos == "G", 1)
    a["tracking"] = center + (a.live - center) * (
        0.75 + 0.25 * a.year.map(league.location)
    ).where(a.pos == "G", 1)
    idx = pd.MultiIndex.from_arrays([a.year, a.id.astype(str)])
    pp = (annual.pp / annual.covered.clip(lower=1)).reindex(idx).fillna(0).to_numpy()
    a["special"] = a.live * (1 + pp * (0.1 / a.year.map(league.pp_share) - 1).fillna(0))
    results = []
    for y, group in a.groupby("year"):
        if y < 2012:
            continue
        prev = a[a.year == y - 1].set_index("id")
        match = group[group.id.isin(prev.index) & (group.hours >= 10)]
        match = match[prev.loc[match.id, "hours"].to_numpy() >= 10]
        for k in ["live", "scoring", "expansion", "dispersion", "tracking", "special"]:
            totals = {c: 0.0 for c in clubs[y]}
            for val, shares in zip(group[k], group.shares):
                for c, w in shares.items():
                    totals[c] += w * val
            t = pd.DataFrame(clubs[y]).T
            corr = (pd.Series(totals) / t.gp).corr(t.pts / t.gp)
            repeat = np.corrcoef(
                match[k] / match.hours, (prev[k] / prev.hours).loc[match.id]
            )[0, 1]
            results.append(
                dict(
                    year=y,
                    rate_drift=(
                        match[k] / match.hours
                        - (prev[k] / prev.hours).loc[match.id].to_numpy()
                    )
                    .abs()
                    .mean(),
                    model=k,
                    team_r=corr,
                    repeat=repeat,
                    goalie_top50=(group.nlargest(50, k).pos == "G").sum(),
                )
            )
    return league.reset_index(), pd.DataFrame(results)


def movement(tested, archive, arms):
    # Compare the largest within-position changes in WAR/60 on paired players.
    prior = archive.copy()
    prior["year"] += 1
    prior["id"] = prior.id.astype(str)
    prior["last"] = (
        (0.2 * prior.recorded + 0.8 * prior.reserve_conversion) * GPW / prior.hours
    )
    paired = tested[tested.minutes >= 600].merge(
        prior[prior.hours >= 10][KEY + ["last"]], on=KEY
    )
    rows = []
    for (year, pos), group in paired.groupby(["year", "pos"]):
        for direction in [1, -1]:
            k = max(1, round(len(group) * 0.2))
            top = lambda model: set(
                ((group[model] - group["last"]) * direction).nlargest(k).index
            )
            for name in ["live", *arms, "candidate"]:
                rows.append(
                    dict(
                        year=year,
                        pos=pos,
                        model=name,
                        direction="breakout" if direction == 1 else "decline",
                        n=len(group),
                        slots=k,
                        hits=len(top(name) & top("recorded22")),
                    )
                )
    return pd.DataFrame(rows)


def report(root, origins, folder, daily):
    df, _, archive, _, _ = replay_inputs(root, origins, folder)

    # Keep only the pregame predictors used below, plus the scoring targets.
    df = df[
        KEY
        + "pos age age2 career trend relative apart partner peers competition war21 war22 minutes recorded22".split()
    ]
    df["live"] = goalie_variant(df, 50)
    g, a = games(daily)
    if g.groupby("year").gid.nunique().tolist() != [
        1271,
        1082,
        868,
        1312,
        1312,
        1312,
        1312,
        1312,
    ]:
        raise ValueError("Incomplete game archive")
    df, arms, choice = preseason(df, a)
    fc = df[df.year == 2027][["year", "id", "pos", "live", "candidate"]].copy()
    if len(fc) != 893 or not np.isfinite(fc[["live", "candidate"]]).all().all():
        raise ValueError("Current forecast mismatch")
    fc[["live", "candidate"]] /= GPW
    fc.rename(columns={"live": "war22_per60", "candidate": "war23_per60"}, inplace=True)
    df = df[df.year <= 2026].copy()
    hist = df[df.recorded22.notna()]
    if (
        len(hist) != 3465
        or abs(metrics(hist, "live", "recorded22")["rmse"] - 1.14938669) > 1e-7
    ):
        raise ValueError("WAR 2.2 parity failure")
    tested = hist[hist.year >= 2024]
    leaderboard = compare(tested, arms)
    team = teams(df, ["live", *arms, "candidate"], origins)
    team = team[team.turnover == "all"].drop(
        columns=["mean_r", "2022", "2023", "n", "coverage"]
    )
    team["mean_r"] = team[["2024", "2025", "2026"]].mean(axis=1)
    checkpoints, future, annual_errors = partial(df, g)
    league, history = era(archive, a, folder)
    return dict(
        forecast=fc,
        movement=movement(tested, archive, arms),
        preseason=leaderboard,
        teams=team,
        selection=choice,
        workload=workload(df, a, root),
        checkpoints=checkpoints,
        future=future,
        future_annual=annual_errors,
        league=league,
        era=history,
        coverage=g.groupby("year")
        .agg(
            games=("gid", "nunique"),
            players=("id", "nunique"),
            minutes=("toi", "sum"),
            eligible_minutes=("covered", "sum"),
        )
        .reset_index(),
    )


if __name__ == "__main__":
    root, origins, folder, daily, dest = map(Path, sys.argv[1:])
    reports = report(root, origins, folder, daily)
    dest.mkdir(parents=True, exist_ok=False)
    for k, v in reports.items():
        v.to_csv(dest / f"{k}.csv", index=False, float_format="%.8f")

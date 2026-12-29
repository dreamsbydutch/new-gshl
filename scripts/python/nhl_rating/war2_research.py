"""WAR 2.0 research only. Forward-only residual fits on rated NHL returners."""

from pathlib import Path
from collections import Counter
import json, sys, hashlib
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

GPW = 6.08


def load(path):
    return json.loads(path.read_bytes())


def depth(players, pos):
    rated = sorted(
        [
            p
            for p in players
            if p["position"] == pos
            and p["goalsAboveReplacement"] is not None
            and p["minutes"] > 0
        ],
        key=lambda p: -p["minutes"],
    )
    n = len(set(t for p in players for t in p["teams"]))
    start = n * dict(F=12, D=6, G=1)[pos]

    def rate(rows):
        return (
            60
            * sum(p["goalsAboveReplacement"] for p in rows)
            / sum(p["minutes"] for p in rows)
        )

    return rate(rated[start : start + n]) - rate(rated)


def features(root, folder):
    native = load(root / "native-components-20261025-v1/dataset.json")
    if (
        native["baseSourceSha256"]
        != hashlib.sha256(
            (root / "nhl-adaptation-20261023/dataset.json").read_bytes()
        ).hexdigest()
    ):
        raise ValueError("component lineage")
    seasons = {s["year"]: s["players"] for s in native["seasons"]}
    byid = {
        y: {str(p["nhlPlayerId"]): p for p in players} for y, players in seasons.items()
    }
    rows = []
    for y in range(2017, 2028):
        o = load(folder / f"origin-{y}.json")
        if o["year"] != y:
            raise ValueError(y)
        pairdata = load(folder / f"pairs-{y-1}.json") if y >= 2020 else {}
        event = load(folder / f"{y-1}.json") if y >= 2020 else {}
        lag = byid[y - 1]
        past = {
            i: p["goalsAboveReplacement"] * 60 / (p["minutes"] + 400)
            for i, p in lag.items()
            if p["goalsAboveReplacement"] is not None
        }
        offsets = {
            p: np.mean([depth(seasons[z], p) for z in range(y - 3, y)]) for p in "FDG"
        }
        for r in o["rows"]:
            i = str(r["id"])
            pos = r["pos"]
            a = lag[i]
            b = byid.get(y, {}).get(i, {})
            if a["position"] != pos:
                raise ValueError(i)
            value = b.get("goalsAboveReplacement")
            m = b.get("minutes", 0)
            rate = value * 60 / m if value is not None and m > 0 else np.nan
            v = r["rate"] - o["refs"][pos]
            prev = byid[y - 2].get(i, {})
            c = Counter(a.get("components") or {})
            s = Counter(event.get("players", {}).get(i, {}))
            scale = 60 / (a["minutes"] + 300)
            age = a["age"] or 27

            def context(k):
                links = event.get(k, {}).get(i, {})
                return sum(past.get(q, 0) * sec for q, sec in links.items()) / max(
                    1, sum(links.values())
                )

            links = event.get("partners", {}).get(i, {})
            rows.append(
                dict(
                    year=y,
                    id=i,
                    pos=pos,
                    base=v,
                    actual=rate,
                    minutes=m,
                    dynamic=r["rate"] - offsets[pos],
                    age=age,
                    age2=(age - 27) ** 2,
                    load=a["minutes"] / a["games"],
                    career=sum(i in byid[z] for z in range(2009, y)),
                    trend=a["minutes"] / a["games"]
                    - prev.get("minutes", 0) / max(1, prev.get("games", 0)),
                    defense=c["defensiveProcess"] * scale,
                    offense=c["offensiveProcess"] * scale,
                    finish=c["finishing"] * scale,
                    penalty=c["penalties"] * scale,
                    against=s["against"] * 3600 / (s["ev"] + 18000),
                    danger=s["danger"] * 3600 / (s["ev"] + 18000),
                    suppress=(s["evx"] - s["evf"]) * 3600 / (s["ev"] + 18000),
                    pk=s["pkx"] * 3600 / (s["pk"] + 3600),
                    pkload=s["pk"] * scale,
                    apart=pairdata.get(i, {}).get("apart", 0),
                    relative=pairdata.get(i, {}).get("relative", 0),
                    peers=context("partners"),
                    competition=context("opp"),
                    partner=max(links.values(), default=0) / max(1, s["ev"]),
                    turnover=(s["takeaway"] - s["giveaway"]) * scale,
                    rush=s["rush"] * scale,
                    shots=s["attempt"] * scale,
                    ixg=s["ixg"] * scale,
                    finishing=(s["goals"] - s["ixg"]) * scale,
                    primary=s["a1"] * scale,
                    secondary=s["a2"] * scale,
                    power=s["ppx"] * 3600 / (s["pp"] + 3600),
                    pptime=s["pp"] * scale,
                    pim=(s["drawn"] - s["committed"]) * scale,
                    saving=c["saving"] * scale,
                    high=s["high"] / (s["faced"] + 200),
                    quality=s["xga"] / (s["faced"] + 200),
                    faced=s["faced"] * scale,
                    rebound=s["reb"] / (s["faced"] + 200),
                    second=(s["rebx"] - s["rebg"]) * scale,
                    fatigue=s["b2b"] * scale,
                    work=a["minutes"],
                    games=a["games"],
                )
            )
    return pd.DataFrame(rows)


GROUPS = {
    "aging": "age age2 load career trend",
    "defense": "defense against danger suppress",
    "penalty_kill": "pk pkload",
    "away_partner": "apart relative",
    "context": "peers competition partner",
    "transition_proxy": "turnover rush",
    "shooting": "shots ixg finishing finish offense",
    "assists": "primary secondary",
    "power_play": "power pptime",
    "penalties": "penalty pim",
    "goalie_quality": "saving high quality faced",
    "rebounds": "rebound second",
    "workload": "fatigue work games",
}


def applies(k, pos):
    if k == "aging":
        return True
    return (k in ("goalie_quality", "rebounds", "workload")) == (pos == "G")


# Fixed research policy for every replay year, independent of model selection.
POSITION_POLICY = {"F": "combined_dynamic", "D": "defense", "G": "goalie_quality"}
HYBRID_POLICY = {
    "F": "combined_dynamic",
    "D": "combined_dynamic",
    "G": "goalie_quality",
}
COMPARISONS = ["base", "combined_dynamic", "position_specific", "hybrid"]
REPORT_MODELS = [
    "base",
    "combined",
    "combined_dynamic",
    "selected",
    "position_specific",
    "hybrid",
]


def ranking_metrics(df):
    """Compare rank order with and without realized playing time."""
    records = []
    test = df[df.actual.notna() & (df.year >= 2022)]
    for year, g in test.groupby("year"):
        for pos in ["ALL", "F", "D", "G"]:
            a = g if pos == "ALL" else g[g.pos == pos]
            for model in COMPARISONS:
                error = (a[model] - a.actual) * a.minutes / (60 * GPW)
                projected = a[model] * a.minutes
                observed = a.actual * a.minutes
                records.append(
                    dict(
                        year=year,
                        pos=pos,
                        model=model,
                        n=len(a),
                        rmse=rmse(error),
                        bias=error.mean(),
                        mae=error.abs().mean(),
                        rate_spearman=a[model].rank().corr(a.actual.rank()),
                        war_spearman=projected.rank().corr(observed.rank()),
                        top50_hits=len(
                            set(projected.nlargest(50).index)
                            & set(observed.nlargest(50).index)
                        ),
                    )
                )
    return pd.DataFrame(records)


def score(df):
    models = ["base", "dynamic", *GROUPS, "combined", "combined_dynamic"]
    for k in models[2:]:
        df[k] = df.base
    for pos in "FDG":
        sets = {k: v.split() for k, v in GROUPS.items() if applies(k, pos)}
        sets["combined"] = sum(sets.values(), [])
        for k, cols in sets.items():
            for year in range(2022, 2028):
                tr = df[
                    (df.pos == pos)
                    & df.year.between(2020, year - 1)
                    & df.actual.notna()
                ]
                test = (df.pos == pos) & (df.year == year)
                x = tr[cols]
                model = make_pipeline(StandardScaler(), Ridge(alpha=len(tr)))
                # Predict residual rate, regularized to zero, with no free shift.
                model.set_params(ridge__fit_intercept=False)
                model.fit(
                    x,
                    tr.actual - tr.base,
                    ridge__sample_weight=tr.minutes / tr.minutes.mean(),
                )
                df.loc[test, k] += model.predict(df.loc[test, cols])
    df["combined_dynamic"] = df.combined + df.dynamic - df.base

    # Pick one arm per position on the first three replay seasons only.
    df["selected"] = df.base
    for pos in "FDG":
        a = df[(df.pos == pos) & df.actual.notna() & df.year.between(2022, 2024)]
        choices = [k for k in models if k not in GROUPS or applies(k, pos)]
        chosen = min(choices, key=lambda k: rmse((a[k] - a.actual) * a.minutes))
        future = (df.pos == pos) & (df.year >= 2025)
        df.loc[future, "selected"] = df.loc[future, chosen]
        print("Development choice", pos, chosen)
    for name, policy in [
        ("position_specific", POSITION_POLICY),
        ("hybrid", HYBRID_POLICY),
    ]:
        df[name] = np.nan
        for pos, arm in policy.items():
            mask = df.pos == pos
            df.loc[mask, name] = df.loc[mask, arm]
        if df[name].isna().any():
            raise ValueError("Incomplete position policy")
    return models + ["selected", "position_specific", "hybrid"]


def rmse(x):
    return float(np.sqrt(np.mean(np.square(x))))


def results(df, models):
    records = []
    test = df[df.actual.notna() & (df.year >= 2022)]
    for k in models:
        for p in ["ALL", "F", "D", "G"]:
            mask = (
                (test.pos == p)
                if p != "ALL"
                else test.pos.isin(
                    [q for q in "FDG" if k not in GROUPS or applies(k, q)]
                )
            )
            a = test[mask]
            if not len(a) or (p != "ALL" and k in GROUPS and not applies(k, p)):
                continue

            def err(name):
                return (a[name] - a.actual) * a.minutes / (60 * GPW)

            b, e = err("base"), err(k)
            records.append(
                dict(
                    model=k,
                    pos=p,
                    n=len(a),
                    baseline=rmse(b),
                    rmse=rmse(e),
                    mae=e.abs().mean(),
                    bias=e.mean(),
                    pct=100 * (rmse(e) / rmse(b) - 1),
                    seasons=sum(
                        rmse(e[a.year == y]) < rmse(b[a.year == y])
                        for y in range(2022, 2027)
                    ),
                    **{
                        str(y): 100 * (rmse(e[a.year == y]) / rmse(b[a.year == y]) - 1)
                        for y in range(2022, 2027)
                    },
                    recent_pct=100
                    * (rmse(e[a.year >= 2025]) / rmse(b[a.year >= 2025]) - 1),
                )
            )
    return pd.DataFrame(records)


def teams(df, models, folder):
    rows = []
    old = load(folder / "2021.json")
    for y in range(2022, 2027):
        now = load(folder / f"{y}.json")
        f = df[df.year == y].set_index("id")
        for club, t in now["teams"].items():
            previous = "ARI" if club == "UTA" and y == 2025 else club
            if previous not in old["teams"]:
                continue
            for mode, data, key in [("prior", old, previous), ("actual", now, club)]:
                minutes = pd.Series(data["minutes"][key])
                matched = minutes.index.intersection(f.index)
                stats = (
                    f.loc[matched, models].mul(minutes[matched], axis=0).sum()
                    * 82
                    / (60 * GPW * data["teams"][key]["gp"])
                )
                share = sum(
                    m
                    for i, m in now["minutes"][club].items()
                    if i not in old["minutes"][previous]
                ) / sum(now["minutes"][club].values())
                rows.append(
                    dict(
                        year=y,
                        club=club,
                        mode=mode,
                        turnover=share,
                        coverage=minutes[matched].sum() / minutes.sum(),
                        **{k: t[k] * 82 / t["gp"] for k in ["w", "pts", "gd"]},
                        xgd=t["xgd"] * 82 / t["used"],
                        **stats.to_dict(),
                    )
                )
        old = now
    teams = pd.DataFrame(rows)
    out = []
    for mode in ["prior", "actual"]:
        a = teams[teams["mode"] == mode].copy()
        high = a.turnover >= a.groupby("year").turnover.transform("median")
        for target in ["w", "pts", "gd", "xgd"]:
            for subset, mask in [("all", a.year > 0), ("high", high), ("low", ~high)]:
                # Evaluate relative strength within each season.
                b = a[mask]
                for k in models:
                    corr = [g[k].corr(g[target]) for _, g in b.groupby("year")]
                    out.append(
                        dict(
                            mode=mode,
                            target=target,
                            turnover=subset,
                            model=k,
                            n=len(b),
                            mean_r=np.mean(corr),
                            coverage=b.coverage.mean(),
                            **dict(zip(map(str, range(2022, 2027)), corr)),
                        )
                    )
    return pd.DataFrame(out)


def recorded(root, folder):
    # Descriptive check only. Allocate traded players by observed club TOI.
    data = load(root / "native-components-20261025-v1/dataset.json")
    teams = []
    for season in data["seasons"]:
        y = season["year"]
        if y < 2019:
            continue
        games = load(folder / f"{y}.json")
        rates = {
            str(p["nhlPlayerId"]): p["goalsAboveReplacement"] / p["minutes"] / GPW
            for p in season["players"]
            if p["goalsAboveReplacement"] is not None and p["minutes"] > 0
        }
        for club, t in games["teams"].items():
            minutes = games["minutes"][club]
            teams.append(
                dict(
                    year=y,
                    team="UTA" if club == "ARI" else club,
                    war=sum(rates.get(i, 0) * m for i, m in minutes.items())
                    * 82
                    / t["gp"],
                    coverage=sum(m for i, m in minutes.items() if i in rates)
                    / sum(minutes.values()),
                    w=t["w"] * 82 / t["gp"],
                    pts=t["pts"] * 82 / t["gp"],
                    gd=t["gd"] * 82 / t["gp"],
                    xgd=t["xgd"] * 82 / t["used"],
                )
            )
    frame = pd.DataFrame(teams)
    rows = []
    for lag in [0, 1]:
        past = frame[["team", "year", "war", "coverage"]].copy()
        past.year += lag
        joined = past.merge(
            frame.drop(columns=["war", "coverage"]),
            on=["team", "year"],
            validate="one_to_one",
        )
        for y, g in joined.groupby("year"):
            rows.append(
                dict(
                    target_year=y,
                    lag=lag,
                    clubs=len(g),
                    coverage=g.coverage.mean(),
                    **{
                        target: g.war.corr(g[target])
                        for target in ["w", "pts", "gd", "xgd"]
                    },
                )
            )
    return pd.DataFrame(rows)


def intervals(df):
    # Prediction intervals for rate conditional on playing, estimated only
    # from earlier forecast errors. Exposure class uses prior minutes.
    rows = []
    for p in "FDG":
        a = df[(df.pos == p) & df.actual.notna()]
        for y in range(2022, 2027):
            old = a[a.year < y]
            cut = old.work.median()
            for large in [True, False]:
                ref = old[(old.work >= cut) == large]
                test = a[(a.year == y) & ((a.work >= cut) == large)]
                q = (ref.actual - ref.base).abs().quantile(0.8, interpolation="higher")
                for k in REPORT_MODELS:
                    e = (test.actual - test[k]).abs()
                    rows.append(
                        dict(
                            year=y,
                            position=p,
                            model=k,
                            high_minutes=large,
                            n=len(e),
                            hits=int((e <= q).sum()),
                            halfwidth_war60=q / GPW,
                        )
                    )
    return pd.DataFrame(rows)


def partial_season(df, snapshot):
    # Evaluate frozen preseason forecasts only after all fits and selection.
    if (
        snapshot["seasonStartYear"] != 2026
        or snapshot["modelVersion"] != "nhl-hockey-overall-reviewed-v1"
    ):
        raise ValueError("Unexpected partial-season target")
    rows = pd.DataFrame(snapshot["rows"]).rename(
        columns={"nhlPlayerId": "id", "position": "pos"}
    )
    rows["id"] = rows.id.astype(str)
    if rows.id.duplicated().any() or (rows.minutes <= 0).any():
        raise ValueError("Invalid partial-season observation")
    scored = df.loc[df.year == 2027, ["id", "pos", *COMPARISONS]].merge(
        rows, on=["id", "pos"], validate="one_to_one"
    )
    scored["year"] = snapshot["seasonStartYear"] + 1
    scored["actual"] = scored.goalsAboveReplacement * 60 / scored.minutes
    report = ranking_metrics(scored)
    report["through"] = snapshot["through"]
    return report


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    df = features(root, folder)
    models = score(df)
    reports = dict(
        rankings=ranking_metrics(df),
        recorded=recorded(root, folder),
        players=results(df, models),
        teams=teams(df, models, folder),
        intervals=intervals(df),
    )
    forecast = df[df.year == 2027].copy()
    for k in REPORT_MODELS:
        forecast[k + "_war60"] = forecast[k] / GPW
    for p in "FDG":
        old = df[(df.pos == p) & df.actual.notna() & (df.year < 2027)]
        cut = old.work.median()
        for large in [True, False]:
            ref = old[(old.work >= cut) == large]
            margin = (ref.actual - ref.base).abs().quantile(
                0.8, interpolation="higher"
            ) / GPW
            forecast.loc[
                (forecast.pos == p) & ((forecast.work >= cut) == large),
                "margin80_war60",
            ] = margin
    reports["forecast"] = forecast[
        [
            "id",
            "pos",
            "base_war60",
            "combined_war60",
            "combined_dynamic_war60",
            "selected_war60",
            "position_specific_war60",
            "hybrid_war60",
            "margin80_war60",
        ]
    ]
    snapshot = load(
        Path(__file__).resolve().parents[3] / "src/lib/data/nhl-current-talent.json"
    )
    reports["partial"] = partial_season(df, snapshot)
    dest.mkdir()
    for name, report in reports.items():
        if report.isna().any().any():
            raise ValueError(name)
        report.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")
    print(reports["players"].query("pos=='ALL'").round(4).to_string(index=False))

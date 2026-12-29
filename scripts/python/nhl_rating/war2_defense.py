"""Offline defense calibration. Years denote season ends. Rates are goals/60."""

from pathlib import Path
import sys
import numpy as np
import pandas as pd
from war2_research import features, score, GPW, load, rmse

CORE = ["hybrid", "combined", "half_depth", "mean3", "mean5", "half_mean3", "defense"]
ROLLING = ["offset", "role", "spread", "bands"]
LOAD = [-np.inf, 16, 20, 23, np.inf]


def annual_rates(seasons):
    result = {}
    for season in seasons:
        if season["year"] > 2026:
            continue
        rows = [
            r
            for r in season["players"]
            if r["position"] == "D"
            and r["minutes"] > 0
            and r["goalsAboveReplacement"] is not None
        ]
        result[season["year"]] = (
            60
            * sum(r["goalsAboveReplacement"] for r in rows)
            / sum(r["minutes"] for r in rows)
        )
    return result


def rolling(train, test, year):
    # Fit in WAR units, with a free intercept in rate space. Use only prior
    # out-of-season errors, never in-sample ridge residuals or partial results.
    t = train[train.year.between(max(2022, year - 3), year - 1) & train.actual.notna()]
    if t.year.nunique() < 2:
        raise ValueError("Need two completed forecasts")
    m = t.minutes.to_numpy() / 60
    residual = (t.actual - t.hybrid).to_numpy()
    out = {}
    for k, field in zip(ROLLING, [None, "load", "hybrid", "bands"], strict=True):

        def design(a):
            if field == "bands":
                return np.eye(len(LOAD) - 1)[
                    pd.cut(a.load, LOAD, right=False, labels=False)
                ]
            if field is None:
                return np.ones((len(a), 1))
            return np.column_stack([np.ones(len(a)), a[field]])

        beta = np.linalg.lstsq(design(t) * m[:, None], residual * m, rcond=None)[0]
        out[k] = test.hybrid + design(test) @ beta
    return out


def evaluate(a, models, label):
    out = []
    for k in models:
        err = (a[k] - a.actual) * a.minutes / (60 * GPW)
        by_year = []
        for _, g in a.groupby("year"):
            pred = g[k] * g.minutes
            actual = g.actual * g.minutes
            by_year.append(
                (
                    pred.rank().corr(actual.rank()),
                    len(set(pred.nlargest(50).index) & set(actual.nlargest(50).index)),
                    rmse((g[k] - g.actual) * g.minutes)
                    < rmse((g.hybrid - g.actual) * g.minutes),
                )
            )
        corr, hits, wins = zip(*by_year)
        out.append(
            dict(
                period=label,
                model=k,
                n=len(a),
                rmse=rmse(err),
                mae=err.abs().mean(),
                bias=err.mean(),
                rank=np.mean(corr),
                hits=sum(hits),
                wins=sum(wins),
            )
        )
    return out


def replay(root, folder):
    df = features(root, folder)
    score(df)
    d = df[(df.pos == "D") & (df.year >= 2022)].copy()
    annual = annual_rates(
        load(root / "nhl-adaptation-20261023/dataset.json")["seasons"]
    )
    d["half_depth"] = (d.combined + d.hybrid) / 2
    for y, g in d.groupby("year"):
        ref = load(folder / f"origin-{y}.json")["refs"]["D"]
        for window in [3, 5]:
            d.loc[g.index, f"mean{window}"] = (
                g.combined + ref + np.mean([annual[z] for z in range(y - window, y)])
            )
        if y >= 2024:
            for k, v in rolling(d, g, y).items():
                d.loc[g.index, k] = v
    d["half_mean3"] = (d.hybrid + d.mean3) / 2
    snapshot = load(
        Path(__file__).resolve().parents[3] / "src/lib/data/nhl-current-talent.json"
    )
    if (
        snapshot["seasonStartYear"] != 2026
        or snapshot["modelVersion"] != "nhl-hockey-overall-reviewed-v1"
    ):
        raise ValueError("Unexpected partial season")
    rows = pd.DataFrame(snapshot["rows"]).rename(
        columns={"nhlPlayerId": "id", "position": "pos"}
    )
    rows["id"] = rows.id.astype(str)
    part = (
        d[d.year == 2027]
        .drop(columns=["actual", "minutes"])
        .merge(rows, on=["pos", "id"], validate="one_to_one")
    )
    production = load(
        Path(__file__).resolve().parents[3] / "src/lib/data/nhl-war2.json"
    )
    rates = {
        str(p["nhlPlayerId"]): p["ratePer60"]
        for p in production["rows"]
        if p["position"] == "D"
    }
    forecast = d[d.year == 2027]
    if set(forecast.id) != set(rates) or not np.allclose(
        forecast.hybrid, forecast.id.map(rates), atol=1e-10, rtol=0
    ):
        raise ValueError("Defense replay differs from production")
    if (part.minutes <= 0).any():
        raise ValueError("Invalid partial minutes")
    part["actual"] = part.goalsAboveReplacement * 60 / part.minutes
    hist = d[d.actual.notna() & (d.year < 2027)]
    all_models = CORE + ROLLING
    out = (
        evaluate(hist, CORE, "full")
        + evaluate(hist[hist.year >= 2024], all_models, "recent")
        + evaluate(part, all_models, snapshot["through"])
    )
    for y, g in hist.groupby("year"):
        out.extend(evaluate(g, all_models if y >= 2024 else CORE, str(y)))
    groups = []
    for period, g in [("full", hist), (snapshot["through"], part)]:
        for field, bins in [
            ("load", LOAD),
            ("age", [-np.inf, 24, 29, 33, np.inf]),
            ("hybrid", [-np.inf, 0, 0.1, 0.2, np.inf]),
        ]:
            for bucket, t in g.groupby(
                pd.cut(g[field], bins, right=False), observed=True
            ):
                error = (t.hybrid - t.actual) * t.minutes / (60 * GPW)
                groups.append(
                    dict(
                        period=period,
                        field=field,
                        bucket=str(bucket),
                        n=len(t),
                        bias=error.mean(),
                        rmse=rmse(error),
                        rate_bias=error.sum() * 60 / t.minutes.sum(),
                    )
                )
    return pd.DataFrame(out), pd.DataFrame(groups)


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    results, groups = replay(root, folder)
    dest.mkdir()
    for name, report in [("results", results), ("groups", groups)]:
        if report.isna().any().any():
            raise ValueError(name)
        report.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")

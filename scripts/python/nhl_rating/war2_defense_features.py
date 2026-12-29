"""Defense-only extensions of the production WAR 2.0 residual fit."""

from pathlib import Path
import sys
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from war2_research import features, score, load, GROUPS, applies, GPW
from war2_defense import evaluate

EXTRA = {
    "pairing": "main_quality reliance concentration apart_exposure",
    "matchups": "forward_quality elite_share difficult_minutes hard_pk",
    "style": "attack shutdown two_way offensive_usage",
    "pp": "pp_efficiency pp_change pp_offense pp_assists",
    "decline": "over30 old_defense old_load old_trend",
}
BASE = [c for k, v in GROUPS.items() if applies(k, "D") for c in v.split()]


def context(event, players):
    defenders = {i for i, p in players.items() if p["position"] == "D"}
    forwards = {i for i, p in players.items() if p["position"] == "F"}
    quality = {
        i: (p["goalsAboveReplacement"] or 0) * 60 / (p["minutes"] + 400)
        for i, p in players.items()
    }
    attack = {
        i: (players[i]["components"] or {}).get("offensiveProcess", 0)
        * 60
        / (players[i]["minutes"] + 400)
        for i in forwards
    }
    elite = set(
        sorted(forwards, key=lambda i: (-attack[i], i))[: round(0.2 * len(forwards))]
    )
    result = {}
    for i in defenders:
        links = {
            q: t
            for q, t in event["partners"].get(i, {}).items()
            if q in defenders and q != i
        }
        top = max(links, key=links.get, default=None)
        seconds = sum(links.values())
        weight = seconds + 7200
        opp = {q: t for q, t in event["opp"].get(i, {}).items() if q in forwards}
        denom = sum(opp.values()) + 21600
        result[i] = dict(
            main_quality=quality.get(top, 0) * links.get(top, 0) / weight,
            concentration=sum((t / weight) ** 2 for t in links.values()),
            reliance=links.get(top, 0) / weight,
            forward_quality=sum(attack[q] * t for q, t in opp.items()) / denom,
            elite_share=sum(t for q, t in opp.items() if q in elite) / denom,
        )
    return result


def enrich(d, root, folder):
    seasons = {
        s["year"]: {str(p["nhlPlayerId"]): p for p in s["players"]}
        for s in load(root / "native-components-20261025-v1/dataset.json")["seasons"]
    }
    previous = {}
    blocks = []
    for year, g in d.groupby("year", sort=True):
        event = load(folder / f"{year-1}.json")
        ctx = context(event, seasons[year - 1])
        x = pd.DataFrame([ctx[i] for i in g.id], index=g.index)
        pp = g.id.map(lambda i: event["players"].get(i, {}).get("pp", 0))
        x["pp_share"] = pp / (60 * (g.work + 300))
        x["pp_change"] = x.pp_share - g.id.map(previous).fillna(x.pp_share)
        previous = dict(zip(g.id, x.pp_share))
        blocks.append(x)
    a = pd.concat([d, pd.concat(blocks)], axis=1)
    a["apart_exposure"] = a.apart * a.reliance
    a["difficult_minutes"] = a.forward_quality * a.load
    a["hard_pk"] = a.elite_share * a.pkload
    a["attack"] = a.offense.clip(lower=0)
    a["shutdown"] = a.defense.clip(lower=0) * a.pkload
    a["two_way"] = a.attack * a.defense.clip(lower=0)
    a["offensive_usage"] = a.offense * a.load
    a["pp_efficiency"] = a.pp_share * a.power
    a["pp_offense"] = a.pp_share * a.offense
    a["pp_assists"] = a.pp_share * (a.primary + a.secondary)
    a["over30"] = (a.age - 30).clip(lower=0)
    for key in ["defense", "load", "trend"]:
        a["old_" + key] = a.over30 * a[key]
    return a


def fit(d, cols, year):
    train = d[d.year.between(2020, year - 1) & d.actual.notna()]
    test = d[d.year == year]
    model = make_pipeline(
        StandardScaler(), Ridge(alpha=len(train), fit_intercept=False)
    )
    model.fit(
        train[cols],
        train.actual - train.base,
        ridge__sample_weight=train.minutes / train.minutes.mean(),
    )
    return test.dynamic + model.predict(test[cols])


def bootstrap(g, k):
    # Resample whole player histories to preserve repeated observations.
    se = pd.DataFrame(
        {z: ((g[z] - g.actual) * g.minutes / (60 * GPW)) ** 2 for z in ["hybrid", k]}
    )
    a = se.groupby(g.id).sum().to_numpy()
    sums = a[np.random.default_rng(2027).integers(len(a), size=(5000, len(a)))].sum(
        axis=1
    )
    return np.percentile(100 * (np.sqrt(sums[:, 1] / sums[:, 0]) - 1), [2.5, 97.5])


def compare(d, arms):
    for y in range(2022, 2028):
        mask = d.year == y
        np.testing.assert_allclose(
            fit(d, BASE, y), d.loc[mask, "hybrid"], atol=1e-10, rtol=0
        )
        for k, cols in arms.items():
            d.loc[mask, k] = fit(d, cols, y)
    data = Path(__file__).resolve().parents[3] / "src/lib/data"
    rates = {
        str(p["nhlPlayerId"]): p["ratePer60"]
        for p in load(data / "nhl-war2.json")["rows"]
        if p["position"] == "D"
    }
    forecast = d[d.year == 2027]
    if set(forecast.id) != set(rates):
        raise ValueError("Forecast population mismatch")
    np.testing.assert_allclose(
        forecast.hybrid, forecast.id.map(rates), atol=1e-10, rtol=0
    )
    snapshot = load(data / "nhl-current-talent.json")
    if (
        snapshot["seasonStartYear"] != 2026
        or snapshot["modelVersion"] != "nhl-hockey-overall-reviewed-v1"
    ):
        raise ValueError("Unexpected partial season")
    rows = pd.DataFrame(snapshot["rows"]).rename(
        columns={"nhlPlayerId": "id", "position": "pos"}
    )
    rows["id"] = rows.id.astype(str)
    part = forecast.drop(columns=["actual", "minutes"]).merge(
        rows, on=["pos", "id"], validate="one_to_one"
    )
    if (part.minutes <= 0).any():
        raise ValueError("Invalid minutes")
    part["actual"] = part.goalsAboveReplacement * 60 / part.minutes
    hist = d[d.year.between(2022, 2026) & d.actual.notna()]
    models = ["hybrid", *arms]
    periods = {
        "full": hist,
        "early": hist[hist.year <= 2024],
        "recent": hist[hist.year >= 2025],
        snapshot["through"]: part,
    }
    periods.update({str(y): g for y, g in hist.groupby("year")})
    out = []
    for label, g in periods.items():
        stats = evaluate(g, models, label)
        for row in stats:
            row["change_pct"] = 100 * (row["rmse"] / stats[0]["rmse"] - 1)
        out.extend(stats)
    ci = [
        dict(model=k, low=lo, high=hi) for k in arms for lo, hi in [bootstrap(hist, k)]
    ]
    return out, ci, periods


def replay(root, folder):
    df = features(root, folder)
    score(df)
    d = enrich(df[(df.pos == "D") & (df.year >= 2020)].copy(), root, folder)
    arms = {k: [k] for k in EXTRA}
    arms["all_five"] = list(EXTRA)
    for k in EXTRA:
        arms["omit_" + k] = [j for j in EXTRA if j != k]
    configs = {
        k: BASE + [c for j in groups for c in EXTRA[j].split()]
        for k, groups in arms.items()
    }
    out, ci, periods = compare(d, configs)
    hist = periods["full"]
    subgroups = []
    # Compute thresholds before filtering to players who return.
    for k, col in [
        ("pairing", "reliance"),
        ("matchups", "elite_share"),
        ("style", "pkload"),
        ("style", "pp_share"),
        ("pp", "pp_share"),
        ("decline", "age"),
    ]:
        flag = (
            d.age >= 30
            if col == "age"
            else d[col] >= d.groupby("year")[col].transform("quantile", q=0.75)
        )
        for period, g in [("full", hist), ("recent", periods["recent"])]:
            subset = g.loc[flag.reindex(g.index)]

            def error(z):
                return np.sqrt(
                    np.mean(
                        ((subset[z] - subset.actual) * subset.minutes / (60 * GPW)) ** 2
                    )
                )

            baseline = error("hybrid")
            v = error(k)
            subgroups.append(
                dict(
                    period=period,
                    model=k,
                    group=col,
                    n=len(subset),
                    baseline=baseline,
                    rmse=v,
                    change_pct=100 * (v / baseline - 1),
                )
            )
    return pd.DataFrame(out), pd.DataFrame(ci), pd.DataFrame(subgroups)


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    results, intervals, subgroups = replay(root, folder)
    dest.mkdir()
    for name, report in [
        ("results", results),
        ("intervals", intervals),
        ("subgroups", subgroups),
    ]:
        if report.isna().any().any():
            raise ValueError(name)
        report.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")

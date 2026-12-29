"""Historical defense measurement replay, using only lagged inputs."""

from pathlib import Path
import sys
import numpy as np
import pandas as pd
from war2_research import features, score, load, GPW
from war2_defense import LOAD
from war2_defense_features import BASE, compare
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge

GROUPS = {
    "volume": ["volume"],
    "quality": ["quality", "danger_fraction"],
    "individual": ["adjusted", "chance_rate", "cost_rate"],
    "retrieval": ["take_rate", "give_rate"],
    "exit_proxy": ["advance_rate", "pressure_rate"],
    "history": ["multi_process", "multi_volume", "multi_quality", "multi_adjusted"],
}


def summary(history):
    # Entries are newest first. Pool exposure, never future appearances.
    weights = [1, 0.65, 0.4]

    def total(key):
        return sum(w * p.get(key, 0) for w, p in zip(weights, history))

    def weighted(key):
        return sum(
            w * p.get(key, 0) * p.get("seconds", 0) for w, p in zip(weights, history)
        )

    hours = total("seconds") / 3600
    attempts = total("shots")
    return dict(
        volume=(total("shots") - 45 * hours) / (hours + 5),
        quality=(total("xg") - 0.07 * attempts) / (attempts + 200),
        danger_fraction=(total("high") - 0.15 * attempts) / (attempts + 200),
        adjusted=weighted("adjusted") / max(total("seconds"), 1),
        process=60 * total("process") / (total("minutes") + 300),
    )


def measures(history):
    p = history[0]
    now = summary([p])
    pooled = summary(history)
    out = {k: now[k] for k in ["volume", "quality", "danger_fraction", "adjusted"]}
    for k in ["process", "volume", "quality", "adjusted"]:
        out["multi_" + k] = pooled[k]
    for k, key in [
        ("take", "takeaway"),
        ("give", "giveaway"),
        ("cost", "cost"),
        ("chance", "chance"),
    ]:
        out[k + "_rate"] = p.get(key, 0) / (p.get("seconds", 0) / 3600 + 5)
    for k in ["advance", "pressure"]:
        out[k + "_rate"] = p.get(k, 0) / (p.get("takeaway", 0) + 10)
    for k in ["advance", "pressure"]:
        out["pooled_" + k] = sum(a.get(k, 0) for a in history) / (
            sum(a.get("takeaway", 0) for a in history) + 10
        )
    return out


def defense_only(d, arms, archive):
    """Separate diagnostic fit for next-season defensive process, in goals."""
    data = d[d.year.between(2020, 2026) & d.actual.notna()].copy()
    data["target"] = [archive[r.year][r.id]["process"] for r in data.itertuples()]
    configs = {"existing": BASE, **arms}
    for y in range(2022, 2027):
        tr = data[data.year < y]
        test = data[data.year == y]
        for name, cols in configs.items():
            model = make_pipeline(StandardScaler(), Ridge(alpha=len(tr)))
            model.fit(
                tr[cols],
                60 * tr.target / tr.minutes,
                ridge__sample_weight=tr.minutes / tr.minutes.mean(),
            )
            data.loc[test.index, "pred_" + name] = (
                model.predict(test[cols]) * test.minutes / 60
            )
    hist = data[data.year >= 2022]
    out = []
    for period, g in [
        ("full", hist),
        ("recent", hist[hist.year >= 2025]),
        *hist.groupby("year"),
    ]:
        for name in configs:
            pred = g["pred_" + name]
            value = np.sqrt(((pred - g.target) ** 2).mean())
            if name == "existing":
                baseline = value
            out.append(
                dict(
                    period=str(period),
                    model=name,
                    n=len(g),
                    rmse_goals=value,
                    change_pct=100 * (value / baseline - 1),
                    rank=pred.rank().corr(g.target.rank()),
                )
            )
    return pd.DataFrame(out)


def workload(periods, models, through):
    rows = []
    for label in ["full", through]:
        g = periods[label]
        for band, subset in g.groupby(pd.cut(g.load, LOAD, right=False), observed=True):
            for k in models:
                e = (subset[k] - subset.actual) * subset.minutes / (60 * GPW)
                rows.append(
                    dict(
                        period=label,
                        prior_minutes=str(band),
                        model=k,
                        n=len(subset),
                        bias=e.mean(),
                        rmse=np.sqrt((e**2).mean()),
                    )
                )
    return pd.DataFrame(rows)


def replay(root, folder):
    df = features(root, folder)
    score(df)
    d = df[(df.pos == "D") & (df.year >= 2020)].copy()
    archive = {}
    coverage = []
    seasons = load(root / "native-components-20261025-v1/dataset.json")["seasons"]
    for season in seasons:
        y = season["year"]
        if not 2019 <= y <= 2026:
            continue
        a = load(folder / f"metrics-{y}.json")
        source = load(folder / f"{y}.json")
        if a["year"] != y or any(a[k] != source[k] for k in ("games", "eligible")):
            raise ValueError(y)
        players = a["players"]
        for p in season["players"]:
            i = str(p["nhlPlayerId"])
            players.setdefault(i, {}).update(
                minutes=p["minutes"],
                process=(p["components"] or {}).get("defensiveProcess", 0),
            )
        archive[y] = players
        coverage.append(
            dict(
                year=y,
                games=a["games"],
                eligible=a["eligible"],
                **{
                    k: sum(p.get(k, 0) for p in players.values())
                    for k in ("takeaway", "giveaway", "advance", "pressure", "chance")
                },
            )
        )
    x = pd.DataFrame(
        [
            measures(
                [
                    archive.get(y, {}).get(r.id, {})
                    for y in range(r.year - 1, r.year - 4, -1)
                ]
            )
            for r in d.itertuples()
        ],
        index=d.index,
    )
    if not np.isfinite(x.to_numpy()).all():
        raise ValueError("Nonfinite metrics")
    d = pd.concat(
        [d.rename(columns={"quality": "goalie_quality_input"}), x],
        axis=1,
        verify_integrity=True,
    )
    arms = {k: BASE + cols for k, cols in GROUPS.items()}
    arms["pooled_process"] = BASE + ["multi_process"]
    arms["pooled_shots"] = BASE + ["multi_volume", "multi_quality"]
    arms["pooled_lineup"] = BASE + ["multi_adjusted"]
    arms["pooled_exit"] = BASE + ["pooled_advance", "pooled_pressure"]
    arms["lineup"] = BASE + ["adjusted"]
    arms["giveaway_cost"] = BASE + ["chance_rate", "cost_rate"]
    arms["shots"] = BASE + GROUPS["volume"] + GROUPS["quality"]
    arms["transitions"] = BASE + GROUPS["retrieval"] + GROUPS["exit_proxy"]
    # Sensitivity to changes in the frequency of recorded events.
    transition_cols = GROUPS["retrieval"] + GROUPS["exit_proxy"]
    centered = d.groupby("year")[transition_cols].rank(pct=True).add_prefix("relative_")
    d = pd.concat([d, centered], axis=1)
    arms["relative_transitions"] = BASE + list(centered.columns)
    arms["all_metrics"] = BASE + sum(GROUPS.values(), [])
    arms["replace_defense"] = [
        c for c in BASE if c not in ("against", "danger", "suppress", "defense")
    ] + sum(GROUPS.values(), [])
    arms["replace_process"] = [c for c in BASE if c != "defense"] + ["multi_process"]
    predictions = {"candidate_" + k: cols for k, cols in arms.items()}
    out, ci, periods = compare(d, predictions)
    reports = {
        "results": pd.DataFrame(out),
        "intervals": pd.DataFrame(ci),
        "coverage": pd.DataFrame(coverage),
        "workload": workload(
            periods, ["hybrid", *predictions], next(k for k in periods if "-" in k)
        ),
        "defensive_process": defense_only(d, arms, archive),
    }

    for report in reports.values():
        if "model" in report:
            report["model"] = report.model.str.removeprefix("candidate_")
    return reports


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    reports = replay(root, folder)
    dest.mkdir()
    for name, report in reports.items():
        if report.isna().any().any():
            raise ValueError(name)
        report.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")

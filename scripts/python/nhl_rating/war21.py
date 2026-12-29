"""Offline WAR 2.1. Years denote season ends. Model rates are goals/60."""

from pathlib import Path
import json
import sys
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from war2_research import features, score, load, teams, GROUPS, GPW, rmse
from war2_goalie import reference_shifts
from war2_defense import evaluate
from war2_defense_features import BASE, bootstrap
from war2_defense_metrics import measures

MODELS = [
    "hybrid",
    "v21",
    "depth21",
    "plain_split",
    "defense_update",
    "blend",
    "forward_blend",
    "recenter",
    "forward_reference",
    "forward_split_blend",
]
OFFENSE = " ".join(
    GROUPS[k] for k in ["aging", "shooting", "assists", "power_play", "context"]
).split() + ["prior_attack"]
DEFENSE = BASE + [
    "adjusted",
    "multi_process",
    "multi_volume",
    "multi_quality",
    "multi_adjusted",
]
PENALTY = "age age2 load career penalty pim prior_penalty".split()


def components(p):
    c = p["components"]
    a = c["offensiveProcess"] + c["finishing"]
    b = c["defensiveProcess"]
    z = c["penalties"]
    if not np.isclose(a + b + z, p["goalsAboveReplacement"], atol=1e-8, rtol=0):
        raise ValueError("Skater components do not reconcile")
    return a, b, z


def annual(players, pos):
    good = [
        p
        for p in players
        if p["position"] == pos
        and p["minutes"] > 0
        and p["goalsAboveReplacement"] is not None
    ]
    return (
        60
        * sum(p["goalsAboveReplacement"] for p in good)
        / sum(p["minutes"] for p in good)
    )


def prepare(root, folder):
    df = features(root, folder)
    score(df)
    df = df[df.year >= 2020].copy()
    seasons = {
        s["year"]: s["players"]
        for s in load(root / "native-components-20261025-v1/dataset.json")["seasons"]
    }
    rates = {
        pos: {y: annual(rows, pos) for y, rows in seasons.items()} for pos in "FDG"
    }
    archive = {}
    for y in range(2019, 2027):
        events = load(folder / f"metrics-{y}.json")
        src = load(folder / f"{y}.json")
        if events["year"] != y or any(
            events[k] != src[k] for k in ["games", "eligible"]
        ):
            raise ValueError(y)
        archive[y] = events["players"]
        for p in seasons[y]:
            if p["position"] == "G" or p["goalsAboveReplacement"] is None:
                continue
            a, b, z = components(p)
            archive[y].setdefault(str(p["nhlPlayerId"]), {}).update(
                attack=a, process=b, discipline=z, minutes=p["minutes"]
            )
    records = []
    for row in df.itertuples():
        if row.pos == "G":
            continue
        history = [
            archive.get(y, {}).get(row.id, {})
            for y in range(row.year - 1, row.year - 4, -1)
        ]
        m = measures(history)

        def prior(k):
            def total(field):
                return sum(w * p.get(field, 0) for w, p in zip([1, 0.65, 0.4], history))

            return 60 * total(k) / (300 + total("minutes"))

        item = {k: m[k] for k in DEFENSE if k not in BASE}
        item.update(prior_attack=prior("attack"), prior_penalty=prior("discipline"))
        if pd.notna(row.actual):
            target = archive[row.year][row.id]
            for key in ["attack", "process", "discipline"]:
                item[key] = 60 * target[key] / row.minutes
            if not np.isclose(
                item["attack"] + item["process"] + item["discipline"], row.actual
            ):
                raise ValueError(row.id)
        records.append(dict(idx=row.Index, **item))
    return df.join(pd.DataFrame(records).set_index("idx")), rates


def predict(train, test, cols, target):
    model = make_pipeline(StandardScaler(), Ridge(alpha=len(train)))
    model.fit(
        train[cols],
        train[target],
        ridge__sample_weight=train.minutes / train.minutes.mean(),
    )
    return model.predict(test[cols])


def center(x, weights):
    return x - np.average(x, weights=weights)


def forecast(df, rates, folder):
    offsets = []
    for y in range(2022, 2028):
        origin = load(folder / f"origin-{y}.json")
        goalie = (df.year == y) & (df.pos == "G")
        df.loc[goalie, "hybrid"] += reference_shifts(origin, rates["G"], y)["mean3"]
        for k in MODELS[1:]:
            df.loc[goalie, k] = df.loc[goalie, "hybrid"]
        for pos in "FD":
            tr = df[(df.year < y) & (df.pos == pos) & df.actual.notna()]
            test = df[(df.year == y) & (df.pos == pos)]
            idx = test.index
            a = predict(tr, test, OFFENSE, "attack")
            b = predict(tr, test, DEFENSE, "process")
            old = predict(tr, test, BASE, "process")
            z = predict(tr, test, PENALTY, "discipline")
            ref = np.mean([rates[pos][t] for t in range(y - 3, y)])
            depth = (test.dynamic - test.base).iloc[0] - origin["refs"][pos]
            total = a + b + z
            delta = center(b - old, test.work)
            df.loc[idx, "v21"] = center(total, test.work) + ref
            df.loc[idx, "depth21"] = center(total, test.work) + depth
            df.loc[idx, "plain_split"] = center(a + old + z, test.work) + ref
            df.loc[idx, "defense_update"] = test.hybrid + delta
            df.loc[idx, "blend"] = (test.hybrid + df.loc[idx, "v21"]) / 2
            df.loc[idx, "forward_blend"] = (
                df.loc[idx, "blend"] if pos == "F" else test.hybrid
            )
            df.loc[idx, "recenter"] = center(test.hybrid, test.work) + ref
            df.loc[idx, "forward_reference"] = (
                df.loc[idx, "recenter"] if pos == "F" else test.hybrid
            )
            df.loc[idx, "forward_split_blend"] = (
                (df.loc[idx, "recenter"] + df.loc[idx, "v21"]) / 2
                if pos == "F"
                else test.hybrid
            )
            for name, v in [
                ("attack", a),
                ("process", b),
                ("discipline", z),
                ("basic_defense", old),
            ]:
                df.loc[idx, "pred_" + name] = v
            offsets.append(
                dict(
                    year=y,
                    pos=pos,
                    mean3=ref,
                    depth=depth,
                    raw_mean=np.average(total, weights=test.work),
                    adjustment=ref - np.average(total, weights=test.work),
                )
            )
    result = df[df.year >= 2022].copy()
    if (
        not np.isfinite(result[MODELS]).all().all()
        or result.duplicated(["year", "id"]).any()
    ):
        raise ValueError("Invalid forecast")
    return result, pd.DataFrame(offsets)


def partial(df, data):
    fc = df[df.year == 2027]
    deployed = load(data / "nhl-war2.json")
    if deployed["cutoffYear"] != 2026:
        raise ValueError("Unexpected cutoff")
    rates = {
        (str(p["nhlPlayerId"]), p["position"]): p["ratePer60"] for p in deployed["rows"]
    }
    if set(zip(fc.id, fc.pos)) != set(rates):
        raise ValueError("Population mismatch")
    np.testing.assert_allclose(
        fc.hybrid, [rates[r.id, r.pos] for r in fc.itertuples()], rtol=0, atol=1e-10
    )
    s = load(data / "nhl-current-talent.json")
    if (
        s["seasonStartYear"] != 2026
        or s["modelVersion"] != "nhl-hockey-overall-reviewed-v1"
    ):
        raise ValueError("Unexpected partial snapshot")
    rows = pd.DataFrame(s["rows"]).rename(
        columns={"nhlPlayerId": "id", "position": "pos"}
    )
    rows["id"] = rows.id.astype(str)
    part = fc.drop(columns=["actual", "minutes"]).merge(
        rows, on=["id", "pos"], validate="one_to_one"
    )
    if (part.minutes <= 0).any():
        raise ValueError("Invalid minutes")
    part["actual"] = part.goalsAboveReplacement * 60 / part.minutes
    return part, s["through"]


def production_artifact(df, baseline):
    """Promote only the recalibrated forward blend, preserving D and G exactly."""
    fc = df[df.year == 2027]
    rates = {(int(r.id), r.pos): float(r.forward_split_blend) for r in fc.itertuples()}
    rows = baseline["rows"]
    if (
        baseline["version"] != "nhl-war-v2"
        or baseline["cutoffYear"] != 2026
        or len(rates) != len(fc)
        or len(rates) != len(rows)
        or set(rates) != {(r["nhlPlayerId"], r["position"]) for r in rows}
    ):
        raise ValueError("Invalid WAR 2.1 baseline")
    output = []
    for r in rows:
        value = rates[r["nhlPlayerId"], r["position"]]
        if not np.isfinite(value):
            raise ValueError("Invalid WAR 2.1 rate")
        if r["position"] == "F":
            output.append({**r, "ratePer60": value})
        elif abs(value - r["ratePer60"]) > 1e-10:
            raise ValueError("WAR 2.1 changed a non-forward")
        else:
            output.append(r)
    return {**baseline, "version": "nhl-war-v2.1", "rows": output}


def replay(root, folder):
    df, rates = prepare(root, folder)
    df, offsets = forecast(df, rates, folder)
    part, date = partial(df, Path(__file__).resolve().parents[3] / "src/lib/data")
    hist = df[df.actual.notna() & (df.year < 2027)]
    reports = []
    intervals = []
    details = []
    periods = {"full": hist, "recent": hist[hist.year >= 2025], date: part}
    periods.update({str(y): g for y, g in hist.groupby("year")})
    for label, g in periods.items():
        for pos in ["ALL", "F", "D", "G"]:
            subset = g if pos == "ALL" else g[g.pos == pos]
            rows = evaluate(subset, MODELS, label)
            for row in rows:
                row.update(
                    pos=pos, change_pct=100 * (row["rmse"] / rows[0]["rmse"] - 1)
                )
                reports.append(row)
            if label == "full" and pos != "G":
                for k in MODELS[1:]:
                    lo, hi = bootstrap(subset, k)
                    intervals.append(dict(pos=pos, model=k, low=lo, high=hi))
            if label != date and pos in ("F", "D"):
                for k in ["attack", "process", "basic_defense", "discipline"]:
                    target = "process" if k == "basic_defense" else k
                    e = (subset["pred_" + k] - subset[target]) * subset.minutes / 60
                    details.append(
                        dict(
                            period=label,
                            pos=pos,
                            component=k,
                            n=len(subset),
                            rmse_goals=rmse(e),
                            bias_goals=e.mean(),
                        )
                    )
    fc = df.loc[df.year == 2027, ["id", "pos", *MODELS]].copy()
    fc[MODELS] = fc[MODELS] / GPW
    fc.rename(columns={k: k + "_war60" for k in MODELS}, inplace=True)
    robustness = []
    for y in range(2022, 2027):
        sample = hist[hist.year != y]
        errors = {
            k: rmse((sample[k] - sample.actual) * sample.minutes / (60 * GPW))
            for k in MODELS
        }
        for k, v in errors.items():
            robustness.append(
                dict(
                    omitted=y,
                    model=k,
                    rmse=v,
                    change_pct=100 * (v / errors["hybrid"] - 1),
                )
            )
    movement = []
    for k in MODELS:
        for label, g in periods.items():
            projected = (g[k] * g.minutes).nlargest(50).index
            actual = (g.actual * g.minutes).nlargest(50).index
            for pos in "FDG":
                if label in ("full", "recent"):
                    continue
                movement.append(
                    dict(
                        period=label,
                        model=k,
                        pos=pos,
                        predicted=(g.loc[projected, "pos"] == pos).sum(),
                        actual=(g.loc[actual, "pos"] == pos).sum(),
                    )
                )
    return dict(
        production=production_artifact(
            df, load(Path(__file__).resolve().parents[3] / "src/lib/data/nhl-war2.json")
        ),
        robustness=pd.DataFrame(robustness),
        top50=pd.DataFrame(movement),
        results=pd.DataFrame(reports),
        intervals=pd.DataFrame(intervals),
        components=pd.DataFrame(details),
        offsets=offsets,
        teams=teams(df, MODELS, folder),
        forecast=fc,
    )


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    reports = replay(root, folder)
    dest.mkdir()
    (dest / "nhl-war21.json").write_text(
        json.dumps(reports.pop("production"), allow_nan=False, separators=(",", ":"))
        + "\n",
        encoding="utf-8",
    )
    for name, report in reports.items():
        if report.isna().any().any():
            raise ValueError(name)
        report.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")

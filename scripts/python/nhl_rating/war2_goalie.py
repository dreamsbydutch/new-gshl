"""Offline goalie reference sensitivity for the WAR 2.0 hybrid."""

import hashlib
import json
import sys
from pathlib import Path
import pandas as pd
import numpy as np
from war2_research import features, score, teams, load, GPW, rmse

RANKS = (48, 55, 60, 64, 70, 75, 80)


def reference_shifts(pool, annual, year):
    """Changes in goals/60 relative to the unchanged rank-55 forecast."""
    rates = sorted((r["rate"] for r in pool["rows"] if r["pos"] == "G"), reverse=True)
    if (
        len(rates) < max(RANKS)
        or pool["year"] != year
        or rates[54] != pool["refs"]["G"]
    ):
        raise ValueError("Unexpected baseline")
    shifts = {f"rank{n}": rates[54] - rates[n - 1] for n in RANKS}
    for window in [3, 5, 10]:
        history = [annual[y] for y in range(year - window, year)]
        # Forecast the historical position mean on the recorded GAR scale.
        # The underlying ability forecast is centered on positional average.
        shifts[f"mean{window}"] = rates[54] + np.mean(history)
    shifts["blend5"] = shifts["mean5"] / 2
    return shifts


def evaluate(df, years, models):
    rows = []
    for segment in ["all", "starter", "backup", "depth", "boundary", "prior_low"]:
        subset = df[df.year.isin(years)]
        if segment == "prior_low":
            subset = subset[subset.work < 600]
        elif segment == "boundary":
            subset = subset[subset.pre_rank.between(51, 59)]
        elif segment != "all":
            subset = subset[subset.role == segment]
        for name in models:
            if not len(subset):
                continue
            error = (subset[name] - subset.actual) * subset.minutes / (60 * GPW)
            rows.append(
                dict(
                    segment=segment,
                    model=name,
                    n=len(subset),
                    rmse=rmse(error),
                    mae=error.abs().mean(),
                    bias=error.mean(),
                    actual_war=subset.recorded.mean(),
                    forecast_war=subset.recorded.mean() + error.mean(),
                    rate_bias=np.average(
                        subset[name] - subset.actual, weights=subset.minutes
                    )
                    / GPW,
                )
            )
    return pd.DataFrame(rows)


def comparisons(df, models):
    rows = []
    for year, g in df.groupby("year"):
        actual = g.actual * g.minutes
        for k in models:
            projected = g[k] * g.minutes
            top = projected.nlargest(50).index
            rows.append(
                dict(
                    year=year,
                    model=k,
                    all_rmse=rmse((projected - actual) / (60 * GPW)),
                    war_spearman=projected.rank().corr(actual.rank()),
                    top50_hits=len(set(top) & set(actual.nlargest(50).index)),
                    goalie_top50=int((g.loc[top, "pos"] == "G").sum()),
                    actual_goalie_top50=int(
                        (g.loc[actual.nlargest(50).index, "pos"] == "G").sum()
                    ),
                )
            )
    return pd.DataFrame(rows)


def replay(root, folder):
    data = features(root, folder)
    score(data)
    target = load(root / "nhl-adaptation-20261023/dataset.json")["seasons"]
    annual = {}
    roles = {}
    for season in target:
        y = season["year"]
        goalies = sorted(
            [
                p
                for p in season["players"]
                if p["position"] == "G"
                and p["minutes"] > 0
                and p["goalsAboveReplacement"] is not None
            ],
            key=lambda p: (-p["minutes"], p["nhlPlayerId"]),
        )
        annual[y] = (
            60
            * sum(p["goalsAboveReplacement"] for p in goalies)
            / sum(p["minutes"] for p in goalies)
        )
        # Evaluation labels only, never used by the forecasts.
        for j, p in enumerate(goalies):
            roles[y, str(p["nhlPlayerId"])] = (
                "starter" if j < 32 else "backup" if j < 64 else "depth"
            )
    data = data[data.year >= 2022].copy()
    adjustments = []
    for y in range(2022, 2028):
        pool = load(folder / f"origin-{y}.json")
        shifts = reference_shifts(pool, annual, y)
        goalies = sorted(
            [r for r in pool["rows"] if r["pos"] == "G"],
            key=lambda p: (-p["rate"], p["id"]),
        )
        ranks = {str(r["id"]): i + 1 for i, r in enumerate(goalies)}
        mask = (data.year == y) & (data.pos == "G")
        data.loc[mask, "pre_rank"] = data.loc[mask, "id"].map(ranks)
        for k, v in shifts.items():
            if k not in data:
                data[k] = data.hybrid
            data.loc[mask, k] = data.loc[mask, "hybrid"] + v
            adjustments.append(
                dict(
                    year=y,
                    model=k,
                    pool=len(goalies),
                    shift_per60=v / GPW,
                    shift_3000=v * 50 / GPW,
                )
            )
    # Exploratory sensitivity. Use only minutes known before the season.
    models = list(shifts)
    for cap in (600, 1200, 1800, 2400):
        name = f"taper{cap}"
        data[name] = data.hybrid + (data.mean3 - data.hybrid) * (data.work / cap).clip(
            0, 1
        )
        models.append(name)
    historical = data[data.actual.notna() & (data.year <= 2026)].copy()
    g = historical[historical.pos == "G"].copy()
    g["role"] = [roles[y, i] for y, i in zip(g.year, g.id)]
    g["recorded"] = g.actual * g.minutes / (60 * GPW)
    if len(g) != 335 or not np.isclose(
        rmse((g.rank55 - g.actual) * g.minutes / (60 * GPW)), 2.77211742
    ):
        raise ValueError("Hybrid replay mismatch")
    reports = {}
    for label, years in [
        ("pooled", range(2022, 2027)),
        ("early", range(2022, 2025)),
        ("recent", [2025, 2026]),
    ]:
        reports[label] = evaluate(g, years, models)
    reports["seasons"] = pd.concat(
        [evaluate(g, [y], models).assign(year=y) for y in range(2022, 2027)]
    )
    reports["forecast"] = data.loc[
        (data.year == 2027) & (data.pos == "G"), ["id", "pre_rank", "work", *models]
    ].copy()
    reports["forecast"][models] = reports["forecast"][models] / GPW
    reports["shifts"] = pd.DataFrame(adjustments)
    reports["rankings"] = comparisons(historical, models)
    reports["teams"] = teams(data, models, folder)
    snapshot = load(
        Path(__file__).resolve().parents[3] / "src/lib/data/nhl-current-talent.json"
    )
    if (
        snapshot["seasonStartYear"] != 2026
        or snapshot["modelVersion"] != "nhl-hockey-overall-reviewed-v1"
    ):
        raise ValueError("Wrong snapshot")
    rows = pd.DataFrame(snapshot["rows"]).rename(
        columns={"nhlPlayerId": "id", "position": "pos"}
    )
    rows["id"] = rows.id.astype(str)
    part = data.loc[
        data.year == 2027, ["year", "id", "pos", "pre_rank", "work", *models]
    ].merge(rows, on=["id", "pos"], validate="one_to_one")
    part["actual"] = part.goalsAboveReplacement * 60 / part.minutes
    part["recorded"] = part.goalsAboveReplacement / GPW
    part["role"] = "partial"
    reports["partial"] = evaluate(part[part.pos == "G"], [2027], models).assign(
        through=snapshot["through"]
    )
    reports["partial_rankings"] = comparisons(part, models)
    reports["robustness"] = pd.concat(
        [
            evaluate(g, [y for y in range(2022, 2027) if y != omit], models)
            .query("segment=='all'")
            .assign(excluded=omit)
            for omit in range(2022, 2027)
        ]
    )
    reports["overall"] = pd.DataFrame(
        [
            dict(
                model=k,
                n=len(historical),
                rmse=rmse(
                    (historical[k] - historical.actual)
                    * historical.minutes
                    / (60 * GPW)
                ),
                mean_rank_correlation=a.war_spearman.mean(),
                hits=a.top50_hits.sum(),
                goalies=a.goalie_top50.sum(),
                actual_goalies=a.actual_goalie_top50.sum(),
            )
            for k, a in reports["rankings"].groupby("model")
        ]
    )
    production = data.loc[data.year == 2027, ["id", "pos", "mean3"]].copy()
    production["id"] = production.id.astype(int)
    if production.id.duplicated().any() or set(production.pos) != {"F", "D", "G"}:
        raise ValueError("Invalid WAR 2.0 population")
    reports["production"] = production.sort_values("id").rename(
        columns={"id": "nhlPlayerId", "pos": "position", "mean3": "ratePer60"}
    )
    return reports


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    reports = replay(root, folder)
    artifact = {
        "version": "nhl-war-v2",
        "cutoffYear": 2026,
        "sourceSha256": hashlib.sha256(
            (root / "nhl-adaptation-20261023/dataset.json").read_bytes()
        ).hexdigest(),
        "rows": reports.pop("production").to_dict("records"),
    }
    dest.mkdir()
    (dest / "nhl-war2.json").write_text(
        json.dumps(artifact, allow_nan=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    for name, report in reports.items():
        if report.isna().any().any():
            raise ValueError(name)
        report.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")
    print(reports["pooled"].query("segment=='all'").round(4).to_string(index=False))

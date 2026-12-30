"""Walk-forward projected WAR replay. Years are season ends, rates are goals/60."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

from war21 import prepare, forecast, partial
from war22 import build
from war2_research import GPW, load, teams


def blend(rate, position, coefficients, delta):
    adjusted = (rate + (position == "G") * delta) * position.map(coefficients)
    return rate + 0.8 * (adjusted - rate)


def metrics(rows, model, target):
    error = (rows[model] - rows[target]) * rows.minutes / (60 * GPW)
    ranks, hits = [], 0
    for _, season in rows.groupby("year"):
        pred = season[model] * season.minutes
        actual = season[target] * season.minutes
        ranks.append(pred.rank().corr(actual.rank()))
        hits += len(set(pred.nlargest(50).index) & set(actual.nlargest(50).index))
    return dict(
        n=len(rows),
        rmse=np.sqrt((error**2).mean()),
        mae=error.abs().mean(),
        bias=error.mean(),
        rank=np.mean(ranks),
        hits=hits,
    )


def goalie_variant(rows, strength):
    # WAR 2.2 already contains 80% of the adjustment. Scale the difference only.
    return rows.war22.where(
        rows.pos != "G", rows.war21 + strength / 80 * (rows.war22 - rows.war21)
    )


def goalie_checks(samples, archived, df, origins):
    from itertools import product

    # Label by realized minutes across all rated goalies, before matching forecasts.
    pool = archived[archived.pos == "G"].sort_values(
        ["year", "hours", "id"], ascending=[True, False, True]
    )
    ranks = (pool.groupby("year").cumcount() + 1).set_axis(
        pd.MultiIndex.from_frame(pool[["year", "id"]])
    )
    hist = samples["full"]
    goalies = hist[hist.pos == "G"]
    order = ranks.loc[list(zip(goalies.year, goalies.id.astype(int)))].to_numpy()
    groups = {
        "starter": goalies[order <= 32],
        "backup": goalies[(order > 32) & (order <= 64)],
        "depth": goalies[order > 64],
    }
    checks = []
    strengths = [40, 45, 50, 55, 60, 80]
    for strength in strengths:
        df[f"g{strength}"] = goalie_variant(df, strength)
        for period, sample in samples.items():
            candidate = sample.assign(variant=goalie_variant(sample, strength))
            spots = matched = actual_spots = 0
            for _, season in candidate.groupby("year"):
                pred = (season.variant * season.minutes).nlargest(50).index
                actual = (season.recorded22 * season.minutes).nlargest(50).index
                spots += (season.loc[pred, "pos"] == "G").sum()
                matched += (season.loc[pred.intersection(actual), "pos"] == "G").sum()
                actual_spots += (season.loc[actual, "pos"] == "G").sum()
            for label, rows in [
                ("ALL", candidate),
                ("G", candidate[candidate.pos == "G"]),
            ]:
                checks.append(
                    dict(
                        period=period,
                        goalie_pct=strength,
                        group=label,
                        spots=spots,
                        actual_spots=actual_spots,
                        matched=matched,
                        **metrics(rows, "variant", "recorded22"),
                    )
                )
        for label, rows in groups.items():
            error = (
                (goalie_variant(rows, strength) - rows.recorded22)
                * rows.minutes
                / (60 * GPW)
            )
            checks.append(
                dict(
                    period="full",
                    goalie_pct=strength,
                    group=label,
                    n=len(rows),
                    rmse=np.sqrt((error**2).mean()),
                    mae=error.abs().mean(),
                    bias=error.mean(),
                )
            )

    # All ordered five-season paired bootstrap draws, weighted by player count.
    def resampled_rmse(pct):
        errors = (
            (goalie_variant(goalies, pct) - goalies.recorded22)
            * goalies.minutes
            / (60 * GPW)
        )
        stats = errors.pow(2).groupby(goalies.year).agg(["sum", "size"]).to_numpy()
        draws = np.array(list(product(range(len(stats)), repeat=len(stats))))
        totals = stats[draws].sum(axis=1)
        return np.sqrt(totals[:, 0] / totals[:, 1])

    center = resampled_rmse(50)
    intervals = []
    for pct in strengths:
        if pct == 50:
            continue
        diff = center - resampled_rmse(pct)
        intervals.append(
            dict(
                comparison_pct=pct,
                draws=len(diff),
                low=np.quantile(diff, 0.025),
                high=np.quantile(diff, 0.975),
                share_50_lower=(diff < 0).mean(),
            )
        )
    return dict(
        goalie_checks=pd.DataFrame(checks),
        goalie_intervals=pd.DataFrame(intervals),
        goalie_teams=teams(df, [f"g{pct}" for pct in strengths], origins),
    )


def replay_inputs(root, origins, games):
    data = Path(__file__).resolve().parents[3] / "src/lib/data"
    df, rates = prepare(root, origins)
    df, _ = forecast(df, rates, origins)
    part, date = partial(df, data)
    current = load(data / "nhl-current-talent.json")
    archived, _, audit, live = build(root, games)
    audit = audit.set_index("year")
    deployed = load(data / "nhl-war22.json")
    if live != deployed["current"] or deployed["strength"] != 0.8:
        raise ValueError("Calibration mismatch")
    df = df.rename(columns={"forward_split_blend": "war21"})
    part = part.rename(columns={"forward_split_blend": "war21"})
    saved = {
        str(r["nhlPlayerId"]): r["ratePer60"]
        for r in load(data / "nhl-war21.json")["rows"]
    }
    today = df[df.year == 2027]
    np.testing.assert_allclose(today.war21, today.id.map(saved), atol=1e-10, rtol=0)
    for year in range(2022, 2028):
        # No target-season saving rate enters a preseason prediction.
        past = audit.loc[year - 3 : year - 1, "gap"].mean()
        if year == 2027:
            coefs, reserve, gap = (
                live,
                live["reservePer60"],
                current["goalieSavingPer60"],
            )
        else:
            row = audit.loc[year]
            coefs, reserve, gap = row.to_dict(), row.reserve, row.gap
        idx = df.year == year
        group = df[idx]
        df.loc[idx, "war22"] = blend(group.war21, group.pos, coefs, reserve - past)
        if year == 2027:
            part["war22"] = blend(part.war21, part.pos, coefs, reserve - past)
            part["recorded22"] = blend(part.actual, part.pos, coefs, reserve - gap)
        else:
            df.loc[idx, "recorded22"] = blend(
                group.actual, group.pos, coefs, reserve - gap
            )
    hist = df[df.actual.notna() & (df.year < 2027)].copy()
    recorded = archived.set_index(["year", "id"])
    expected = recorded.loc[list(zip(hist.year, hist.id.astype(int)))]
    np.testing.assert_allclose(
        hist.recorded22 * hist.minutes / (60 * GPW),
        0.2 * expected.recorded + 0.8 * expected.reserve_conversion,
        rtol=0,
        atol=1e-6,
    )
    base = metrics(hist, "war21", "actual")
    if base["n"] != 3465 or abs(base["rmse"] - 1.11514192) > 1e-7:
        raise ValueError("WAR 2.1 replay mismatch")
    return df, hist, archived, part, date


def replay(root, origins, games):
    df, hist, archived, part, date = replay_inputs(root, origins, games)
    reports = []
    samples = {"full": hist, date: part}
    for y, subset in hist.groupby("year"):
        samples[str(y)] = subset
        samples[f"omit-{y}"] = hist[hist.year != y]
    for label, sample in samples.items():
        for pos in ["ALL", "F", "D", "G"]:
            rows = sample if pos == "ALL" else sample[sample.pos == pos]
            for target in ["recorded22", "actual"]:
                for model in ["war21", "war22"]:
                    reports.append(
                        dict(
                            period=label,
                            pos=pos,
                            target=target,
                            model=model,
                            **metrics(rows, model, target),
                        )
                    )
    top = []
    for y, group in hist.groupby("year"):
        for k in ["war21", "war22", "recorded22"]:
            selected = group.loc[(group[k] * group.minutes).nlargest(50).index]
            top.append(
                dict(year=y, model=k, **{p: (selected.pos == p).sum() for p in "FDG"})
            )
    # Exploratory only. Keep skaters and the recorded target fixed at 80%.
    sensitivity = []
    for strength in [0, 20, 40, 50, 60, 80, 100]:
        for period, sample in [("full", hist), (date, part)]:
            candidate = sample.copy()
            g = candidate.pos == "G"
            candidate["variant"] = goalie_variant(candidate, strength)
            spots = sum(
                (
                    season.loc[
                        (season.variant * season.minutes).nlargest(50).index, "pos"
                    ]
                    == "G"
                ).sum()
                for _, season in candidate.groupby("year")
            )
            for pos, subset in [("ALL", candidate), ("G", candidate[g])]:
                sensitivity.append(
                    dict(
                        period=period,
                        goalie_pct=strength,
                        pos=pos,
                        goalie_spots=spots,
                        **metrics(subset, "variant", "recorded22"),
                    )
                )
    return dict(
        **goalie_checks(samples, archived, df, origins),
        goalie_grid=pd.DataFrame(sensitivity),
        results=pd.DataFrame(reports),
        top50=pd.DataFrame(top),
        teams=teams(df, ["war21", "war22"], origins),
    )


if __name__ == "__main__":
    root, origins, games, output = map(Path, sys.argv[1:])
    reports = replay(root, origins, games)
    output.mkdir(parents=True, exist_ok=False)
    for name, report in reports.items():
        report.to_csv(output / f"{name}.csv", index=False, float_format="%.8f")

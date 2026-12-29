"""Recorded WAR blend grid. No changes to production or projected WAR."""

from pathlib import Path
import sys
import numpy as np
import pandas as pd
from war22 import build, summarize, uncertainty, PERIODS

GRID = {
    (
        "recorded"
        if n == 0
        else "half" if n == 50 else "reserve_conversion" if n == 100 else f"blend{n}"
    ): n
    for n in range(0, 101, 5)
}


def blend(frame):
    data = frame.copy()
    for k, n in GRID.items():
        data[k] = frame.recorded * (1 - n / 100) + frame.reserve_conversion * (n / 100)
    np.testing.assert_allclose(data.half, frame.half, rtol=0, atol=1e-10)
    return data


def select(past):
    # Equal weight for within-season wins, points and goal differential.
    scores = past.groupby("model")[["w", "pts", "gd"]].mean().mean(axis=1)
    return max(scores.index, key=lambda k: (scores[k], -GRID[k]))


def rolling(teams):
    out = []
    same = teams[teams.lag == 0]
    for y in range(2015, 2027):
        selected = select(same[same.year.between(2012, y - 1)])
        test = same[same.year == y].set_index("model")
        for k in [*GRID, "adaptive"]:
            arm = selected if k == "adaptive" else k
            out.append(
                dict(
                    year=y,
                    model=k,
                    strength=GRID[arm],
                    **test.loc[arm, ["w", "pts", "gd"]].to_dict(),
                )
            )
    return pd.DataFrame(out)


def diagnostic(clubs, annual):
    rows = []
    for y, g in clubs.groupby("year"):
        target = g.w - g.w.mean()
        for k, n in GRID.items():
            diff = g[k] - g[k].mean() - target
            rows.append(
                dict(year=y, model=k, strength=n, win_rmse=np.sqrt((diff**2).mean()))
            )
    d = annual.merge(pd.DataFrame(rows), on=["year", "model"], validate="one_to_one")
    d["depth_rate"] = d.depth_war / d.depth_hours.replace(0, np.nan)
    return d


def replay(root, folder):
    players, clubs, audit, _ = build(root, folder)
    if len(audit) != 18:
        raise ValueError("Incomplete archive")
    p, c = blend(players), blend(clubs)
    arms = list(GRID)
    results = summarize(p, c, arms)
    summary = results["summary"]
    expected = pd.read_csv(
        Path(__file__).resolve().parents[3] / "docs/product/war22/summary.csv"
    )
    for k in ["recorded", "half", "reserve_conversion"]:
        np.testing.assert_allclose(
            summary[summary.model == k].iloc[:, 2:].values.astype(float),
            expected[expected.model == k].iloc[:, 2:].values.astype(float),
            atol=5.1e-9,
            rtol=0,
        )
    t = results["teams"]
    a = diagnostic(c, results["annual"])
    career = results["career"]
    rows = []
    for row in summary.itertuples():
        start, end = PERIODS[row.period]
        part = a[(a.model == row.model) & a.year.between(start, end)]
        rows.append(
            dict(
                strength=GRID[row.model],
                win_rmse=part.win_rmse.mean(),
                depth_abs_rate=part.depth_rate.abs().mean(),
                peak_top50=part.top50.max(),
            )
        )
    summary = pd.concat([summary, pd.DataFrame(rows)], axis=1)
    career_counts = []
    for k, n in GRID.items():
        ranked = career.sort_values([k, "id"], ascending=[False, True])
        career_counts.append(
            dict(
                strength=n,
                top10=(ranked.head(10).pos == "G").sum(),
                top50=(ranked.head(50).pos == "G").sum(),
                best_goalie=ranked.loc[ranked.pos == "G", k + "_rank"].min(),
                leader=ranked.iloc[0]["name"],
            )
        )
    summary["score"] = summary[["same_w", "same_pts", "same_gd"]].mean(axis=1)
    differences = []
    annual_scores = (
        t[t.lag == 0]
        .groupby(["year", "model"])[["w", "pts", "gd"]]
        .mean()
        .mean(axis=1)
        .unstack()
    )
    draws = np.random.default_rng(22).integers(
        len(annual_scores), size=(10000, len(annual_scores))
    )
    for anchor in ["recorded", "half", "blend80"]:
        for k in arms:
            delta = (annual_scores[k] - annual_scores[anchor]).to_numpy()
            lo, hi = np.percentile(delta[draws].mean(axis=1), [2.5, 97.5])
            differences.append(
                dict(
                    strength=GRID[k],
                    reference=GRID[anchor],
                    mean=delta.mean(),
                    low=lo,
                    high=hi,
                    years_better=(delta > 1e-12).sum(),
                )
            )
    ci = pd.concat(
        [uncertainty(t, arms, k).assign(reference=k) for k in ["recorded", "half"]]
    )
    sensitivity = []
    for y in sorted(a.year.unique()):
        s = t[(t.year != y) & (t.lag == 0)]
        for k, g in s.groupby("model"):
            sensitivity.append(
                dict(
                    omitted=y,
                    strength=GRID[k],
                    score=g[["w", "pts", "gd"]].mean().mean(),
                )
            )
    return dict(
        comparison=pd.DataFrame(differences),
        summary=summary,
        annual=a,
        career=pd.DataFrame(career_counts),
        intervals=ci,
        rolling=rolling(t),
        sensitivity=pd.DataFrame(sensitivity),
        teams=t,
    )


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    reports = replay(root, folder)
    dest.mkdir()
    for name, frame in reports.items():
        if frame.isna().any().any():
            raise ValueError(name)
        frame.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")

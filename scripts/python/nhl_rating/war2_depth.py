"""Depth goalie study. Reuse the frozen hybrid, prior club usage and verified NHL outcomes."""

from pathlib import Path
import sys
from collections import Counter, defaultdict
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from war2_research import features, score, load, GPW, rmse


def roles(source):
    # Rank by dressed games, breaking ties by starts, minutes, then ID.
    first = {}
    counts = Counter()
    seen = set()
    for game in sorted(source["games"], key=lambda r: (r["date"], r["gameId"])):
        y = game["year"]
        if game["gameId"] in seen:
            raise ValueError("duplicate game")
        seen.add(game["gameId"])
        for club in game["teams"]:
            team = club["teamAbbr"]
            counts[y, team] += 1
            for p in club["dressed"]:
                first.setdefault((y, team, p["nhlPlayerId"]), counts[y, team])
    clubs = defaultdict(list)
    for a in source["observations"]:
        for t in a["teams"]:
            if t["teamGames"] != counts[a["year"], t["teamAbbr"]]:
                raise ValueError("team schedule mismatch")
            clubs[a["year"], t["teamAbbr"]].append(
                (-t["dressedGames"], -t["starts"], -t["minutes"], a["nhlPlayerId"])
            )
    ranks = {
        (y, t, row[-1]): n
        for (y, t), group in clubs.items()
        for n, row in enumerate(sorted(group), 1)
    }
    result = {}
    for a in source["observations"]:
        y, i = a["year"], a["nhlPlayerId"]
        main = max(
            a["teams"],
            key=lambda t: (t["dressedGames"], t["starts"], t["minutes"], t["teamAbbr"]),
        )
        rank = ranks[y, main["teamAbbr"], i]
        # Only late if no club dressed the goalie in its first 20 games.
        late = min(first[y, t["teamAbbr"], i] for t in a["teams"]) > 20
        result[y, str(i)] = dict(
            rank=rank,
            dressed=a["dressedGames"],
            starts=a["starts"],
            late=late,
            minutes=a["minutes"],
            played=a["gamesPlayed"],
            schedule=main["teamGames"],
        )
    return result


def policies(df):
    # Fixed alternatives change only the share of the three-year adjustment.
    share = {
        "mean3": 1.0,
        "rank55": 0.0,
        "club_half": np.where(df.reserve, 0.5, 1.0),
        "club_reset": np.where(df.reserve, 0.0, 1.0),
        "persistent_half": np.where(df.persistent, 0.5, 1.0),
        "late_half": np.where(df.reserve & df.late, 0.5, 1.0),
        "dressed_taper": (df.dressed / 30).clip(0, 1),
        "starts_taper": (df.starts / 15).clip(0, 1),
    }
    for name, weight in share.items():
        df[name] = df.hybrid + weight * df.adjustment
    df["club_zero"] = df.mean3.where(~df.reserve, 0.0)
    return [*share, "club_zero"]


def workload(df):
    # Forecast 82-game equivalent minutes including years out of the league.
    cols = ["work82", "starts82", "dressed82", "age", "age2", "career", "older82"]
    df["repeat"] = df.work82
    for year in range(2022, 2028):
        train = df.year < year
        test = df.year == year
        for name, extra in [
            ("usage", []),
            ("usage_role", ["reserve", "persistent", "late", "gap"]),
        ]:
            model = make_pipeline(StandardScaler(), Ridge(alpha=30))
            model.fit(df.loc[train, cols + extra], df.loc[train, "target82"])
            df.loc[test, name] = model.predict(df.loc[test, cols + extra]).clip(0, 4200)


def prepare(root, folder):
    history = roles(load(root / "goalie-workload-20261024/dataset.json"))
    seasons = load(root / "nhl-adaptation-20261023/dataset.json")["seasons"]
    annual = {}
    observed = {}
    depth = set()
    for s in seasons:
        y = s["year"]
        if not s["seasonComplete"] or not s["officialCohortComplete"]:
            raise ValueError("unverified history")
        players = [p for p in s["players"] if p["position"] == "G"]
        if {str(p["nhlPlayerId"]) for p in players} != {
            i for (yr, i), a in history.items() if yr == y and a["played"]
        }:
            raise ValueError(f"appearance mismatch {y}")
        rated = sorted(
            [p for p in players if p["goalsAboveReplacement"] is not None],
            key=lambda p: (-p["minutes"], p["nhlPlayerId"]),
        )
        annual[y] = (
            60
            * sum(p["goalsAboveReplacement"] for p in rated)
            / sum(p["minutes"] for p in rated)
        )
        depth.update((y, str(p["nhlPlayerId"])) for p in rated[64:])
        for p in players:
            observed[y, str(p["nhlPlayerId"])] = p
    data = features(root, folder)
    score(data)
    g = data[data.pos == "G"].copy()
    rows = []
    for y in range(2017, 2028):
        ref = load(folder / f"origin-{y}.json")["refs"]["G"]
        shift = ref + np.mean([annual[j] for j in range(y - 3, y)])
        for i in g[g.year == y].id:
            a = history[y - 1, i]
            b = history.get((y - 2, i))
            scale = 82 / a["schedule"]
            t = history.get((y, i))
            third = bool(t and t["rank"] >= 3)
            rows.append(
                dict(
                    year=y,
                    id=i,
                    adjustment=shift,
                    reserve=a["rank"] >= 3,
                    persistent=bool(a["rank"] >= 3 and b and b["rank"] >= 3),
                    late=a["late"],
                    starts=a["starts"],
                    dressed=a["dressed"],
                    gap=a["dressed"] - a["played"],
                    starts82=a["starts"] * scale,
                    dressed82=a["dressed"] * scale,
                    work82=a["minutes"] * scale,
                    older82=82 * b["minutes"] / b["schedule"] if b else 0,
                    actual_depth=(y, i) in depth,
                    actual_third=third,
                    late_third=bool(third and t["late"]),
                    target82=(
                        (82 * t["minutes"] / t["schedule"] if t else 0)
                        if y <= 2026
                        else np.nan
                    ),
                )
            )
    g = g.merge(pd.DataFrame(rows), on=["year", "id"], validate="one_to_one")
    names = policies(g)
    workload(g)
    return g, names, history, observed


def segments(df):
    return dict(
        all=df,
        prior_third=df[df.reserve],
        prior_top_two=df[~df.reserve],
        prior_persistent=df[df.persistent],
        actual_third=df[df.actual_third],
        actual_late_third=df[df.late_third],
        actual_depth=df[df.actual_depth],
        promoted=df[df.reserve & ~df.actual_third & (df.target82 > 0)],
    )


def compare(a, names):
    rows = []
    for group, b in segments(a).items():
        if not len(b):
            continue
        actual = b.actual * b.minutes / (60 * GPW)
        for name in names:
            pred = b[name] * b.minutes / (60 * GPW)
            e = pred - actual
            rows.append(
                dict(
                    group=group,
                    model=name,
                    n=len(b),
                    actual=actual.mean(),
                    pred=pred.mean(),
                    rmse=rmse(e),
                    bias=e.mean(),
                    mae=e.abs().mean(),
                    positive=(b[name] > 0).sum(),
                )
            )
    return pd.DataFrame(rows)


def study(g, names, history, observed):
    test = g[g.year.between(2022, 2026)].copy()
    rated = test[test.actual.notna()]
    if len(rated) != 335 or not np.isclose(
        rmse((rated.mean3 - rated.actual) * rated.minutes / (60 * GPW)), 2.25144340
    ):
        raise ValueError("baseline mismatch")
    out = {
        "conditional": compare(rated, names),
        "yearly": pd.concat(
            [compare(a, names).assign(year=y) for y, a in rated.groupby("year")]
        ),
    }
    totals = []
    coverage = []
    for group, b in segments(test).items():
        # Zero contribution only if verified absent. Unrated positive GP is unknown.
        known = b[b.actual.notna() | (b.target82 == 0)]
        truth = (known.actual * known.minutes / (60 * GPW)).fillna(0)
        coverage.append(
            dict(
                group=group,
                n=len(b),
                no_games=(b.target82 == 0).sum(),
                unrated=((b.target82 > 0) & b.actual.isna()).sum(),
                rated=b.actual.notna().sum(),
                minutes=b.target82.mean(),
                depth=b.actual_depth.sum(),
                dressed_third=b.actual_third.sum(),
            )
        )
        for method in ["repeat", "usage", "usage_role"]:
            for model in names:
                pred = known[model] * known[method] / (60 * GPW)
                totals.append(
                    dict(
                        group=group,
                        model=model,
                        minutes=method,
                        n=len(known),
                        minutes_rmse=rmse(b[method] - b.target82),
                        rmse=rmse(pred - truth),
                        mae=(pred - truth).abs().mean(),
                        bias=(pred - truth).mean(),
                        actual=truth.mean(),
                        pred=pred.mean(),
                    )
                )
    out["opportunity"] = pd.DataFrame(totals)
    out["coverage"] = pd.DataFrame(coverage)
    # Count actual third options omitted from the returner-only test.
    available = set(zip(test.year, test.id))
    population = []
    for (y, i), p in observed.items():
        if 2022 <= y <= 2026:
            entry = history[y, i]
            population.append(
                dict(
                    year=y,
                    role=min(entry["rank"], 3),
                    late=entry["late"],
                    forecast=(y, i) in available,
                    rated=p["goalsAboveReplacement"] is not None,
                    minutes=p["minutes"],
                )
            )
    out["population"] = (
        pd.DataFrame(population)
        .groupby(["year", "role", "late", "forecast", "rated"])
        .agg(n=("minutes", "size"), minutes=("minutes", "sum"))
        .reset_index()
    )
    cur = g[g.year == 2027].copy()
    cur["mean3_war60"] = cur.mean3 / GPW
    cur["expected_war"] = cur.mean3_war60 * cur.usage_role / 60
    out["forecast"] = cur[
        [
            "id",
            "reserve",
            "persistent",
            "dressed",
            "starts",
            "mean3_war60",
            "usage_role",
            "expected_war",
        ]
    ]
    snapshot = load(
        Path(__file__).resolve().parents[3] / "src/lib/data/nhl-current-talent.json"
    )
    if (
        snapshot["seasonStartYear"] != 2026
        or snapshot["modelVersion"] != "nhl-hockey-overall-reviewed-v1"
    ):
        raise ValueError("snapshot")
    obs = (
        pd.DataFrame(snapshot["rows"])
        .query("position=='G'")
        .rename(columns={"nhlPlayerId": "id"})
    )
    obs["id"] = obs.id.astype(str)
    part = cur.drop(columns=["minutes", "actual"]).merge(
        obs, on="id", validate="one_to_one"
    )
    part["actual"] = part.goalsAboveReplacement * 60 / part.minutes
    out["partial"] = compare(part, names).assign(through=snapshot["through"])
    return out


def shot_diagnostic(folder, history, observed, g):
    # Evaluate coverage outside the forecast population without imputing WAR.
    eligible = set(zip(g.year, g.id))
    rows = []
    for y in range(2022, 2027):
        games = load(folder / f"{y}.json")
        for (yr, i), player in observed.items():
            if y != yr:
                continue
            e = games["players"].get(i, {})
            a = history[y, i]
            rows.append(
                dict(
                    year=y,
                    role=min(a["rank"], 3),
                    late=a["late"],
                    forecast=(y, i) in eligible,
                    rated=player["goalsAboveReplacement"] is not None,
                    attempts=e.get("faced", 0),
                    xg=e.get("xga", 0),
                    goals=e.get("allowed", 0),
                )
            )
    a = pd.DataFrame(rows)
    a["covered"] = (a.attempts > 0).astype(int)
    a["n"] = 1
    a["residual"] = a.xg - a.goals
    byyear = a.groupby("year")
    a["relative"] = a.residual - a.attempts * byyear.residual.transform(
        "sum"
    ) / byyear.attempts.transform("sum")
    return (
        a.groupby(["year", "role", "late", "forecast", "rated"])[
            ["n", "covered", "attempts", "xg", "goals", "relative"]
        ]
        .sum()
        .reset_index()
    )


if __name__ == "__main__":
    root, folder, dest = map(Path, sys.argv[1:])
    g, names, history, observed = prepare(root, folder)
    reports = study(g, names, history, observed)
    reports["shots"] = shot_diagnostic(folder, history, observed, g)
    dest.mkdir()
    for name, a in reports.items():
        if a.isna().any().any():
            raise ValueError(name)
        a.to_csv(dest / (name + ".csv"), index=False, float_format="%.8f")
    print(reports["coverage"].to_string(index=False))

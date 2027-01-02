"""Compare locked-candidate preseason forecasts with later award votes. Nothing is fitted here."""
import argparse
from pathlib import Path

import pandas as pd

from hockey_candidate import TARGET, calibrate, evidence, first_model, rate, replay
from hockey_talent import AWARDS


def overlap(pool, votes, year, model):
    rows = []
    for award, pos in AWARDS.items():
        chosen = votes[(votes.year == year) & (votes.award == award)].id
        group = pool if pos is None else pool[pool.pos == pos]
        for measure in ["value", "defense"] if award == "Selke" else ["value"]:
            top = group.sort_values(measure, ascending=False).head(10).index
            rows.append(dict(year=year, model=model, award=award, measure=measure,
                             entries=len(chosen), hits=int(chosen.isin(top).sum())))
    return rows


def run(root):
    seasons = evidence(root, range(2019, TARGET))
    _, forecasts, past = replay(seasons)
    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/award-votes.csv")
    rows = []
    for year in range(2024, TARGET):
        slopes = calibrate(past[past.year < year])
        hours = seasons[year-1]["frame"].groupby("pos").hours.quantile(.75)
        f = forecasts[year][0]
        f = f[f.last_seen == year-1].copy()
        f["value"] = rate(f, slopes)*f.pos.map(hours)
        first = first_model(root, year)
        first["value"], first["defense"] = first.skill_goals, first.defense_rate
        rows += overlap(f, votes, year, "candidate")+overlap(first, votes, year, "first_model")
    t = pd.DataFrame(rows)
    t.to_csv(root/"hockey-evidence/candidate/votes.csv", index=False)
    print(t.groupby(["award", "measure", "model"])[["hits", "entries"]].sum().unstack())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    run(parser.parse_args().root)

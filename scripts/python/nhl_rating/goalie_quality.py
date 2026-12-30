"""Fit the goalie quality calibration used by recorded WAR. No production writes.

Usage: goalie_quality.py NHL_RATING_ROOT WAR22_GAMES NEW_OUTPUT_JSON
"""

import json, sys
from pathlib import Path
import numpy as np
import war22


def prior_minutes(minutes, value, goals, shots):
    """Minutes at which half of a goalie's measured rate is treated as quality.

    Random-effects (method of moments) split of goals saved above the season
    average per minute into goalie differences and shot-outcome chance.
    Binomial chance slightly overstates noise because shot danger is known.
    """
    m, v = np.asarray(minutes, float), np.asarray(value, float)
    if len(m) < 2 or len(v) != len(m) or not (m > 0).all():
        raise ValueError("goalie seasons")
    p = np.sum(goals) / np.sum(shots)
    noise = np.sum(shots) / m.sum() * p * (1 - p)
    rate = v / m
    spread = (m * (rate - v.sum() / m.sum()) ** 2).sum() - (len(m) - 1) * noise
    between = spread / (m.sum() - (m**2).sum() / m.sum())
    if not between > 0:
        raise ValueError("no measurable goalie differences")
    return noise / between


def calibration(players, audit, current):
    g = players[players.pos == "G"]
    gap = g.year.map(audit.set_index("year").gap)
    value = g.gar - gap * g.hours
    return dict(
        version="nhl-goalie-quality-v1",
        priorMinutes=round(prior_minutes(g.hours * 60, value, g.ga, g.faced)),
        current=dict(
            seasonStartYear=current["seasonStartYear"],
            reservePer60=current["reservePer60"],
            G=current["G"],
        ),
        seasons=[
            dict(
                seasonStartYear=int(r.year) - 1,
                savingPer60=r.gap,
                reservePer60=r.reserve,
                G=r.G,
            )
            for r in audit.itertuples()
        ],
    )


if __name__ == "__main__":
    root, games, dest = map(Path, sys.argv[1:])
    players, _, audit, current = war22.build(root, games)
    if len(audit) != 18:
        raise ValueError("Incomplete replay")
    with dest.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(calibration(players, audit, current), f, indent=2, allow_nan=False)
        f.write("\n")

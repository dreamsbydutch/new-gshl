"""Extract defensive measurements from verified game files, without network I/O."""

from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import json, sys
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from sklearn.linear_model import Ridge
from war2_events import verified_games


def seconds(play):
    m, s = map(int, play["timeInPeriod"].split(":"))
    return 60 * m + s


def transitions(game, plays, stats):
    shots = {s["eventId"]: s for s in game["shots"] if s["situation"] == "5v5:GG"}
    for j, e in enumerate(plays):
        kind = e["typeDescKey"]
        if kind not in ("giveaway", "takeaway") or e.get("situationCode") != "1551":
            continue
        d = e.get("details", {})
        pid = d.get("playerId")
        team = d.get("eventOwnerTeamId")
        if not pid or not team or d.get("zoneCode") != "D":
            continue
        p = stats[pid]
        p[kind] += 1
        for nxt in plays[j + 1 : j + 20]:
            if (
                nxt["periodDescriptor"]["number"] != e["periodDescriptor"]["number"]
                or seconds(nxt) - seconds(e) > 10
                or nxt.get("situationCode") != "1551"
            ):
                break
            t = nxt["typeDescKey"]
            if t in ("faceoff", "stoppage", "penalty", "period-end"):
                break
            if t not in ("giveaway", "takeaway", "shot-on-goal", "missed-shot", "goal"):
                continue
            a = nxt.get("details", {})
            owner = a.get("eventOwnerTeamId")
            if not owner:
                continue
            if kind == "takeaway":
                if owner == team and a.get("zoneCode") in ("N", "O"):
                    p["advance"] += 1
                elif owner != team and a.get("zoneCode") == "O":
                    p["pressure"] += 1
            elif owner != team and nxt["eventId"] in shots:
                p["cost"] += shots[nxt["eventId"]]["xg"]
                p["chance"] += 1
            break


def adjusted(stints):
    ids = sorted({i for a, b, _, _, _ in stints for i in a + b})
    ix = {p: j for j, p in enumerate(ids)}
    n = len(ids)
    indices = []
    time = []
    xg = []
    for a, b, sec, x, y in stints:
        for us, them, v in [(a, b, y), (b, a, x)]:
            indices.extend(ix[i] for i in us)
            indices.extend(ix[i] + n for i in them)
            time.append(sec / 3600)
            xg.append(v)
    mat = csr_matrix(
        (np.ones(len(indices)), indices, np.arange(0, len(indices) + 1, 10)),
        shape=(len(time), 2 * n),
    )
    time = np.asarray(time)
    # Separate defense and opposing offense coefficients, with 10 hours of shrinkage.
    fit = Ridge(alpha=10, solver="lsqr", tol=1e-7).fit(
        mat, np.array(xg) / time, sample_weight=time
    )
    return dict(zip(ids, fit.coef_[:n]))


def extract(year):
    root, out = map(Path, sys.argv[1:3])
    players = defaultdict(Counter)
    stints = []
    count = used = 0
    for g, a in verified_games(root, year):
        count += 1
        if not g["eligible"]:
            continue
        used += 1
        transitions(g, a["plays"], players)
        for st in g["stints"]:
            if (
                st["usableForProcess"]
                and st["situation"] == "5v5:GG"
                and len(st["home"]) == len(st["away"]) == 5
                and st["seconds"] > 0
            ):
                stints.append(
                    (st["home"], st["away"], st["seconds"], st["homeXg"], st["awayXg"])
                )
                for i in st["home"] + st["away"]:
                    players[i]["seconds"] += st["seconds"]
        for s in g["shots"]:
            if (
                s["situation"] != "5v5:GG"
                or len(s["homePlayers"]) != 5
                or len(s["awayPlayers"]) != 5
            ):
                continue
            for i in s["awayPlayers" if s["home"] else "homePlayers"]:
                players[i]["shots"] += 1
                players[i]["xg"] += s["xg"]
                players[i]["high"] += int(s["xg"] >= 0.15)
    for pid, v in adjusted(stints).items():
        players[pid]["adjusted"] = float(v)
    with (out / f"metrics-{year}.json").open("x") as f:
        json.dump(
            dict(year=year, games=count, eligible=used, players=players),
            f,
            allow_nan=False,
        )
    return year, count, used, len(stints), sum(p["advance"] for p in players.values())


if __name__ == "__main__":
    with ProcessPoolExecutor(2) as pool:
        for row in pool.map(extract, map(int, sys.argv[3:])):
            print(row, flush=True)

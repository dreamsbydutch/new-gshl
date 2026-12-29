"""Measure 5v5 defense away from the most frequent teammate and relative to the bench."""

import gzip, json, sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from war2_events import digest


def pairs(y):
    root, out = map(Path, sys.argv[1:3])
    folder = root / "expanded-joint-2018-anchor-20261025-v1/prepared"
    raw = (folder / f"stints-{y}.json.gz").read_bytes()
    if (
        digest(raw)
        != json.loads((folder / f"stints-{y}-audit.json").read_bytes())[
            "outputGzipSha256"
        ]
    ):
        raise ValueError(y)
    text = gzip.decompress(raw).decode()
    decoder = json.JSONDecoder()
    idx = 1
    with_time = defaultdict(Counter)
    with_x = defaultdict(Counter)
    env = defaultdict(Counter)

    while idx < len(text) - 1:
        game, idx = decoder.raw_decode(text, idx)
        idx += 1
        if not game["eligible"]:
            continue
        dressed = defaultdict(list)
        for p in game["players"]:
            if p["position"] != "G" and p["seconds"] > 0:
                dressed[p["team"]].append(p["id"])
        for side, other in [("home", "away"), ("away", "home")]:
            total = 0
            against = 0
            for st in game["stints"]:
                if (
                    not st["usableForProcess"]
                    or len(st[side]) != 5
                    or len(st[other]) != 5
                ):
                    continue
                sec = st["seconds"]
                x = st[other + "Xg"]
                total += sec
                against += x
                for p in st[side]:
                    for q in st[side]:
                        with_time[p][q] += sec
                        with_x[p][q] += x
            for p in dressed[game[side + "Team"]]:
                env[p].update(sec=total, x=against)
    result = {}
    for p, t in with_time.items():
        best = max((q for q in t if q != p), key=t.get, default=None)
        x = with_x[p]

        def rate(a, b):
            return 3600 * a / max(b, 1)

        on = rate(x[p], t[p])
        away = t[p] - t[best]
        bench = env[p]["sec"] - t[p]
        result[p] = dict(
            apart=(rate(x[p] - x[best], away) - on) * away / (away + 7200),
            relative=(on - rate(env[p]["x"] - x[p], bench))
            * min(t[p], bench)
            / (min(t[p], bench) + 7200),
        )
    (out / f"pairs-{y}.json").write_text(json.dumps(result))
    return y, len(result)


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for r in pool.map(pairs, map(int, sys.argv[3:])):
            print(r, flush=True)

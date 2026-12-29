"""Read archived NHL regular-season games and aggregate team outcomes and shot coverage."""

import gzip, hashlib, json, sys
from pathlib import Path
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor


def season(task):
    year, files, dest = task
    clubs = defaultdict(Counter)
    appearances = defaultdict(Counter)
    shots = defaultdict(Counter)
    for gid, path, digest in files:
        raw = Path(path).read_bytes()
        if raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(gid)
        g = json.loads(raw)
        if (
            g["id"] != gid
            or g["gameType"] != 2
            or g["season"] != (year - 1) * 10000 + year
        ):
            raise ValueError(gid)
        home, away = g["homeTeam"], g["awayTeam"]
        for t, o in [(home, away), (away, home)]:
            diff = t["score"] - o["score"]
            club = t["abbrev"]
            clubs[club].update(
                gp=1,
                w=int(diff > 0),
                pts=2 if diff > 0 else int(g["periodDescriptor"]["number"] > 3),
                gd=diff,
            )
            for p in g["rosterSpots"]:
                if p["teamId"] == t["id"] and p["positionCode"] != "G":
                    appearances[p["playerId"]][club] += 1
        for e in g["plays"]:
            if (
                e["typeDescKey"] not in ("shot-on-goal", "goal")
                or e["periodDescriptor"]["periodType"] == "SO"
            ):
                continue
            a = e.get("details", {})
            i = a.get("goalieInNetId")
            if not i:
                continue
            p = shots[i]
            p["faced"] += 1
            if a.get("xCoord") is not None and a.get("yCoord") is not None:
                p["located"] += 1
                p["close"] += int(
                    (89 - abs(a["xCoord"])) ** 2 + a["yCoord"] ** 2 <= 400
                )
    if (
        sum(t["w"] for t in clubs.values()) != len(files)
        or sum(t["gd"] for t in clubs.values()) != 0
    ):
        raise ValueError(year)
    with (dest / f"games-{year}.json").open("x") as f:
        json.dump(dict(teams=clubs, appearances=appearances, shots=shots), f)
    return year, len(files)


def tasks(root, dest):
    data = json.loads((root / "goalie-workload-20261024/dataset.json").read_bytes())
    index = {Path(r["path"]).stem: r for r in data["sourceFiles"]}
    grouped = defaultdict(list)
    for game in data["games"]:
        gid = game["gameId"]
        key = hashlib.sha256(
            f"https://api-web.nhle.com/v1/gamecenter/{gid}/play-by-play".encode()
        ).hexdigest()
        meta = index[key]
        path = Path(meta["path"]).with_suffix(".bin")
        if not path.resolve().is_relative_to(root.resolve()):
            raise ValueError("archive scope")
        grouped[game["year"]].append((gid, path, meta["sha256"]))
    for year, files in grouped.items():
        if not (dest / f"games-{year}.json").exists():
            yield year, files, dest


if __name__ == "__main__":
    root, dest = map(Path, sys.argv[1:])
    dest.mkdir(exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        for row in pool.map(season, tasks(root, dest)):
            print(row, flush=True)

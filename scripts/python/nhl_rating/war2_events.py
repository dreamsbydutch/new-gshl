"""Extract lagged context and team outcomes from the local reviewed game archive."""

import gzip, hashlib, json, sys
from collections import Counter, defaultdict
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor


def digest(b):
    return hashlib.sha256(b).hexdigest()


def verified_games(root, year):
    y = year - 1
    base = root / "expanded-joint-2018-anchor-20261025-v1/prepared"
    audit = json.loads((base / f"stints-{year}-audit.json").read_bytes())
    raw = (base / f"stints-{year}.json.gz").read_bytes()
    if (
        digest(raw) != audit["outputGzipSha256"]
        or not audit["frozenAudit"]["passed"]
        or audit["frozenModelSha256"]
        != "678eaec0f3d96c7ba7faf84b198ee32ae33ea17cb8101d1c879707b15b99067c"
    ):
        raise ValueError("unverified frozen shot archive")
    cache = (
        root / f"production-20261019/cache/{y}{year}"
        if y < 2023
        else root
        / "review-20261018"
        / (f"{y}-reconstruction" if y != 2024 else "")
        / "game-cache"
    )
    text = gzip.decompress(raw).decode()
    # Stream one game at a time from the compact JSON array.
    decoder = json.JSONDecoder()
    idx = 1
    games = set()
    while idx < len(text) - 1:
        g, idx = decoder.raw_decode(text, idx)
        idx += 1
        gid = g["gameId"]
        url = f"https://api-web.nhle.com/v1/gamecenter/{gid}/play-by-play"
        key = digest(url.encode())
        meta = json.loads((cache / (key + ".json")).read_bytes())
        b = (cache / (key + ".bin")).read_bytes()
        if b[:2] == b"\x1f\x8b":
            b = gzip.decompress(b)
        a = json.loads(b)
        if (
            digest(b) != meta["sha256"]
            or a["id"] != gid
            or gid in games
            or a["season"] != y * 10000 + year
        ):
            raise ValueError(gid)
        games.add(gid)
        yield g, a
    if len(games) != audit["expectedGames"]:
        raise ValueError(year)


def extract(year):
    root, out = map(Path, sys.argv[1:3])
    games = set()
    players = defaultdict(Counter)
    teams = defaultdict(Counter)
    minutes = defaultdict(Counter)
    partners = defaultdict(Counter)
    opp = defaultdict(Counter)
    last = {}
    eligible = 0
    for g, a in verified_games(root, year):
        games.add(g["gameId"])
        sides = [a[k + "Team"] for k in ("home", "away")]
        clubs = {s["id"]: s["abbrev"] for s in sides}
        for i, s in enumerate(sides):
            t = teams[s["abbrev"]]
            diff = s["score"] - sides[1 - i]["score"]
            t.update(
                gp=1,
                w=int(diff > 0),
                pts=2 if diff > 0 else int(a["periodDescriptor"]["number"] > 3),
                gd=diff,
            )
            if g["eligible"]:
                t["used"] += 1
        for p in g["players"]:
            pid = p["id"]
            minutes[clubs[p["team"]]][pid] += p["seconds"] / 60
            if p["position"] == "G" and p["seconds"] > 0:
                import datetime

                day = datetime.date.fromisoformat(g["date"])
                last.setdefault(pid, []).append((day, p["seconds"] / 60))
        if not g["eligible"]:
            continue
        eligible += 1
        for e in a["plays"]:
            d = e.get("details", {})
            if e["periodDescriptor"]["periodType"] == "SO":
                continue
            if e["typeDescKey"] == "goal":
                for k in (1, 2):
                    if d.get(f"assist{k}PlayerId"):
                        players[d[f"assist{k}PlayerId"]][f"a{k}"] += 1
            if (
                e["typeDescKey"] in ("giveaway", "takeaway")
                and d.get("zoneCode") == "D"
                and d.get("playerId")
            ):
                players[d["playerId"]][e["typeDescKey"]] += 1
        for e in g["penalties"]:
            for k in ("drawn", "committed"):
                if e[k]:
                    players[e[k]][k] += min(5, e["minutes"])
        for st in g["stints"]:
            if not st["usableForProcess"]:
                continue
            for side, other in [("home", "away"), ("away", "home")]:
                us, them = st[side], st[other]
                sec = st["seconds"]
                for pid in us:
                    p = players[pid]
                    if len(us) < len(them):
                        p["pk"] += sec
                        p["pkx"] += st[other + "Xg"]
                    elif len(us) > len(them):
                        p["pp"] += sec
                        p["ppx"] += st[side + "Xg"]
                    elif len(us) == 5:
                        p["ev"] += sec
                        p["evx"] += st[other + "Xg"]
                        p["evf"] += st[side + "Xg"]
                        for q in us:
                            if q != pid:
                                partners[pid][q] += sec
                        for q in them:
                            opp[pid][q] += sec
        prev = None
        for s in sorted(
            g["shots"], key=lambda s: (s["period"], s["second"], s["eventId"])
        ):
            home = s["home"]
            x = s["xg"]
            team = sides[int(not home)]["abbrev"]
            other = sides[int(home)]["abbrev"]
            teams[team]["xgd"] += x
            teams[other]["xgd"] -= x
            shooter = players[s["shooter"]]
            shooter["ixg"] += x
            shooter["attempt"] += 1
            shooter["goals"] += int(s["kind"] == "GOAL")
            same = prev and prev["period"] == s["period"]
            delta = s["second"] - prev["second"] if same else 999
            defenders = s["awayPlayers" if home else "homePlayers"]
            if s["situation"] == "5v5:GG":
                for pid in defenders:
                    players[pid]["against"] += 1
                    players[pid]["danger"] += int(x >= 0.15)
                    if delta <= 10 and prev["home"] != home:
                        players[pid]["rush"] += 1
            if s["goalie"]:
                goalie = players[s["goalie"]]
                goalie["faced"] += 1
                goalie["xga"] += x
                goalie["high"] += int(x >= 0.15)
                goalie["allowed"] += int(s["kind"] == "GOAL")
                if (
                    delta <= 3
                    and prev["kind"] == "SHOT"
                    and prev["goalie"] == s["goalie"]
                    and prev["home"] == home
                ):
                    goalie["reb"] += 1
                    goalie["rebx"] += x
                    goalie["rebg"] += int(s["kind"] == "GOAL")
            prev = s
    for pid, starts in last.items():
        starts.sort()
        for (d, _), (day, m) in zip(starts, starts[1:]):
            if (day - d).days <= 1:
                players[pid]["b2b"] += m
    data = dict(
        teams=teams,
        players=players,
        minutes=minutes,
        partners=partners,
        opp=opp,
        games=len(games),
        eligible=eligible,
    )
    (out / f"{year}.json").write_text(json.dumps(data, allow_nan=False))
    return year, len(games), eligible


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for result in pool.map(extract, map(int, sys.argv[3:])):
            print(result, flush=True)

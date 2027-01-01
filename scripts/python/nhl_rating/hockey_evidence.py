"""Extract NHL observations, without player ratings, votes or contracts."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np


def observe(g, people, totals, shifts, context=None):
    if not g["eligible"]:
        return
    for p in g["players"]:
        if p["seconds"] <= 0:
            continue
        i = p["id"]
        people[i] = p["name"]
        totals[i][p["position"]] += p["seconds"]
        totals[i]["gp"] += 1
        totals[i]["time"] += p["seconds"]
    for s in g["stints"]:
        if not s["usableForProcess"] or not s["situation"].endswith(":GG"):
            continue
        if s["situation"] == "5v5:GG":
            if len(set(s["home"]+s["away"])) != 10:
                raise ValueError("Incomplete five-on-five lineup")
            shifts.append([*s["home"], *s["away"], s["seconds"], s["homeZone"],
                           s["score"], s["homeXg"], s["awayXg"], s["homeGoals"], s["awayGoals"]])
            if context is not None:
                if not s["homeGoalie"] or not s["awayGoalie"] or s["homeGoalie"] == s["awayGoalie"]:
                    raise ValueError("Missing or duplicate goalie")
                context.append([g["gameId"], int(g["date"].replace("-", "")),
                                g["homeTeam"], g["awayTeam"], s["homeGoalie"], s["awayGoalie"]])
        elif len(s["home"]) != len(s["away"]):
            pp, pk = ("home","away") if len(s["home"]) > len(s["away"]) else ("away","home")
            for side, k in [(pp,"pp"),(pk,"pk")]:
                for i in s[side]:
                    totals[i][k] += s["seconds"]
                    totals[i][k+"x"] += s[pp+"Xg"]
                    totals[i][k+"g"] += s[pp+"Goals"]


def extract(args):
    root, year, context_only = args
    base = root/"expanded-joint-2018-anchor-20261025-v1/prepared"
    audit = json.loads((base/f"stints-{year}-audit.json").read_bytes())
    raw = (base/f"stints-{year}.json.gz").read_bytes()
    if (hashlib.sha256(raw).hexdigest()!=audit["outputGzipSha256"]
            or not audit["frozenAudit"]["passed"] or audit["frozenModelSha256"] !=
            "678eaec0f3d96c7ba7faf84b198ee32ae33ea17cb8101d1c879707b15b99067c"):
        raise ValueError("Unverified shot observations")
    text = gzip.decompress(raw).decode()
    del raw
    decoder = json.JSONDecoder()
    people, totals, shifts, seen = {}, defaultdict(Counter), [], set()
    context = []
    i = eligible = 0
    while text[i] != "]":
        game, i = decoder.raw_decode(text, i+1)
        gid = game["gameId"]
        if gid in seen or gid//10000 != (year-1)*100+2:
            raise ValueError("Unexpected game")
        seen.add(gid)
        eligible += int(game["eligible"])
        observe(game, people, totals, shifts, context)
    del text
    # Raw play-by-play counts from hockey_archive.extract. No derived player values.
    events = json.loads((root/f"war-direct/verified/{year}.json").read_bytes())
    if (eligible != audit["eligible"] or len(seen)!=audit["expectedGames"]
            or events["eligible"]!=eligible or events["games"]!=len(seen)):
        raise ValueError("Game coverage mismatch")
    rows = []
    for pid, name in sorted(people.items()):
        counts = totals[pid]
        pos = max("FDG", key=lambda k: counts[k])
        if counts[pos] <= 0:
            raise ValueError("Unknown position")
        shots = events["players"].get(str(pid), {})
        stats = {k: shots.get(k,0) for k in
                 "goals ixg a1 a2 drawn committed faced xga allowed".split()}
        rows.append(dict(year=year,id=pid,name=name,pos=pos,**stats,
                         **{k:counts[k] for k in "gp time pp pk ppx pkx ppg pkg".split()}))
    folder = root/"hockey-evidence"
    if context_only:
        if (not np.array_equal(np.load(folder/f"{year}.npy", mmap_mode="r"), shifts)
                or json.loads((folder/f"{year}.json").read_bytes()) != rows):
            raise ValueError("Existing NHL evidence differs")
    else:
        np.save(folder/f"{year}.npy", np.asarray(shifts))
        (folder/f"{year}.json").write_text(json.dumps(rows))
    np.save(folder/f"context-{year}.npy", np.asarray(context, dtype=np.int64))
    return year, eligible, len(seen), len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--context-only", action="store_true",
                        help="Verify existing evidence and write only aligned goalie and team context")
    args = parser.parse_args()
    (args.root/"hockey-evidence").mkdir(exist_ok=True)
    with ProcessPoolExecutor(2) as pool:
        for result in pool.map(extract, [(args.root,y,args.context_only) for y in range(2019,2027)]):
            print(result, flush=True)

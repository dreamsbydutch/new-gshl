"""Dated NHL evidence for every eligible game, so any game can be weighted by its age.

Each season file holds one row per player-game, every five-on-five shift and every four-on-five
shift. Seasons that already have audited totals must match them exactly.
"""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import datetime
import gzip
import hashlib
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

from hockey_defense_events import kill_rows
from hockey_evidence import observe
from hockey_archive import verified_games

FIRST = 2017
NOW = 2027
STATS = ("time pp pk ppx pkx ppg pkg goals ixg a1 a2 drawn committed faced xga allowed").split()
COLUMNS = ["game", "id", "side", "pos", *STATS]      # side 1 home, -1 visitors. pos 0 F, 1 D, 2 G


def current_games(folder, cache, year):
    # The season in progress, from the nightly worker's cached reports.
    audit = json.loads((folder/f"stints-{year}-audit.json").read_bytes())
    raw = (folder/f"stints-{year}.json.gz").read_bytes()
    if hashlib.sha256(raw).hexdigest() != audit["outputGzipSha256"]:
        raise ValueError("Unverified game archive")
    text, decoder, i, seen = gzip.decompress(raw).decode(), json.JSONDecoder(), 0, 0
    while text[i] != "]":
        g, i = decoder.raw_decode(text, i+1)
        seen += 1
        url = f"https://api-web.nhle.com/v1/gamecenter/{g['gameId']}/play-by-play"
        body = (cache/(hashlib.sha256(url.encode()).hexdigest()+".bin")).read_bytes()
        yield g, json.loads(gzip.decompress(body) if body[:2] == b"\x1f\x8b" else body)
    if seen != audit["expectedGames"]:
        raise ValueError("Game coverage mismatch")


def player_games(g, plays, people):
    """One row per player who dressed, plus five-on-five shifts and their game context."""
    totals, shifts, context, names = defaultdict(Counter), [], [], {}
    observe(g, names, totals, shifts, context)
    people.update(names)
    side = {p["id"]: 1 if p["team"] == g["homeTeam"] else -1 for p in g["players"]}
    margin = 0
    for s in g["shots"]:
        goal = int(s["kind"] == "GOAL")
        totals[s["shooter"]].update(ixg=s["xg"], goals=goal)
        if s["goalie"]:
            totals[s["goalie"]].update(faced=1, xga=s["xg"], allowed=goal)
            margin += goal if s["home"] else -goal
    for p in g["penalties"]:
        for k in ("drawn", "committed"):
            if p[k]:
                totals[p[k]][k] += min(5, p["minutes"])
    for e in plays:
        if e["typeDescKey"] == "goal" and e["periodDescriptor"]["periodType"] != "SO":
            for k in (1, 2):
                who = e.get("details", {}).get(f"assist{k}PlayerId")
                if who:
                    totals[who][f"a{k}"] += 1
    rows = []
    for i, t in totals.items():
        pos = max("FDG", key=lambda k: t[k])
        # Someone credited with an event but no ice time still belongs to the season totals.
        rows.append([g["gameId"], i, side.get(i, 0), "FDG".index(pos) if t[pos] else -1,
                     *(t[k] for k in STATS)])
    day = datetime.date.fromisoformat(g["date"]).toordinal()
    return rows, shifts, context, [g["gameId"], day, g["homeTeam"], g["awayTeam"], margin]


def net_rows(g):
    """Chance quality and goals each goalie faced, with both nets guarded: 0 at five-on-five, 1 a skater or two short.

    Shots against a power play are left out. A goalie sees about three goals a season that way, which is only luck.
    """
    faced = defaultdict(lambda: [0., 0])
    for s in g["shots"]:
        strength, _, nets = s["situation"].partition(":")
        if not s["goalie"] or nets != "GG" or s["attribution"] != "lineup":
            continue
        home, away = map(int, strength.split("v"))
        own, other = (away, home) if s["home"] else (home, away)
        if own > other or own == other != 5:
            continue
        t = faced[s["goalie"], int(own < other)]
        t[0] += s["xg"]
        t[1] += s["kind"] == "GOAL"
    return [[g["gameId"], who, k, *t] for (who, k), t in faced.items()]


def season_files(out, year, rows, shifts, context, people):
    # The season in progress in the layout the version 2 tests read.
    t = pd.DataFrame(rows, columns=COLUMNS)
    total = t.groupby("id")[STATS].sum().assign(gp=t[t.time > 0].groupby("id").size())
    pos = t[t.pos >= 0].groupby(["id", "pos"]).time.sum().unstack(fill_value=0).idxmax(axis=1)
    total = total[total.index.isin(list(people))].assign(pos=pos.map(dict(enumerate("FDG"))), year=year)
    total["name"] = total.index.map({float(k): v for k, v in people.items()})
    total.index = total.index.astype(int)
    (out/f"{year}.json").write_text(total.rename_axis("id").reset_index().to_json(orient="records", double_precision=15))
    np.save(out/f"{year}.npy", shifts)
    np.save(out/f"context-{year}.npy", context)


def collect(args):
    root, year, cache, archive = args
    folder = root/"hockey-evidence"
    source = current_games(archive, cache, year) if year == NOW else verified_games(root, year)
    people, rows, shifts, context, games, kills, nets = {}, [], [], [], [], [], []
    for g, pbp in source:
        if not g["eligible"]:
            continue
        r, s, c, game = player_games(g, pbp["plays"], people)
        rows += r
        shifts += s
        context += c
        games.append(game)
        kills += kill_rows(g)
        nets += net_rows(g)
    rows, shifts, context = np.array(rows, float), np.array(shifts, float), np.array(context, np.int64)
    known = folder/"candidate" if year == NOW else folder
    if (known/f"{year}.json").exists():
        # Newer games may follow the audited ones. The audited part must not change.
        seen = np.load(known/f"context-{year}.npy")
        old = pd.DataFrame(json.loads((known/f"{year}.json").read_bytes())).set_index("id")
        new = pd.DataFrame(rows, columns=COLUMNS)
        new = new[new.game.isin(seen[:, 0])].groupby("id")[STATS].sum().reindex(old.index)
        pd.testing.assert_frame_equal(new, old[STATS].astype(float), check_dtype=False, rtol=0, atol=1e-8)
        same = np.isin(context[:, 0], seen[:, 0])
        np.testing.assert_array_equal(shifts[same], np.load(known/f"{year}.npy"))
        np.testing.assert_array_equal(context[same], seen)
    if year == NOW:
        season_files(folder/"games", year, rows, shifts, context, people)
    np.savez_compressed(folder/f"games/{year}.npz", rows=rows, shifts=shifts, context=context,
                        games=np.array(games, np.int64), kills=np.array(kills, float), nets=np.array(nets, float),
                        ids=np.array(list(people)), names=np.array(list(people.values())))
    return year, len(games), len(rows), len(shifts), len(kills), (known/f"{year}.json").exists()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    parser.add_argument("--years", type=int, nargs="+", default=list(range(FIRST, NOW+1)))
    parser.add_argument("--cache", type=Path, default=Path(os.environ.get("LOCALAPPDATA", ""))/"GSHL-hockey-2027/cache")
    parser.add_argument("--archive", type=Path, help="Folder from export-hockey-season for the current season")
    args = parser.parse_args()
    archive = args.archive or args.root/"hockey-evidence/candidate/source-2027"
    (args.root/"hockey-evidence/games").mkdir(exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        for result in pool.map(collect, [(args.root, y, args.cache, archive) for y in args.years]):
            print("year %d games %d player-games %d shifts %d kills %d matched %s" % result, flush=True)

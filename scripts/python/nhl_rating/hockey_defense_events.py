"""Collect short-handed lineups and live five-on-five sequences from audited NHL games."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path

import numpy as np

from hockey_archive import verified_games


def events(game, plays, players):
    shots = {s["eventId"]: s for s in game["shots"] if s["situation"] == "5v5:GG"}
    previous = recovery = None
    for play in plays:
        kind = play["typeDescKey"]
        if play.get("situationCode") != "1551" or kind in (
            "faceoff", "stoppage", "penalty", "period-end", "period-start"
        ):
            previous = recovery = None
            continue
        if kind not in ("giveaway", "takeaway", "shot-on-goal", "missed-shot", "goal"):
            continue
        d = play.get("details", {})
        team = d.get("eventOwnerTeamId")
        if not team:
            previous = recovery = None
            continue
        minute, second = map(int, play["timeInPeriod"].split(":"))
        time = 60 * minute + second
        period = play["periodDescriptor"]["number"]
        zone = d.get("zoneCode")
        if recovery:
            who, club, p, t = recovery
            if p == period and 0 <= time-t <= 10:
                if team == club and zone in ("N", "O") and kind != "giveaway":
                    players[who]["progress"] += 1
                if team != club and kind in ("shot-on-goal","missed-shot","goal"):
                    players[who]["lost"] += 1
            recovery = None
        shot = shots.get(play["eventId"])
        if shot and previous:
            club, p, t, turnover = previous
            if team != club and period == p and 0 < time-t <= 10:
                defending = shot["awayPlayers" if shot["home"] else "homePlayers"]
                if len(set(defending)) != 5:
                    raise ValueError("Invalid counterattack lineup")
                for pid in defending:
                    players[pid]["counter"] += 1
                    players[pid]["counter_xg"] += shot["xg"]
                    players[pid]["turnover_xg"] += shot["xg"] if turnover else 0
        if kind in ("giveaway","takeaway") and zone == "D" and d.get("playerId"):
            who = d["playerId"]
            players[who][kind] += 1
            if kind == "takeaway":
                recovery = who, team, period, time
        previous = None
        if kind in ("shot-on-goal","missed-shot") or (kind == "giveaway" and zone in ("N","O")):
            previous = team, period, time, kind == "giveaway"
        elif kind == "takeaway" and zone in ("D","N"):
            opponent = game["homeTeam"] if team == game["awayTeam"] else game["awayTeam"]
            previous = opponent, period, time, True


def kill_rows(g):
    for s in g["stints"]:
        if not s["usableForProcess"] or s["situation"] not in ("4v5:GG","5v4:GG"):
            continue
        pk, pp = ("home","away") if len(s["home"]) == 4 else ("away","home")
        if (len(s[pk]) != 4 or len(s[pp]) != 5 or len(set(s[pk]+s[pp])) != 9
                or s["seconds"] <= 0 or not s[pk+"Goalie"]):
            raise ValueError("Invalid penalty kill")
        yield [g["gameId"], g[pk+"Team"], g[pp+"Team"], *s[pk], *s[pp], s[pk+"Goalie"],
               s["seconds"], s[pp+"Xg"], s[pp+"Goals"], s["homeZone"]*(1 if pp=="home" else -1)]


def collect(args):
    root, year = args
    folder = root/"hockey-evidence"/"defense"
    stats = defaultdict(Counter)
    pk = []
    used = 0
    for g, pbp in verified_games(root,year):
        if g["eligible"]:
            used += 1
            events(g,pbp["plays"],stats)
            pk.extend(kill_rows(g))
    seen = np.load(folder.parent/f"context-{year}.npy",mmap_mode="r")
    if len(np.unique(seen[:,0])) != used:
        raise ValueError("Inconsistent eligibility")
    np.save(folder/f"pk-{year}.npy",np.asarray(pk))
    (folder/f"events-{year}.json").write_text(json.dumps(stats,sort_keys=True))
    return year,used,len(pk),sum(row["progress"] for row in stats.values())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root",type=Path)
    root = parser.parse_args().root
    (root/"hockey-evidence"/"defense").mkdir(exist_ok=True)
    with ProcessPoolExecutor(2) as pool:
        for result in pool.map(collect,[(root,y) for y in range(2019,2027)]):
            print(result,flush=True)

"""Nightly update of both hockey ratings: talent, version 3.5, and the season in progress.

install  build the nightly folder: a fixed copy of the code and of every finished season
run      download the latest games, rebuild both ratings, check them and publish
history  write the season ratings of every finished season for the app. Needed once a year

The nightly folder is separate from the working tree, so edits there change nothing until the next
install. Every file in it has a fingerprint that is checked before each run. A run starts from the
finished seasons and adds the one in progress from scratch, so nothing is carried over from the
night before. It reads public NHL reports and writes two folders on this computer. Nothing leaves the
computer unless --share names a GitHub repository, whose ratings-data branch the app reads.

Anything that goes wrong leaves the last good ratings in place, puts the reason in status.json and
log.txt, and ends with an error. A later run the same day tries again, and does nothing once the day
is done.
"""
import argparse
import base64
from concurrent.futures import ProcessPoolExecutor
from contextlib import contextmanager
import ctypes
from datetime import date, datetime, timedelta
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

import numpy as np
import pandas as pd

import hockey_games
import hockey_season
import hockey_v3 as v3
import hockey_v31 as v31
import hockey_v32 as v32
import hockey_v34 as v34
import hockey_v35 as v35
from hockey_games import FIRST, NOW
from hockey_state import load
from hockey_v3 import HALF
from hockey_v31 import rate, score, value

HERE = Path(__file__).resolve().parent
EXPORT = "commands/ratings/export-hockey-season.mts"
SHOTS = "domains/nhl/war23-frozen.json"         # the frozen shot model, read from beside the exporter
BLOCKS = ("blocks31", "blocks32", "blocks34")
NODE = ["node"]
# Lets the exporter load libraries written for older Node.
REQUIRE = "import{createRequire}from'node:module';const require=createRequire(import.meta.url);"
# The most ratings may move a night, in points: 19 of 20 players, and anyone with this many games before it.
# Ordinary nights in December 2026 reached .9 and 1.8 for the first, and 4.4 and 9.1 for the second.
MOST, ANYONE, ESTABLISHED = dict(talent=3., season=5.), dict(talent=20., season=20.), 20
SHARED = "contents/nhl-hockey-ratings.json"      # on the ratings-data branch
CLUBS = dict(zip([*range(1, 11), *range(12, 27), 28, 29, 30, 52, 53, 54, 55, 59, 68], (
    "NJD NYI NYR PHI PIT BOS BUF MTL OTT TOR CAR FLA TBL WSH CHI DET NSH STL CGY COL EDM VAN ANA DAL LAK SJS CBJ MIN "
    "WPG ARI VGK SEA UTA UTA").split()))
EXCLUDED = .25                                  # share of new games that may fail the NHL report checks


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def modules(folder, name):
    """A module and everything beside it that it needs."""
    found, left = set(), [name]
    while left:
        k = left.pop()
        if k not in found and (folder/f"{k}.py").exists():
            found.add(k)
            left += re.findall(r"^\s*(?:from|import) (\w+)", (folder/f"{k}.py").read_text("utf8"), re.M)
    return sorted(found)


def finished_months(path, out, start):
    """A copy of saved monthly totals without the season in progress."""
    with np.load(path) as z:
        kept = {k: z[k] for k in z.files if k != "months" and int(k.rsplit("-", 1)[1]) < start}
        np.savez_compressed(out, **kept, months=[m for m in z["months"] if m < start])


def add_months(path, months):
    """Put the season in progress after the finished ones."""
    with np.load(path) as z:
        out = {k: z[k] for k in z.files if k != "months"}
        known = z["months"].tolist()
    if known and min(months) <= max(known):
        raise ValueError("The season in progress overlaps a finished one")
    out.update({f"{k}-{m}": x for m, b in months.items() for k, x in b.items()})
    np.savez_compressed(path, **out, months=[*known, *sorted(months)])


def fingerprints(home):
    return {p.relative_to(home).as_posix(): digest(p) for k in ("code", "base")
            for p in sorted((home/k).rglob("*")) if p.is_file() and "__pycache__" not in p.parts}


def install(source, home):
    """Build the nightly folder from the working tree and the research data. Downloaded games are kept."""
    scripts = HERE.parents[1]/"src"
    home.mkdir(parents=True, exist_ok=True)
    with only_one(home):
        if any((home/k).exists() for k in ("code", "base")) and not (home/"manifest.json").exists():
            raise ValueError(f"{home} holds something else")
        (home/"manifest.json").unlink(missing_ok=True)
        for k in ("code", "base"):
            if (home/k).exists():
                shutil.rmtree(home/k)
        code, games, seasons = home/"code", home/"base/hockey-evidence/games", home/"base/hockey-evidence/season"
        for folder in (code, games, seasons, home/"cache"):
            folder.mkdir(parents=True, exist_ok=True)
        for k in modules(HERE, Path(__file__).stem):
            shutil.copyfile(HERE/f"{k}.py", code/f"{k}.py")
        subprocess.run([*NODE, scripts.parents[1]/"node_modules/esbuild/bin/esbuild", scripts/EXPORT, "--bundle",
                        "--platform=node", "--format=esm", "--log-level=error", f"--banner:js={REQUIRE}",
                        f"--outfile={code/'export.mjs'}"], check=True)
        shutil.copyfile(scripts/SHOTS, code/Path(SHOTS).name)
        started = subprocess.run([*NODE, code/"export.mjs"], capture_output=True, text=True, encoding="utf8")
        if "Usage: --cache" not in started.stderr:
            raise RuntimeError("The exporter does not start: "+started.stderr[-500:])
        data = source/"hockey-evidence"
        for y in range(FIRST, NOW):
            shutil.copyfile(data/f"games/{y}.npz", games/f"{y}.npz")
            shutil.copyfile(data/f"season/{y}.npz", seasons/f"{y}.npz")
        start = int(load(home/"base", range(FIRST, NOW))[0][NOW-1]["games"].month.max())+1
        for k in BLOCKS:
            finished_months(data/f"games/{k}.npz", games/f"{k}.npz", start)
        # Version 3's own totals are always loaded, but only older versions use them.
        np.savez_compressed(games/"blocks.npz", columns="[]", kill_columns="[]", months=np.array([], int))
        (home/"manifest.json").write_text(json.dumps(dict(season=NOW, files=fingerprints(home)), indent=1))
    print("installed", home)


def intact(home):
    """Stop unless every installed file matches its fingerprint."""
    manifest = json.loads((home/"manifest.json").read_text())
    if manifest["season"] != NOW or manifest["files"] != fingerprints(home):
        raise ValueError("The nightly folder was changed after it was installed")


@contextmanager
def only_one(folder):
    """Hold a folder for one run. Windows lets go if the run dies."""
    with open(folder/"run.lock", "a+") as f:
        f.seek(0)
        msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        yield


def export(home, out, today, offline):
    """Shifts and shots of every finished game before today, and a record of what was found."""
    command = [*NODE, home/"code/export.mjs", "--cache", home/"cache", "--year", str(NOW), "--out", out,
               "--before", today, *([] if offline else ["--fetch"])]
    done = subprocess.run(command, capture_output=True, text=True, encoding="utf8", timeout=3*3600,
                          creationflags=subprocess.CREATE_NO_WINDOW,
                          env={**os.environ, "NODE_OPTIONS": "--use-system-ca"})
    if done.returncode:
        reason = re.findall(r"^\s*(?:\w*Error: .*)$", done.stderr, re.M)
        raise RuntimeError(reason[0].strip() if reason else "The NHL download failed")
    return json.loads((out/f"stints-{NOW}-audit.json").read_text("utf8"))


def build(root, cache, source):
    """Everything both ratings need from the season in progress, on top of the finished ones."""
    hockey_games.collect((root, NOW, cache, source))
    games = root/"hockey-evidence/games"
    with ProcessPoolExecutor(2) as pool:
        season = pool.submit(hockey_season.collect, (root, NOW))
        pool.submit(v3.save_states, (root, float(HALF))).result()
        older = {k: pool.submit(v.project, (root, NOW)) for k, v in (("blocks31", v31), ("blocks32", v32))}
        for k, x in older.items():
            add_months(games/f"{k}.npz", x.result())
        season.result()
    v34.save_evidence(root)
    with ProcessPoolExecutor(1) as pool:        # this step changes which table its process reads
        add_months(games/"blocks34.npz", pool.submit(v34.project, (root, NOW)).result())


def talent(root):
    """Version 3.5 as of the day after the last game. The same numbers as its `current` step, without older versions."""
    e = v34.gather(root)
    t, when = v34.version(e, root)[0], e["when"]
    m, start = len(when), int(when.index[when.year == NOW][0])
    f, minutes = t[m], e["minutes"][m]
    worth = {k: value(t[k], e["minutes"][k], v34.SCALE["balance"], v34.SCALE["fringe"]) for k in (m, start)}
    bonus = f.ev_share*f.bonus*v34.SCALE["balance"]["five"]*np.where(f.pos == "D", v34.STRETCH, 1)*minutes/60*82
    rating = {k: score(v35.lined_up(x, f.pos), v35.SCALE) for k, x in {**worth, "plain": worth[m]-bonus}.items()}
    out = pd.DataFrame(dict(name=[e["names"][i] for i in e["ids"]], pos=f.pos, rating=rating[m]), index=f.index)
    active = f.last_day >= when["first"][start]
    out["overall_rank"] = out.rating[active].rank(ascending=False, method="min")
    out["rank"] = out.rating[active].groupby(f.pos).rank(ascending=False, method="min")
    # Goals an hour above a fringe player, before positions are lined up, so lineups can be added together.
    out["goals_per_hour"] = rate(f, v34.SCALE["balance"])-f.pos.map(v34.SCALE["fringe"])
    out = out.assign(opening_rating=rating[start], bonus_points=rating[m]-rating["plain"], minutes=minutes,
                     last_day=f.last_day)[f.hours > 0]
    out["last_day"] = [date.fromordinal(int(d)).isoformat() for d in out.last_day]
    return out.rename_axis("id").sort_values("rating", ascending=False)


def season(root):
    folder = root/"hockey-evidence/season"
    hockey_season.history(root, folder)
    return pd.read_csv(folder/"this-season.csv", index_col="id").drop(columns="season")


def together(now, year):
    """Both ratings side by side for everyone who has played this season."""
    t = year[["name", "pos", "games"]].join(
        now[["rating", "overall_rank", "rank"]].rename(columns=dict(rating="talent", overall_rank="talent_rank",
                                                                    rank="talent_position_rank")))
    both = year[["rating", "overall_rank", "rank"]].rename(columns=dict(rating="season", overall_rank="season_rank",
                                                                        rank="season_position_rank"))
    return t.join(both).sort_values("talent", ascending=False)


def clubs(root, year):
    """Every club each player appeared for in a season, in order."""
    with np.load(root/f"hockey-evidence/games/{year}.npz") as z:
        rows = pd.DataFrame(z["rows"][:, :5], columns=["game", "id", "side", "pos", "time"])
        games = pd.DataFrame(z["games"], columns=["game", "day", "home", "away", "margin"])
    t = rows[(rows.time > 0) & (rows.side != 0)].merge(games, on="game").sort_values(["day", "game"])
    t["club"] = np.where(t.side > 0, t.home, t.away)
    return t.drop_duplicates(["id", "club"]).groupby("id").club.agg(lambda x: "/".join(CLUBS[int(k)] for k in x))


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)+"\n"


def for_app(now, year, club, audit):
    """What the app shows, as compact rows, best talent first. Anyone out all season keeps a talent rating.

    `rates` holds goals an hour above a fringe player, in the same order as the players.
    """
    start = date(NOW-2, 9, 1).isoformat()       # the summer before last season
    t = now[(now.last_day >= start) | now.index.isin(year.index)]
    t = t.join(year[["rating", "games", "minutes"]].add_prefix("season_")).join(club.rename("club")).fillna(dict(club=""))
    players = [[int(x.Index), x.name, x.pos, x.club, round(x.rating, 2), *(
        (round(x.season_rating, 2), int(x.season_games), round(x.season_minutes, 1)) if x.season_games > 0
        else (None, 0, None))] for x in t.itertuples()]
    return compact(dict(version="hockey-ratings-v1", season=NOW, through=audit["through"], games=audit["games"],
                        players=players, rates=[round(float(x), 4) for x in t.goals_per_hour]))


def history(root, file):
    """Finished seasons for the app, from hockey_season's own history. Rows are in order of rating."""
    t = pd.read_csv(root/"hockey-evidence/season/history.csv")
    t = t[t.season < NOW].sort_values(["season", "rating"], ascending=[True, False])
    people = t.drop_duplicates("id", keep="last").set_index("id").name
    seasons = {}
    for y, q in t.groupby("season"):
        club = clubs(root, y)
        seasons[str(y)] = [[int(i), p, club[i], round(x, 1), int(g), round(m, 1), round(v, 1)] for i, p, x, g, m, v in
                           q[["id", "pos", "rating", "games", "minutes", "value"]].itertuples(index=False)]
    names = {str(i): n for i, n in people.items()}
    file.write_text(compact(dict(version="hockey-season-ratings-v1", names=names, seasons=seasons)), "utf8", newline="\n")
    print(file, {y: len(q) for y, q in seasons.items()})


def github(*args, **more):
    """One call with the signed-in GitHub command line. Its own messages stay out of the log."""
    done = subprocess.run(["gh", "api", *args], capture_output=True, text=True, encoding="utf8", timeout=120,
                          creationflags=subprocess.CREATE_NO_WINDOW, **more)
    if done.returncode:
        if "HTTP 404" in done.stderr:
            return None
        raise RuntimeError("GitHub refused the app's file")
    return json.loads(done.stdout)


def share(text, repo):
    """Put the app's file on the ratings-data branch and read it back. An identical file is left alone."""
    place = f"repos/{repo}/{SHARED}"

    def live():
        found = github(f"{place}?ref=ratings-data")
        return found and found["sha"], found and base64.b64decode(found["content"]).decode("utf8")
    sha, old = live()
    if old == text:
        return
    through = json.loads(text)["through"]
    if old and json.loads(old)["through"] > through:
        raise RuntimeError("The app already has newer ratings")
    github(place, "--method", "PUT", "--input", "-", input=json.dumps(dict(
        branch="ratings-data", message=f"Hockey ratings through {through}", **(dict(sha=sha) if sha else {}),
        content=base64.b64encode(text.encode()).decode())))
    if live()[1] != text:
        raise RuntimeError("The app's file did not read back correctly")


def moves(new, old):
    """How far everyone's ratings moved."""
    return (new[list(MOST)]-old[list(MOST)]).abs().dropna()


def problems(new, audit, old, last):
    """Reasons not to publish. `old` and `last` are the published ratings and their status, if any."""
    out = []
    if new.index.has_duplicates or not np.isfinite(new[["talent", "season"]].to_numpy(float)).all():
        out.append("a player is missing a rating or listed twice")
    if audit["games"] != audit["expectedGames"]:
        out.append("some finished games are missing")
    if old is None:
        return out
    if audit["through"] < last["through"] or audit["games"] < last["games"]:
        out.append(f"fewer games than the published ratings, {audit['games']} after {last['games']}")
    if len(new) < len(old)-2:
        out.append(f"fewer players than the published ratings, {len(new)} after {len(old)}")
    fresh = audit["games"]-last["games"]
    bad = (audit["games"]-audit["eligible"])-(last["games"]-last["eligible"])
    if bad >= 3 and bad > EXCLUDED*fresh:
        out.append(f"{bad} of {fresh} new games failed the report checks")
    nights = max(1, (date.fromisoformat(audit["through"])-date.fromisoformat(last["through"])).days)
    far = moves(new, old)
    known = far[old.games.reindex(far.index) >= ESTABLISHED]
    for k in MOST:
        most = far[k].quantile(.95)
        if not most <= MOST[k]*nights:
            out.append(f"1 in 20 {k} ratings moved {most:.1f} points or more in {nights} days")
        wild = known[k][known[k] > ANYONE[k]*nights]
        if len(wild):
            out.append(f"{old.name[wild.idxmax()]} moved {wild.max():.1f} points for {k} in {nights} days")
    return out


def replace(path, text):
    """Swap in a whole file at once. A spreadsheet that has it open can get in the way for a while."""
    path.parent.mkdir(exist_ok=True)
    fresh = path.with_name(path.name+".new")
    fresh.write_text(text, "utf8", newline="\n")
    for wait in (1, 3, 10, None):
        try:
            return os.replace(fresh, path)
        except PermissionError:
            if wait is None:
                raise RuntimeError(f"{path.name} is open in another program") from None
            time.sleep(wait)


def run(home, out, today, offline=False, accept=False):
    """One update. Returns what happened, or raises the reason nothing was published."""
    file = out/"status.json"
    last = json.loads(file.read_text("utf8")) if file.exists() else {}
    installed = digest(home/"manifest.json")
    if (last.get("checked"), last.get("installed"), last.get("problem")) == (today, installed, None):
        return None
    intact(home)
    for old in home.glob("work-*"):
        if time.time()-old.stat().st_mtime > 86400:
            shutil.rmtree(old)                  # left behind by a run that was cut off
    with tempfile.TemporaryDirectory(prefix="work-", dir=home) as work:
        source, root = Path(work)/"source", Path(work)/"root"
        audit = export(home, source, today, offline)
        facts = [installed, audit["outputGzipSha256"], audit["assists"]]
        facts = hashlib.sha256(json.dumps(facts, sort_keys=True).encode()).hexdigest()
        done = dict(checked=today, problem=None, installed=installed)
        if facts == last.get("source"):
            replace(file, json.dumps({**last, **done}, indent=1))
            return f"no new games after {last['through']}"
        shutil.copytree(home/"base", root)
        build(root, home/"cache", source)
        now, year = talent(root), season(root)
        app = for_app(now, year, clubs(root, NOW), audit)
    both = together(now, year)
    known = out/f"daily/{last.get('through')}.csv"
    old = pd.read_csv(known, index_col="id") if known.exists() else None
    found = problems(both, audit, old, last)
    if found and not accept:
        raise RuntimeError("Held: "+"; ".join(found))
    moved = None if old is None else moves(both, old).quantile(.95).round(2).to_dict()
    replace(out/f"daily/{audit['through']}.csv", both.round(3).to_csv(lineterminator="\n"))
    replace(out/"talent.csv", now.round(3).to_csv(lineterminator="\n"))
    replace(out/"season.csv", year.round(3).to_csv(lineterminator="\n"))
    replace(out/"app.json", app)
    replace(file, json.dumps(dict(
        **done, through=audit["through"], games=audit["games"], eligible=audit["eligible"], players=len(both),
        most_moved=moved, shared=last.get("shared"), source=facts,
        published=datetime.now().astimezone().isoformat(timespec="seconds")),
        indent=1))
    best = [f"{k} "+", ".join(f"{a} {b:.0f}" for a, b in both.nlargest(3, k)[["name", k]].to_numpy()) for k in MOST]
    return f"published {audit['games']} games through {audit['through']}. "+". ".join(best)


def update_app(out, repo):
    """Share today's file with the app, unless it already has it."""
    file, app = out/"status.json", out/"app.json"
    last, now = json.loads(file.read_text("utf8")), digest(app)
    if last.get("shared") == now:
        return None
    share(app.read_text("utf8"), repo)
    replace(file, json.dumps({**last, "shared": now}, indent=1))
    return f"app updated through {last['through']}"


def nightly(home, out, today, offline, accept, repo=None):
    """Run once and keep a record. True unless the ratings, here or in the app, are now behind."""
    def log(text):
        print(text)
        with open(out/"log.txt", "a", encoding="utf8") as f:
            f.write(f"{datetime.now().isoformat(' ', 'seconds')} {text}\n")
    out.mkdir(parents=True, exist_ok=True)
    try:
        said = run(home, out, today, offline, accept)
        if said:
            log(said)
        else:
            print("already done today")
    except Exception as error:
        reason = f"{type(error).__name__}: {error}" if not isinstance(error, RuntimeError) else str(error)
        log("not updated. "+reason)
        file = out/"status.json"
        last = json.loads(file.read_text("utf8")) if file.exists() else {}
        replace(file, json.dumps({**last, "checked": today, "problem": reason}, indent=1))
        return False
    try:                                        # a failure here is tried again without rebuilding anything
        said = update_app(out, repo) if repo else None
        if said:
            log(said)
        return True
    except Exception as error:
        log(f"app not updated. {error if isinstance(error, RuntimeError) else type(error).__name__}")
        return False


if __name__ == "__main__":
    if sys.stdout is None:                      # started without a window
        sys.stdout = sys.stderr = open(os.devnull, "w")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=["install", "run", "history"])
    parser.add_argument("--home", type=Path, help="The nightly folder")
    parser.add_argument("--source", type=Path, help="Research data with the finished seasons, for install and history")
    parser.add_argument("--out", type=Path, help="Where the ratings go, for run. The file to write, for history")
    parser.add_argument("--share", metavar="OWNER/NAME", help="Also put the app's file on this repository")
    parser.add_argument("--date", default=date.today().isoformat(), help="Use games before this day")
    parser.add_argument("--offline", action="store_true", help="Use downloaded games only")
    parser.add_argument("--accept", action="store_true", help="Publish even if a check says to hold, after a review")
    args = parser.parse_args()
    if args.step == "install":
        install(args.source, args.home)
    elif args.step == "history":
        history(args.source, args.out)
    else:
        args.out.mkdir(parents=True, exist_ok=True)
        with only_one(args.out if args.offline else args.home):
            if not args.offline:                # stay awake until this process ends
                ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)
            sys.exit(not nightly(args.home, args.out, args.date, args.offline, args.accept, args.share))

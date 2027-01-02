"""What was known about every player at the start of each month, using all earlier games.

Every game fades from its own date: a little each day, down to half its weight after `half` days.
No game on or after a month's first day is used for it.
"""
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import linalg, sparse

from hockey_games import COLUMNS, STATS
from hockey_role import game_lines

SKATER = ["creation", "scoring", "chances", "goals", "ixg", "a1", "a2", "pp_play", "discipline", "usage",
          "pk_role", "ev_share", "pp_share", "line", "club_scoring", "club_prevention", "hours"]
SUMS = [*STATS, "gp", "ev", "pp_play", "discipline", "line", "lines", "club_scoring", "club_prevention"]
SMALL = 60                     # a month with fewer games joins its neighbor
WIDTHS = dict(shifts=17, context=6, kills=17, nets=5)       # how many numbers a row of each holds


def lineup_matrix(s, ids):
    # One row per attacking side per stint. Last columns describe the start.
    n = len(ids)
    home = ids.get_indexer(s[:,:5].astype(int).ravel()).reshape(-1,5)
    away = ids.get_indexer(s[:,5:10].astype(int).ravel()).reshape(-1,5)
    if min(home.min(),away.min()) < 0 or (s[:,10] <= 0).any():
        raise ValueError("Missing skater or invalid duration")
    rows = np.vstack([np.c_[home,away+n], np.c_[away,home+n]])
    x = sparse.csr_matrix((np.ones(rows.size), rows.ravel(), np.arange(0,rows.size+1,10)),
                          shape=(len(rows), 2*n))
    context = np.c_[np.ones(len(s)), s[:,11:13]]
    return sparse.hstack([x, sparse.csr_matrix(np.vstack([context,-context]))], format="csr")


def indicators(values, ids):
    index = ids.get_indexer(values)
    if (index < 0).any():
        raise ValueError("Missing NHL identity")
    return sparse.csr_matrix((np.ones(len(index)), (np.arange(len(index)), index)),
                             shape=(len(index), len(ids)))


def group_ids(ids, index):
    loc = index.get_indexer(ids.astype(int).ravel())
    if (loc<0).any():
        raise ValueError("Unknown player on special teams")
    return sparse.csr_matrix((np.ones(len(loc)),loc,np.arange(0,len(loc)+1,ids.shape[1])),
                             shape=(len(ids),len(index)))


def months(days):
    """Split one season's game days into calendar months. Returns a month number per game."""
    when = pd.to_datetime([pd.Timestamp.fromordinal(int(d)) for d in days])
    label = when.year*12+when.month
    size = pd.Series(1, index=label).groupby(level=0).sum()
    keep = list(size.index)
    while len(keep) > 1 and size.min() < SMALL:
        small = size.idxmin()
        i = keep.index(small)
        into = keep[i-1] if i else keep[1]
        label = label.where(label != small, into)
        size[into] += size[small]
        size = size.drop(small)
        keep.remove(small)
    return np.searchsorted(keep, label)


def check(s, year):
    """Stop on a season file that would be rated without complaint but wrongly. Nothing is repaired or dropped."""
    rows, games, lineups, kills, nets = (s[k] for k in ("rows", "games", "shifts", "kills", "nets"))

    def need(good, what):
        if not good:
            raise ValueError(f"{year} season file: {what}")
    need(len(games) and games.index.is_unique, "no games, or a game listed twice")
    need((games.home != games.away).all(), "a club plays itself")
    need(all(np.isfinite(x).all() for x in (rows.to_numpy(float), lineups, kills, nets)), "a number is missing")
    need(not rows.duplicated(["game", "id"]).any(), "a player is listed twice in a game")
    need(not pd.DataFrame(nets[:, :3]).duplicated().any(), "a goalie's shots are counted twice")
    played = rows[rows.time > 0]
    need(played.side.isin([1, -1]).all() and played.pos.isin([0, 1, 2]).all(), "a player has no club or position")
    need((rows[STATS] >= 0).all(axis=None) and all((x >= 0).all() for x in (lineups[:, 13:], kills[:, 14:16], nets[:, 3:])),
         "a count or time is below zero")
    need(len(lineups) == len(s["context"]) and (lineups[:, 10] > 0).all() and (kills[:, 13] > 0).all(),
         "a shift has no length or no game")
    need(set(s["context"][:, 0]) == set(games.index), "shifts do not match the games listed")
    need(all(np.isin(x, games.index).all() for x in (rows.game, kills[:, 0], nets[:, 0])), "a game is not listed")
    dressed = rows.game.to_numpy(np.int64)*10**8+rows.id.to_numpy(np.int64)
    for who, game in ((lineups[:, :10], s["context"][:, 0]), (kills[:, 3:12], kills[:, 0])):
        who = np.sort(who.astype(np.int64), axis=1)
        need((np.diff(who, axis=1) > 0).all(), "a player is on the ice twice at once")
        need(np.isin(who+game.astype(np.int64)[:, None]*10**8, dressed).all(), "a player on the ice did not dress")


def load(root, years):
    """All seasons with one shared player index and consecutive month numbers."""
    seasons, start, before = {}, 0, 0
    for y in years:
        with np.load(Path(root)/f"hockey-evidence/games/{y}.npz") as z:
            s = {k: z[k] for k in z.files}
        if not {"rows", "games", *WIDTHS} <= set(s):
            raise ValueError(f"{y} season file: a part is missing. Rebuild it with hockey_games.py")
        s.update({k: s[k].reshape(-1, n) for k, n in WIDTHS.items()})       # a part with no rows was saved without a shape
        s["rows"] = pd.DataFrame(s["rows"], columns=COLUMNS).astype(dict(game=int, id=int, side=int, pos=int))
        s["games"] = pd.DataFrame(s["games"], columns=["game", "day", "home", "away", "margin"]).set_index("game")
        check(s, y)
        if s["games"].day.min() <= before:
            raise ValueError(f"{y} season file: a game is from before the season")
        before = s["games"].day.max()
        club = s["games"][["home", "away"]]
        s["games"][["home", "away"]] = club.where(~club.isin([53, 68]), 59)   # Arizona and Utah
        s["games"]["month"] = start+months(s["games"].day)
        start = s["games"].month.max()+1
        seasons[y] = s
    ids = pd.Index(np.unique(np.concatenate([s["rows"].id for s in seasons.values()])))
    return seasons, ids


def positions(seasons, ids):
    """Listed position by ice time in each season, carried forward to later seasons."""
    out, last = {}, pd.Series(-1, index=ids)
    for y, s in seasons.items():
        r = s["rows"][s["rows"].pos >= 0]
        t = r.groupby(["id", "pos"]).time.sum().unstack(fill_value=0)
        last = last.copy()
        last[t.index] = t.idxmax(axis=1)
        out[y] = last.map({0: "F", 1: "D", 2: "G", -1: ""})
    return out


def ice_by_game(s, ids):
    """Five-on-five hours for every player in every game, home rows then visitors."""
    c, order = s["shifts"], s["games"].index
    game = order.get_indexer(s["context"][:, 0])
    hours = np.repeat(c[:, 10]/3600, 5)
    who = np.r_[ids.get_indexer(c[:, :5].astype(int).ravel()), ids.get_indexer(c[:, 5:10].astype(int).ravel())]
    row = np.r_[np.repeat(game, 5), np.repeat(game+len(order), 5)]
    return sparse.csr_matrix((np.r_[hours, hours], (row, who)), shape=(2*len(order), len(ids)))


def player_days(seasons, ids, pos):
    """One row per player-game. Everything adds up, so fading by age is a weighted sum."""
    parts, when = [], []
    for y, s in seasons.items():
        g, r, c = s["games"], s["rows"], s["shifts"]
        month, club, n = g.month.to_numpy(), np.r_[g.home, g.away], len(g)
        where = g.index.get_indexer(s["context"][:, 0])
        hours = np.bincount(where, c[:, 10]/3600, n)
        made = np.r_[np.bincount(where, c[:, [13, 15]].mean(axis=1), n), np.bincount(where, c[:, [14, 16]].mean(axis=1), n)]
        goals = np.bincount(where, c[:, 15:17].sum(axis=1), n)
        ice = ice_by_game(s, ids).toarray()
        line = game_lines(ice, pos[y].to_numpy())
        who, game = ids.get_indexer(r.id), g.index.get_indexer(r.game)
        side = game+n*(r.side == -1).to_numpy()
        o = r[STATS].astype(float).reset_index(drop=True)
        o["gp"], o["ev"], o["line"] = (o.time > 0).astype(float), ice[side, who], -line[side, who]
        o["lines"] = (o.line < 0).astype(float)
        for k in ("pp_play", "discipline", "club_scoring", "club_prevention"):
            o[k] = 0.
        skater = (pos[y].to_numpy()[who] != "G").astype(float)
        for m in np.unique(month):
            now, q, k = month == m, np.tile(month == m, 2), month[game] == m
            when.append(dict(month=m, day=g.day[now].mean(), first=g.day[now].min(), year=y, games=now.sum()))
            # What each club did this month, credited to its players by ice time.
            t = pd.DataFrame(dict(scored=made[q], allowed=np.roll(made, n)[q], hours=np.tile(hours, 2)[q]))
            t = t.groupby(club[q]).sum()
            level = t.scored.sum()/t.hours.sum()
            at = t.index.get_indexer(club[side[k]])
            o.loc[k, "club_scoring"] = o.ev[k]*(t.scored/t.hours-level).to_numpy()[at]
            o.loc[k, "club_prevention"] = o.ev[k]*(level-t.allowed/t.hours).to_numpy()[at]
            p = o[k].mul(skater[k], axis=0)
            spent = max(p.pp.sum(), 1e-9)       # opening night may have no power play
            o.loc[k, "pp_play"] = sum(p[v]-p.pp*p[v].sum()/spent for v in ("ppx", "ppg"))/10
            # Approximate goals per penalty minute, from that month's scoring.
            cost = max(0., p.ppg.sum()*3600/spent-goals[now].sum()/(2*hours[now].sum()))/60
            o.loc[k, "discipline"] = cost*(p.drawn-p.committed)
        parts.append((who, g.day.to_numpy()[game].astype(float), month[game], o[SUMS].to_numpy()))
    who, day, month, values = (np.concatenate(k) for k in zip(*parts))
    return dict(who=who, day=day, month=month, values=values), pd.DataFrame(when).set_index("month")


def design(s, ids, keepers, clubs, m):
    # Shifts in one month: ten skaters, start of shift, goalie and club, with each shift's game day.
    q = np.isin(s["context"][:, 0], s["games"].index[s["games"].month == m])
    c, k = s["shifts"][q], s["context"][q].copy()
    k[:, 2:4] = np.where(np.isin(k[:, 2:4], [53, 68]), 59, k[:, 2:4])
    x = sparse.hstack([lineup_matrix(c, ids), indicators(np.r_[k[:, 5], k[:, 4]], keepers),
                       indicators(np.r_[k[:, 2], k[:, 3]], clubs), indicators(np.r_[k[:, 3], k[:, 2]], clubs)],
                      format="csr")
    hours = np.tile(c[:, 10]/3600, 2)
    y = np.vstack([c[:, [13, 15]], c[:, [14, 16]]])       # xG, goals
    return x, hours, y-hours[:, None]*(y.sum(axis=0)/hours.sum()), np.tile(s["games"].day.reindex(k[:, 0]), 2)


def solve(gram, rhs, n, keepers):
    """Credit per hour with all ten skaters accounted for. One factorization gives both answers."""
    base = 2*n+3
    penalty = np.r_[np.full(2*n, 12.), np.full(3, .01), np.full(keepers, 20.), np.full(len(gram)-base-keepers, 40.)]
    keep = np.flatnonzero(gram.diagonal() > 0)           # skip anyone not seen yet
    small = np.searchsorted(keep, base)
    a = gram[np.ix_(keep, keep)]
    a[np.diag_indices_from(a)] += penalty[keep]
    low = linalg.cholesky(a, lower=True, overwrite_a=True, check_finite=False)
    half = linalg.solve_triangular(low, rhs[keep], lower=True, check_finite=False)
    full, plain = np.zeros((len(gram), 2)), np.zeros((base, 2))
    full[keep] = linalg.solve_triangular(low, half, lower=True, trans=1, check_finite=False)
    plain[keep[:small]] = linalg.solve_triangular(low[:small, :small], half[:small], lower=True, trans=1,
                                                  check_finite=False)
    # xG and goals created without club terms. xG prevented after goalie and club.
    return plain[:n, 0], plain[:n, 1], -full[n:2*n, 0]


def fade(day, today, half):
    """Weight of a game on `day` as seen from `today`. It falls a little with every day."""
    return .5**((today-np.asarray(day, float))/half)


def features(total, impact, pos):
    # Per-hour and per-game rates from weighted sums. Small samples shrink as in version 2.
    t = pd.DataFrame(total, columns=SUMS, index=pos.index)
    hours, seen = t.time/3600, t.ev.where(t.ev > 0)
    f = pd.DataFrame(dict(zip(["creation", "scoring", "chances"], impact)), index=pos.index)
    for k in ["goals", "ixg", "a1", "a2", "pp_play", "discipline"]:
        f[k] = t[k]/(hours+5)
    f["usage"] = t.time/60/t.gp.where(t.gp > 0)
    f["pk_role"], f["pp_share"] = t.pk/t.time.where(t.time > 0), t.pp/t.time.where(t.time > 0)
    f["ev_share"] = t.ev/hours.where(hours > 0)
    f["line"] = t.line/t.lines.where(t.lines > 0)
    f["club_scoring"], f["club_prevention"] = t.club_scoring/seen, t.club_prevention/seen
    f["hours"] = hours
    return f[SKATER]


def add(total, days, m, today, half):
    q = days["month"] == m
    w = fade(days["day"][q], today, half)
    rows = sparse.csr_matrix((w, (days["who"][q], np.arange(q.sum()))), shape=(len(total), q.sum()))
    return total+rows @ days["values"][q]


def states(seasons, ids, pos, days, when, half, begin=2):
    """Player features at the start of every month from `begin`, plus one for the day after
    the last game. Totals fade daily between months, so no past game has to be reread."""
    keepers = ids[np.any([p == "G" for p in pos.values()], axis=0)]
    clubs = pd.Index(np.unique(np.concatenate([s["games"][["home", "away"]].to_numpy().ravel()
                                               for s in seasons.values()])))
    n, count = len(ids), len(when)
    size = 2*n+3+len(keepers)+2*len(clubs)
    gram, rhs, total, out = np.zeros((size, size)), np.zeros((size, 2)), np.zeros((n, len(SUMS))), {}
    dates = [*when["first"], days["day"].max()+1]
    for m in range(count+1):
        year = when.year[min(m, count-1)]
        if m >= begin:
            out[m] = features(total, solve(gram, rhs, n, len(keepers)), pos[year])
        if m == count:
            return out
        x, hours, y, day = design(seasons[year], ids, keepers, clubs, m)
        older, w = fade(dates[m], dates[m+1], half), fade(day, dates[m+1], half)
        block = (x.T @ x.multiply((hours*w)[:, None])).tocoo()
        gram *= older
        gram[block.row, block.col] += block.data
        rhs = older*rhs+x.T @ (y*w[:, None])
        total = add(older*total, days, m, dates[m+1], half)

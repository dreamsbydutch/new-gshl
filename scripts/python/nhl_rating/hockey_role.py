"""Role baseline: which line a player skates on, and how good that player's club is.

It knows nothing about a player's own goals, assists or chances. Any rating worth keeping
should beat it, and a large gap between the two marks a player worth a closer look.
"""
import numpy as np
import pandas as pd
from scipy import sparse

ROLE_ATTACK = ["line", "club_scoring"]
ROLE_DEFENSE = ["line", "club_prevention"]
LINES = {"F": (3, 4), "D": (2, 3)}      # players per unit, units per club


def clubs(folder, year):
    # Home and visiting club for each game, in game order.
    c = np.load(folder/f"context-{year}.npy")
    _, first = np.unique(c[:, 0], return_index=True)
    club = np.c_[c[first, 2], c[first, 3]]
    club[np.isin(club, [53, 68])] = 59      # Arizona and Utah share one history
    return club


def club_strength(rows, club):
    # Five-on-five goals and expected goals per hour, for and against, versus the league.
    us, them = np.r_[club[:, 0], club[:, 1]], np.r_[club[:, 1], club[:, 0]]
    made = (rows.goals+rows.xg)/2
    level = made.sum()/rows.hours.sum()
    return pd.DataFrame(dict(
        club_scoring=made.groupby(us).sum()/rows.hours.groupby(us).sum()-level,
        club_prevention=level-made.groupby(them).sum()/rows.hours.groupby(them).sum()))


def game_lines(played, pos):
    # Rank each club's forwards and defensemen by five-on-five ice time in every game.
    line = np.zeros_like(played)
    for p, (size, most) in LINES.items():
        ice = np.where(pos == p, played, 0)
        rank = (-ice).argsort(axis=1, kind="stable").argsort(axis=1, kind="stable")
        line += np.where(ice > 0, np.minimum(rank//size+1, most), 0)
    return line


def season_roles(s, club):
    """Average line and club strength for one season. A traded player blends both clubs."""
    n = len(s["ids"])
    played = s["ice"][:, :n].toarray()
    line = game_lines(played, s["frame"].pos.reindex(s["ids"]).to_numpy())
    strength = club_strength(s["rows"], club).loc[np.r_[club[:, 0], club[:, 1]]].to_numpy()
    hours = played.sum(axis=0)
    with np.errstate(invalid="ignore"):
        t = pd.DataFrame(played.T @ strength/hours[:, None], index=s["ids"],
                         columns=["club_scoring", "club_prevention"])
        t["line"] = -(line.sum(axis=0)/(line > 0).sum(axis=0))      # higher is better
    return t.assign(role_hours=hours)[hours > 0]


def past_roles(roles, year, memory):
    past = pd.concat([roles[y].assign(role_hours=roles[y].role_hours*memory**(year-1-y))
                      for y in range(max(2019, year-3), year)])
    fields = ["line", "club_scoring", "club_prevention"]
    total = past[fields].mul(past.role_hours, axis=0).groupby(level=0).sum()
    return total.div(past.role_hours.groupby(level=0).sum(), axis=0)


def line_study(seasons, roles, club):
    """Later five-on-five goals by last season's line and club, with all ten skaters accounted for.

    Returns contrasts between lines on strong and weak clubs, and how much of a club's strength
    stays with players who remained or moved. Intervals treat goals as independent.
    """
    cells, credit = {}, {}
    for y in range(min(seasons)+1, max(seasons)+1):
        ids, past = seasons[y]["ids"], roles[y-1]
        pos = seasons[y-1]["frame"].pos.reindex(past.index)
        low, high = club_strength(seasons[y-1]["rows"], club[y-1]).sum(axis=1).quantile([1/3, 2/3])
        net = past.club_scoring+past.club_prevention
        tier = np.select([net <= low, net >= high], ["weak", "strong"], "middle")
        label = pd.Series(pos+(-past.line).round().astype(int).astype(str)+" "+tier, index=past.index)
        cells[y] = pd.get_dummies(label.reindex(ids).fillna("new")).astype(float)
        homes = [main_club(seasons[k], club[k]).reindex(ids) for k in (y-1, y)]
        moved, net = homes[0] != homes[1], net.reindex(ids)
        now = seasons[y]["frame"].pos.reindex(ids)
        line = past.line.reindex(ids)
        line = line-line.groupby(now).transform("mean")
        credit[y] = pd.DataFrame({**{p+"_line": line.where(now == p, 0) for p in LINES},
                                  "club_stayed": net.where(~moved, 0), "club_moved": net.where(moved, 0),
                                  "new": net.isna()}, index=ids).fillna(0).astype(float)
    names = sorted(set().union(*cells.values()))
    value, cov = later_goals(seasons, {y: x.reindex(columns=names, fill_value=0) for y, x in cells.items()})
    pairs = [(p+a, p+b) for p, a, b in [("F", "1 strong", "1 weak"), ("F", "2 strong", "1 weak"),
             ("F", "3 strong", "1 weak"), ("D", "1 strong", "1 weak"), ("D", "2 strong", "1 weak"),
             ("D", "3 strong", "1 weak")]]
    rows = [dict(better=k, value=value[k]) for k in names]
    for a, b in pairs:
        rows.append(dict(better=a, than=b, value=value[a]-value[b],
                         margin=1.96*np.sqrt(cov.loc[a, a]+cov.loc[b, b]-2*cov.loc[a, b])))
    value, cov = later_goals(seasons, credit)
    rows += [dict(better=k, value=value[k], margin=1.96*np.sqrt(cov.loc[k, k])) for k in value.index]
    return pd.DataFrame(rows)


def main_club(s, club):
    ice = pd.DataFrame(s["ice"][:, :len(s["ids"])].toarray(), columns=s["ids"])
    return ice.groupby(np.r_[club[:, 0], club[:, 1]]).sum().idxmax()


def later_goals(seasons, features):
    # Net goals per hour (scoring plus prevention) for each feature, and its covariance.
    gram = rhs = 0
    for y, x in features.items():
        b = sparse.block_diag([x.values, -x.values, np.eye(3)]).toarray()
        gram, rhs = gram+b.T @ seasons[y]["gram"] @ b, rhs+b.T @ seasons[y]["rhs"]
    k = x.shape[1]
    inverse = np.linalg.inv(gram+np.diag(np.r_[np.ones(2*k), [.01]*3]))
    both = np.hstack([np.eye(k), np.eye(k), np.zeros((k, 3))])
    rate = np.mean([s["rows"].goals.sum()/s["rows"].hours.sum() for s in seasons.values()])
    return (pd.Series(both @ inverse @ rhs, index=x.columns),
            pd.DataFrame(both @ inverse @ both.T*rate, index=x.columns, columns=x.columns))

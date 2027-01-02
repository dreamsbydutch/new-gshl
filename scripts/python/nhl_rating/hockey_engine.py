"""Hockey Talent: how good every NHL player is right now, from NHL games alone.

One path, in this order. Each step uses only what the step before it produced.

  1 evidence  what each player did and what happened with him on the ice. Every game since 2016-17 counts,
              and each one counts a little less every day
  2 credit    what that evidence has been worth in later games: attack and defense at five-on-five, play on
              the power play and penalty kill, and goals saved. Learned from results, never set by hand
  3 bonus     extra credit when a player's club clearly declines without him. It can only help
  4 ratings   offense, defense, power play and penalty kill, each against regulars at the same position
  5 overall   those four ratings, ice time and nothing else. In each phase, how good
              a player is there times how much he plays there
  6 scale     positions lined up with each other, then the scale people see

Steps 1 to 3 are worked out at two levels of detail. `shared` evidence splits on-ice results among teammates.
`own` evidence is simply how the club did with the player on. The rating starts from `own`, and the bonus
is the only way `shared` can add to it.

learned() does steps 1 and 2 for every month since 2017-18 and today() does the rest after the last game.
hockey_nightly.py calls both, and nothing is saved in between. hockey_fit.py works out SCALE and tests forecasts.
"""
from datetime import date
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse

from hockey_games import FIRST, NOW
from hockey_state import SKATER, fade, group_ids, lineup_matrix, load, player_days, positions, states

# 1 evidence
HALF = 500.                                     # days until a game counts half as evidence of skill
NET_HALF = 730.                                 # the same for what goalies save, which takes longer to show
BEGIN = 7                                       # first month with a full season behind it
ATTACK = ["creation", "scoring", "ixg", "goals", "a1", "a2", "pp_play"]
INPUTS = dict(attack=ATTACK[1:], defense=["chances", "usage"],
              power=[*ATTACK, "usage", "pp_share"], kill=["chances", "usage", "pk_role"])
CREDIT = ["creation", "scoring", "chances"]     # the on-ice results, the only inputs that `own` and `shared` disagree on
HOURS = 12.                                     # hours of average play mixed into them
# 2 credit
HOLD = dict(five=.55, special=.58)              # how firmly a weight is held at zero, per hour of evidence
# What happens with him on the ice is also his teammates' doing, so at five-on-five it is held firmer than what is his own:
# goals and assists on attack, the minutes coaches trust him with on defense
FIRM = {("attack", "scoring"): 4., ("defense", "chances"): 8.}
TIE = 8.                                        # how strongly forwards and defensemen share one formula. 1: not at all
CHANCES = dict(five=0., special=.25)            # share of each lesson taken from scoring chances, the rest from goals
NETS = ("five", "pk")                           # where goalies are judged: five-on-five and the penalty kill
ELSEWHERE = .5                                  # how much a goalie's saves in one say about the other, until learned
# Recent hours before a goalie's results count in full. A short hot run from someone who has been around proves little.
PROOF = dict(young=60., settled=100., season=75.)   # `season` is for the season rating, which ignores history
YOUNG, SETTLED = 23., 27.                       # ages between which the first turns into the second
BACKUP = -.021                                  # where a goalie sits until then, per goal expected
BIRTHS = "goalie-births.json"                   # beside this file, and newer goalies beside the games
PENALTIES = .35                                 # how much of what penalties drawn and taken are worth counts
CARRIED = .04                                   # offense lost for each spread by which play around a skater outdoes his own
# 3 bonus
NOISE = 1.91                                    # variance of a club's goal and chance margin, per hour
LOW, HIGH = 1., 3.                              # a decline starts to count at LOW usual errors and counts fully at HIGH
SLOWS = 5.                                      # points on a rating at which its bonus is already paid at half speed
SCORING = .5                                    # share of a defenseman's attacking gain that counts
# 4 ratings
# What the usual best regular at a position reads. The average reads 50, and nobody below it is affected. The best forwards
# climb faster than the best defensemen, most of all in defense and killing penalties. Goalies are held back too, because
# they differ so widely that the best would tower over every skater.
BEST = dict(F=dict(offense=105., defense=105., pp=100., pk=115.), D=dict(offense=85., defense=75., pp=91., pk=81.),
            G=dict(defense=80., pk=75.))
# 5 overall
ICE = 90.                                       # days until a game counts half toward expected ice time
AWAY = .01                                      # a run without a goalie this unlikely to be rest means he was away
NEWCOMER = 3.                                   # games at the lower quarter of the position mixed into ice time
JOB = dict(F=.8, D=.4)                          # offense's part of five-on-five for a player equally good at both sides
# Defensemen and goalies start to earn from five-on-five at these ratings, forwards where fringe play does. They start low
# and each point past it is worth a little less than a forward's, so ordinary and weak ones stay closer to the best
D_FIVE_BASE, G_FIVE_BASE = 2., 23.3
D_FIVE_WORTH, G_FIVE_WORTH = .645, .645         # what each point past that is worth. 1 for forwards
GOOD, PAST_GOOD = 58., 4/3                      # past this rating a point is worth that much more to both of them
D_ELITE, D_PAST_ELITE = 68., .867               # and past this one that much to a defenseman, so the best two do not run away
TILT = 18.                                      # how many rating points between the two sides move the split 2.7 to 1
LEAST = .15                                     # the least either side can count for
SHORT = .22                                     # penalty kill's part of a goalie, its share of the chances goalies face
# What a phase is worth next to five-on-five. Defensemen's power plays start to help at a higher rating and then gain
# faster, so one who rates 92 there, among the best, gets what he would at .13 from 20 like a forward
WORTH = dict(five=dict(F=1., D=D_FIVE_WORTH, G=G_FIVE_WORTH), pp=dict(F=.13, D=.164), pk=dict(F=.075, D=.075))
D_PP_BASE = 35.
EXTRA = dict(F=.8, D=.45, G=.4)                 # how much minutes past the norm count. 1: in full, 0: not at all
# 6 scale
DISPLAY = dict(anchor_x=80., anchor_y=92., low=.45, high=1.45, knee=83., width=10.)
SIDES = ("offense", "defense", "pp", "pk")
# Set once by hockey_fit.py from the seasons ending 2019-26, so a rating never changes because others did.
SCALE = dict(
    # raw credit of the average regular and the usual best one. They become 50 and BEST, and nothing later uses credit
    sides=dict(
        offense=dict(F=(0.0827, 0.6119), D=(0.0181, 0.235)),
        defense=dict(F=(0.0214, 0.1735), D=(0.0292, 0.1957), G=(-0.0058, 0.0808)),
        pp=dict(F=(0.391, 1.378), D=(0.2479, 0.6208)),
        pk=dict(F=(0.165, 0.5679), D=(0.1149, 0.4738), G=(-0.0073, 0.0634))),
    # minutes a game: where time in a phase starts to count, and the average regular's
    start=dict(five=0.0, pp=0.9446, pk=0.9403),
    ice=dict(five=dict(F=13.0857, D=17.1655, G=30.2583), pp=dict(F=2.2378, D=2.1662), pk=dict(F=1.6363, D=1.9926)),
    # the rating from which playing more starts to help
    base=dict(five=dict(F=31.4992, D=D_FIVE_BASE, G=G_FIVE_BASE), pp=dict(F=20.0, D=D_PP_BASE), pk=dict(F=20.0, D=20.0)),
    typical=23.3046,                  # what all this adds up to for the average regular skater
    # each position on the league-wide scale: where that lands, and the slope below and above it. Fitting D again would
    # stretch the best defensemen back out and undo BEST, and goalies sit 3 below their fit on purpose
    curves=dict(F=(52.5863, 0.6143, 0.6143), D=(42.4517, 0.3727, 0.9747), G=(62.9905, 1.2638, 0.6392)))


# ---------------------------------------------------------------- 1 evidence


def gather(root):
    """Every game on file, and the facts about players that need no judgment."""
    seasons, ids = load(root, range(FIRST, NOW+1))
    when = pd.concat([s["games"].groupby("month").day.agg(first="min").assign(year=y) for y, s in seasons.items()])
    pos, skaters, goalies = positions(seasons, ids), [], []
    last, names = np.zeros((len(when)+1, len(ids))), {}
    for y, s in seasons.items():
        r, g = s["rows"][s["rows"].time > 0], s["games"]
        t = pd.DataFrame(dict(who=ids.get_indexer(r.id), game=r.game.to_numpy(), side=r.side.to_numpy(), year=y,
                              month=g.month.reindex(r.game).to_numpy(), day=g.day.reindex(r.game).to_numpy(),
                              club=np.where(r.side == 1, g.home.reindex(r.game), g.away.reindex(r.game)),
                              minutes=r.time.to_numpy()/60,
                              **{k: r[k].to_numpy() for k in ("pos", "pp", "pk", "xga", "allowed")}))
        seen = t.groupby(["month", "who"]).day.max()
        last[seen.index.get_level_values(0)+1, seen.index.get_level_values(1)] = seen.to_numpy()
        goalies.append(t[t.pos == 2])
        t = t[t.pos.isin([0, 1])].copy()
        for k, n in (("pp", 5), ("pk", 4)):     # five skate on a power play and four kill one
            t["club_"+k] = t.groupby(["game", "side"])[k].transform("sum")/n
        skaters.append(t)
        nets = pd.DataFrame(s["nets"], columns=["game", "id", "k", "x", "a"]).astype(dict(game=int, id=int, k=int))
        nets = nets.pivot(index=["game", "id"], columns="k", values=["x", "a"]).reindex(
            columns=pd.MultiIndex.from_product([["x", "a"], range(2)]))
        nets.columns = [f"{c}_{NETS[k]}" for c, k in nets.columns]
        mine = pd.MultiIndex.from_arrays([goalies[-1].game, ids[goalies[-1].who]])
        goalies[-1] = goalies[-1].join(nets.reindex(mine).fillna(0).set_index(goalies[-1].index))
        for i, name in zip(s["ids"].tolist(), s["names"].tolist()):
            names.setdefault(i, []).append(name)
    # Recent reports shorten first names, and "B. Horvat" is as long as "Bo Horvat".
    # Someone credited with an event but no ice time may have no name yet.
    names = {i: max(names.get(i, [str(i)]), key=lambda x: (x[1:3] != ". ", len(x))) for i in ids}
    return dict(root=root, seasons=seasons, ids=ids, when=when, pos=pos, names=names, born=births(root, ids),
                last=np.maximum.accumulate(last, axis=0), skaters=pd.concat(skaters, ignore_index=True),
                goalies=pd.concat(goalies, ignore_index=True), half=HALF, net_half=NET_HALF, ice=ICE, played=1.)


def births(root, ids):
    """The day each goalie was born. Nothing for everyone else."""
    found = {}
    for file in (Path(__file__).parent/BIRTHS, Path(root)/"hockey-evidence"/BIRTHS):
        if file.exists():
            found.update(json.loads(file.read_text("utf8")))
    return np.array([date.fromisoformat(found[str(i)]).toordinal() if str(i) in found else np.nan for i in ids])


def season(e, m):
    return int(e["when"].year.iloc[min(m, len(e["when"])-1)])


def opening(e, m):
    """The day a month's ratings are made. One past the last month is the day after the last game."""
    return e["when"]["first"][m] if m < len(e["when"]) else e["last"].max()+1


def place(e, m):
    """Everyone's position, and who played in the past year."""
    return e["pos"][season(e, m)].to_numpy(), e["last"][m] >= opening(e, m)-365


def inputs(table, pos, active, fields):
    """Evidence in spreads from the average active player at the position. Unknown players are average."""
    f = table[:, [[*SKATER, "points"].index(k) for k in fields]].astype(float)
    known, out = np.nan_to_num(table[:, SKATER.index("hours")]) > 0, np.zeros(f.shape)
    f = np.nan_to_num(f)
    for p in "FD":
        q = known & (pos == p)
        if (q & active).any():
            out[q] = f[q]-f[q & active].mean(axis=0)
    spread = out[known & active & np.isin(pos, ["F", "D"])].std(axis=0, ddof=1)
    return np.clip(out/np.maximum(spread, 1e-6), -4, 4)


def results(c):
    """Chances and goals for each attacking side of some shifts, against the league's usual rate."""
    hours, y = np.tile(c[:, 10]/3600, 2), np.vstack([c[:, [13, 15]], c[:, [14, 16]]])
    return hours, y-hours[:, None]*(y.sum(axis=0)/hours.sum())


def month_rows(s, m, name="shifts"):
    game = s["context"][:, 0] if name == "shifts" else s["kills"][:, 0]
    return s[name][np.isin(game, s["games"].index[s["games"].month == m])]


def on_ice(e, rated, begin=BEGIN):
    """Plain results with each player on the ice, faded daily: chances and goals for, and chances prevented.

    Home ice, the start of the shift, the score and the five opponents are allowed for. Teammates are not.
    `rated` holds each month's ratings from earlier games. Months without any skip the opponents.
    """
    ids, when = e["ids"], e["when"]
    n, out = len(ids), {}
    total, hours, left, right = np.zeros((n, 3)), np.zeros(n), np.zeros((3, 3)), np.zeros((3, 2))
    for m in range(len(when)+1):
        if m >= begin:
            out[m] = total/(hours[:, None]+HOURS)
        if m == len(when):
            return out
        s, today, then = e["seasons"][when.year[m]], opening(e, m), opening(e, m+1)
        c, q = month_rows(s, m), np.isin(s["context"][:, 0], s["games"].index[s["games"].month == m])
        x, (h, y) = lineup_matrix(c, ids), results(c)
        ours, theirs, game = x[:, :n], x[:, n:2*n], x[:, 2*n:].toarray()
        left, right = left+game.T @ (game*h[:, None]), right+game.T @ y
        # Opening night may be one game without a goal, which says nothing about what the score does.
        y = y-h[:, None]*(game @ np.linalg.lstsq(left, right, rcond=None)[0])
        stopped = threat = 0.
        if m in rated:
            stopped, threat = h*(theirs @ rated[m].defense.to_numpy()), h*(ours @ rated[m].attack.to_numpy())
        older = fade(today, then, e["half"])
        w = fade(np.tile(s["games"].day.reindex(s["context"][q, 0]), 2), then, e["half"])
        total = older*total+np.column_stack([*(ours.T @ (w*(k+stopped)) for k in y.T),
                                             -(theirs.T @ (w*(y[:, 0]-threat)))])
        hours = older*hours+ours.T @ (w*h)


def with_without(s, ids, year):
    """Every club game while a player belonged to the club, split into time with and without him.

    A player belongs from the first game for a club until playing for another or the season ends, so missed
    games count as time without. Going back to a former club starts a new stay there. The margin is half goals
    and half expected goals.
    """
    c, g, n, games = s["shifts"], s["games"], len(ids), len(s["games"])
    at, h = g.index.get_indexer(s["context"][:, 0]), c[:, 10]/3600
    y = (c[:, 15]-c[:, 16]+c[:, 13]-c[:, 14])/2
    who = np.r_[ids.get_indexer(c[:, :5].astype(int).ravel()), ids.get_indexer(c[:, 5:10].astype(int).ravel())]
    row = np.r_[np.repeat(at, 5), np.repeat(at+games, 5)]
    hours, margin = (sparse.csr_matrix((np.r_[np.repeat(v, 5), np.repeat(sign*v, 5)], (row, who)), (2*games, n))
                     for v, sign in ((h, 1), (y, -1)))
    club = pd.DataFrame(dict(row=np.arange(2*games), club=np.r_[g.home, g.away], day=np.tile(g.day, 2).astype(float),
                             month=np.tile(g.month, 2), hours=np.tile(np.bincount(at, h, games), 2),
                             margin=np.r_[np.bincount(at, y, games), -np.bincount(at, y, games)]))
    played = hours.tocoo()
    t = pd.DataFrame(dict(who=played.col, club=club.club.to_numpy()[played.row], day=club.day.to_numpy()[played.row]))
    t = t.sort_values(["who", "day"], ignore_index=True)
    t = t[t.club != t.groupby("who").club.shift()].copy()
    t["until"] = t.groupby("who").day.shift(-1).fillna(np.inf)
    t = t.rename(columns=dict(day="since")).merge(club, on="club")
    t = t[(t.day >= t.since) & (t.day < t.until)]
    for k, x in (("hours", hours), ("margin", margin)):
        mine = np.asarray(x[t.row.to_numpy(), t.who.to_numpy()]).ravel()
        t[k+"_on"], t[k+"_off"] = mine, t[k]-mine
    return t.assign(year=year)


def decline(t, count):
    """How much worse each club did an hour without the player, and the usual error of that difference.

    Each stay is judged against the same club in the same season. `w` is the weight of each game.
    """
    sums = {f"{k}_{p}": t.w*t[f"{k}_{p}"] for p in ("on", "off") for k in ("hours", "margin")}
    sums.update({f"square_{p}": t.w**2*t[f"hours_{p}"] for p in ("on", "off")})
    s = pd.DataFrame(sums).groupby([t.who, t.club, t.year]).sum()
    s = s[(s.hours_on > 0) & (s.hours_off > 1e-9)]
    sure = 1/(s.square_on/s.hours_on**2+s.square_off/s.hours_off**2)
    gap = s.margin_on/s.hours_on-s.margin_off/s.hours_off
    who = s.index.get_level_values(0)
    sure, gap = np.bincount(who, sure, count), np.bincount(who, sure*gap, count)
    seen = sure > 0
    return np.column_stack([np.divide(gap, sure, out=np.zeros(count), where=seen),
                            np.sqrt(np.divide(NOISE, sure, out=np.full(count, np.inf), where=seen))])


# ---------------------------------------------------------------- 2 credit

NEW, START = ("new_F", "new_D"), ("level", "zone", "score")
COLUMNS_OF = dict(
    five=[(k, f, p) for k in ("attack", "defense") for f in INPUTS[k] for p in "FD"]+[
        (k, f, "") for k in ("attack", "defense") for f in NEW]+[("game", f, "") for f in START],
    special=[(k, f, p) for k in ("power", "kill") for f in INPUTS[k] for p in "FD"]+[
        ("game", f, "") for f in ("shooters_D", "killers_D", "zone", "level")])


def lessons(e, tables, year):
    """What a season's shifts say about the inputs, as totals that add up. Inputs are from before each month."""
    s, ids, out = e["seasons"][year], e["ids"], {}
    n = len(ids)

    def each(x, pos):                           # the same input twice, for forwards and for defensemen
        return np.stack([x*(pos == p)[:, None] for p in "FD"], axis=2).reshape(n, -1)
    for m in np.unique(s["games"].month):
        if m < BEGIN:
            continue
        pos, active = place(e, m)
        a, d, w, k = (each(inputs(tables[m], pos, active, INPUTS[f]), pos) for f in INPUTS)
        new = np.column_stack([(e["last"][m] == 0) & (pos == p) for p in "FD"]).astype(float)
        c, blue = month_rows(s, m), (pos == "D").astype(float)
        x, (h, y) = lineup_matrix(c, ids), results(c)
        ours, theirs = x[:, :n], x[:, n:2*n]
        z = np.hstack([ours @ a, -(theirs @ d), ours @ new, -(theirs @ new), x[:, 2*n:].toarray()])
        pk = month_rows(s, m, "kills")
        shooters, killers, t = group_ids(pk[:, 7:12], ids), group_ids(pk[:, 3:7], ids), pk[:, 13]/3600
        v = np.hstack([shooters @ w, -(killers @ k), (shooters @ blue)[:, None], (killers @ blue)[:, None],
                       pk[:, 16:17], np.ones((len(pk), 1))])
        out[int(m)] = dict(five_hours=h.sum(), five_gram=z.T @ (z*h[:, None]), five_rhs=z.T @ y,
                           special_hours=t.sum(), special_gram=v.T @ (v*t[:, None]), special_rhs=v.T @ pk[:, 14:16])
    return out


def learn(blocks, kind):
    """What each input is worth at the start of every month, learned from earlier months only."""
    want, hold = COLUMNS_OF[kind], HOLD[kind]
    prior = np.diag([hold/10 if f in NEW else hold/1000 for _, f, _ in want])
    for i in range(0, sum(p != "" for *_, p in want), 2):
        prior[i:i+2, i:i+2] = FIRM.get(want[i][:2], 1)*hold/2*np.array([[1+TIE, 1-TIE], [1-TIE, 1+TIE]])
    left, right, seen, out = 0., 0., 0., {}
    for m in [*sorted(blocks), max(blocks)+1]:
        if seen:
            out[m] = pd.Series(np.linalg.solve(left+prior*seen, right), index=pd.MultiIndex.from_tuples(want))
        if m in blocks:
            b = blocks[m]
            left, seen = left+b[kind+"_gram"], seen+b[kind+"_hours"]
            right = right+b[kind+"_rhs"] @ [CHANCES[kind], 1-CHANCES[kind]]
    return out


def credit(e, m, table, five, special):
    """Raw credit for each player on one day, in each job he could be given. Only its order and spacing matter."""
    pos, active = place(e, m)

    def total(part, w):
        x = inputs(table, pos, active, INPUTS[part])
        out = sum((pos == p)*(x @ w[part].xs(p, level=1)[INPUTS[part]].to_numpy()) for p in "FD")
        if part in ("attack", "defense"):
            out = out+sum(((e["last"][m] == 0) & (pos == p))*w[part, "new_"+p, ""] for p in "FD")
        return out
    return pd.DataFrame(dict(pos=pos, attack=total("attack", five), defense=total("defense", five),
                             power=total("power", special), kill=total("kill", special)), index=e["ids"])


def formula(e, tables):
    """What the inputs are worth on the first day of every month and after the last game."""
    blocks = {m: b for y in e["seasons"] for m, b in lessons(e, tables, y).items()}
    five, special = learn(blocks, "five"), learn(blocks, "special")
    return {m: (five[m], special[m]) for m in five}


def credits(e, tables, weights):
    return {m: credit(e, m, tables[m], *w) for m, w in weights.items()}


def goalie_evidence(games, today, count, half, spread=None):
    """What each goalie saved in each situation, pulled toward average by luck, and his recent work.

    Saves are goals prevented for every goal the chances were worth. One table per situation: his record there, his
    record in the other, his share of recent hours, whether he is new, and a constant. `spread` is how much goalies
    really differ beyond shot luck. One season is too short to tell, so it can be given.
    """
    g = games[games.day < today]
    w, years = fade(g.day, today, half), g.year
    due, gone, x_all, a_all = [], [], 0., 0.
    for k in NETS:                              # each season's expected goals are matched to its goals so far
        x, a = g["x_"+k], g["a_"+k]
        x = x*years.map(a.groupby(years).sum()/x.groupby(years).sum()).fillna(1)
        due.append(np.bincount(g.who, w*x, count))
        gone.append(np.bincount(g.who, w*a, count))
        x_all, a_all = x_all+x, a_all+a
    if spread is None:
        t = pd.DataFrame(dict(x=x_all, a=a_all)).groupby([g.who, years]).sum()
        spread = max(0., ((t.x-t.a)**2-t.a).sum()/(t.x**2).sum())
    due, gone = np.array(due), np.array(gone)

    def record(x, a):
        return spread*(x-a)/(1+spread*x)
    minutes = np.bincount(g.who, g.minutes, count)
    hours, recent = np.bincount(g.who, w*g.minutes/60, count), np.bincount(g.who, g.minutes*(g.day >= today-365), count)
    # His share of one club's net. It cannot pass 1, even on a season's first nights when few of the 32 clubs have played.
    about = [np.minimum(recent/max(recent.sum(), 1e-9)*32, 1), minutes == 0, np.ones(count)]
    return np.array([np.column_stack([record(x, a), record(due.sum(0)-x, gone.sum(0)-a), *about])
                     for x, a in zip(due, gone)]), hours, spread


def proof(born, today):
    """Hours a goalie needs behind him on a day. Few at first, more with age. Without a birth date he is not young."""
    age = np.nan_to_num((today-born)/365.25, nan=SETTLED)
    return np.interp(age, [YOUNG, SETTLED], [PROOF["young"], PROOF["settled"]])


def saving(x, hours, worth, need):
    """Saves in each situation, held near a backup's until a goalie has the hours to back them up.

    The first games prove almost nothing, the middle ones most and the last ones little.
    """
    done = np.minimum(hours/need, 1)
    known = done**2*(3-2*done)
    return known*np.einsum("kij,kj->ki", x, worth)+(1-known)*BACKUP


def saved(e):
    """What goalie evidence is worth in each situation and what every goalie saves, by month, learned from earlier months."""
    games, count = e["goalies"], len(e["ids"])
    held = np.diag(1/np.array([.5, .5, .04, .04, .04])**2)
    start = np.array([1, ELSEWHERE, 0, 0, 0])
    left, right, out, worth = np.array([held]*2), np.zeros((2, 5)), {}, {}
    for m in range(BEGIN, len(e["when"])+1):
        x, recent, spread = goalie_evidence(games, opening(e, m), count, e["net_half"])
        worth[m] = np.array([np.linalg.solve(a, b) for a, b in zip(left, right)])+start, spread
        out[m] = saving(x, recent, worth[m][0], proof(e["born"], opening(e, m)))
        g = games[games.month == m]
        for i, k in enumerate(NETS):
            due, gone = (np.bincount(g.who, g[c+k], count) for c in ("x_", "a_"))
            if due.sum() and gone.sum():        # goals have as much luck in them as the number expected
                due = due*gone.sum()/due.sum()
                left[i] += x[i].T @ (x[i]*due[:, None])
                right[i] += x[i].T @ (due-gone-due*(x[i] @ start))
    return worth, out


def with_plain(e, shared, rated, begin=BEGIN):
    """The same evidence, with plain on-ice results where `shared` has each player's split of them."""
    at, own = [SKATER.index(k) for k in CREDIT], {m: t.copy() for m, t in shared.items()}
    for m, x in on_ice(e, rated, begin).items():
        own[m][:, at] = x
    return own


def learned(root):
    """Steps 1 and 2 for every month, from the games on file. Takes about a minute and a half."""
    e = gather(root)
    days, when = player_days(e["seasons"], e["ids"], e["pos"])
    shared = {m: t.to_numpy() for m, t in states(e["seasons"], e["ids"], e["pos"], days, when, HALF, BEGIN).items()}
    weights = dict(shared=formula(e, shared))
    credited = credits(e, shared, weights["shared"])
    own = with_plain(e, shared, credited)
    weights["own"] = formula(e, own)
    t = pd.concat([with_without(s, e["ids"], y) for y, s in e["seasons"].items()], ignore_index=True)
    without = {m: decline(q.assign(w=fade(q.day, opening(e, m), HALF)), len(e["ids"]))
               for m in own for q in [t[t.month < m]]}
    weights["saved"], kept = saved(e)
    return {**e, "table": dict(shared=shared, own=own), "weights": weights, "without": without, "saved": kept,
            "credit": dict(shared=credited, own=credits(e, own, weights["own"]))}


def one_season(e, year):
    """The evidence of one season alone, every game counting the same, with what evidence is worth today.

    Everything after this step is the same as for talent. The only other difference is that missed games earn nothing.
    """
    ids, months = e["ids"], e["when"].index[e["when"].year == year]
    start, end, forever = months[0], len(months), np.inf
    s = dict(e["seasons"][year])
    s["games"] = s["games"].assign(month=s["games"].month-start)
    last = np.where(e["last"][start:start+end+1] >= e["when"]["first"][start], e["last"][start:start+end+1], 0)
    skaters, goalies = (e[k][e[k].year == year].assign(month=lambda t: t.month-start) for k in ("skaters", "goalies"))
    club = s["games"][["home", "away"]].stack().value_counts()
    games = skaters.groupby("who").size().reindex(range(len(ids)), fill_value=0).to_numpy()
    of = skaters.sort_values("day").groupby("who").club.last().map(club).reindex(range(len(ids))).to_numpy()
    out = {**e, "seasons": {year: s}, "when": e["when"].loc[months].reset_index(drop=True), "last": last,
           "skaters": skaters, "goalies": goalies, "half": forever, "ice": forever,
           "played": np.where(games > 0, np.minimum(games/np.where(games > 0, of, 1), 1), 1.)}
    days, when = player_days(out["seasons"], ids, e["pos"])
    shared = {m: t.to_numpy() for m, t in states(out["seasons"], ids, e["pos"], days, when, forever, end).items()}
    # Opponents are allowed for by how good they were known to be, which takes more than one season to tell.
    rated = {m-start: x for m, x in e["credit"]["shared"].items() if start <= m < start+end}
    table = dict(shared=shared, own=with_plain(out, shared, rated, end))
    worth = {k: x[max(x)] for k, x in e["weights"].items()}
    value, spread = worth["saved"]
    x, hours, _ = goalie_evidence(goalies, opening(out, end), len(ids), forever, spread)
    hours = hours*82/club.mean()                # a season in progress reads as a full one at the same pace
    return {**out, "table": table, "credit": {k: {end: credit(out, end, t[end], *worth[k])} for k, t in table.items()},
            "without": {end: decline(with_without(s, ids, year).assign(w=1.), len(ids))},
            "saved": {end: saving(x, hours, value, PROOF["season"])}}


# ---------------------------------------------------------------- 3 bonus


def clear(drop, error):
    """0 for no decline or one that could be luck, rising to 1 for an obvious one."""
    return np.clip((np.divide(drop, error, out=np.zeros(len(drop)), where=np.isfinite(error))-LOW)/(HIGH-LOW), 0, 1)


def rising(gain, slows):
    """No ceiling on the bonus. Injuries and luck swell the big ones, so each extra step counts less."""
    return slows*np.log1p(gain/slows)


def with_bonus(own, shared, sure):
    """Own credit, plus what teammates do not explain when the club clearly declined. No side is ever lowered.

    A side slows after the same number of rating points wherever they come from. Forwards differ little in defense, so
    credit that is a small step on offense is a huge one there. Later shifts repaid the defensive part of a
    defenseman's bonus well and the attacking part poorly.
    """
    gain = pd.DataFrame({k: shared[k]-own[k] for k in ("attack", "defense")})
    gain["attack"] = gain.attack.where((own.pos != "D") | (gain.attack < 0), SCORING*gain.attack)
    due, up, paid = sure*gain.sum(axis=1).clip(lower=0), gain.clip(lower=0), {}
    for k, side in (("attack", "offense"), ("defense", "defense")):
        point = {p: (best-usual)/(BEST[p][side]-50) for p, (usual, best) in SCALE["sides"][side].items() if p != "G"}
        paid[k] = rising(due*(up[k]/up.sum(axis=1).where(due > 0)).fillna(0), SLOWS*own.pos.map(point)).fillna(0)
    return own.assign(**{k: own[k]+x for k, x in paid.items()}, bonus=paid["attack"]+paid["defense"])


# ---------------------------------------------------------------- 4 ratings


def carried(table, pos, active):
    """How far the chances and goals around a skater outdo his own goals and assists, in spreads at his position.

    Linemates who do the producing lift him, so it counts against him. Producing more than that earns nothing extra.
    """
    table = np.column_stack([table, table[:, [SKATER.index(k) for k in ("goals", "a1", "a2")]].sum(axis=1)])
    around = inputs(table, pos, active, ["creation", "scoring"]).mean(axis=1)
    return np.clip(around-inputs(table, pos, active, ["points"])[:, 0], 0, None)


def sides(e, m, bonus=True):
    """Raw credit behind each of the four ratings, and expected ice time in each phase.

    How much he plays in each phase is left to overall. Penalties drawn beyond those taken are offense, and the
    reverse is a cost on defense. A goalie has only defense and penalty kill: what he saves at five-on-five and when
    his club is short-handed.
    """
    own, table = e["credit"]["own"][m], pd.DataFrame(e["table"]["own"][m], e["ids"], SKATER).astype(float)
    f = with_bonus(own, e["credit"]["shared"][m], clear(*e["without"][m].T) if bonus else 0.)
    drawn, skater = PENALTIES*table.discipline.fillna(0), f.pos.isin(["F", "D"])
    lifted = CARRIED*carried(e["table"]["own"][m], *place(e, m))
    out = pd.DataFrame(dict(offense=f.attack+drawn.clip(lower=0)-lifted, defense=f.defense+drawn.clip(upper=0),
                            pp=f.power, pk=f.kill)).where(skater)
    five, pk = e["saved"][m]
    return out.assign(pos=f.pos, played=e["played"], defense=out.defense.where(f.pos != "G", five),
                      pk=out.pk.where(f.pos != "G", pk)).join(ice_time(e, m))


def rated(s, scale):
    """The four ratings, two of them for goalies. 50 is the average regular at the position and BEST the usual best.

    Special teams are rated only for skaters who get a real share of them.
    """
    def one(k):
        low, high = (s.pos.map({p: x[i] for p, x in scale["sides"][k].items()}) for i in range(2))
        above, x = s.pos.map({p: x[k]-50 for p, x in BEST.items() if k in x}), (s[k]-low)/(high-low)
        x = 50+50*x.clip(upper=0)+above*x.clip(lower=0)
        return x.where((s.pos == "G") | (s["ice_"+k] >= scale["start"][k])) if k in WORTH else x
    return pd.DataFrame({k: one(k) for k in scale["sides"]})


# ---------------------------------------------------------------- 5 overall


def nets(e, today):
    """Each goalie's share of the net when healthy: recent games count most, and missed games for nothing.

    A month without work says nothing about his share. Nor does a run of games without him that is too long to be rest
    for someone with his share: he was hurt or away. For one season missed games earn nothing, so those runs count.
    A short record pulls him toward a backup's share. An absence does not.
    """
    g, n = e["goalies"][e["goalies"].day < today], len(e["ids"])
    games = g.groupby(["club", "year", "month", "game"], as_index=False).agg(day=("day", "first"), net=("minutes", "sum"))
    t = g[["who", "club", "year"]].drop_duplicates().merge(games, on=["club", "year"])
    t = t.merge(g[["who", "club", "game", "minutes"]], on=["who", "club", "game"], how="left").fillna(dict(minutes=0.))
    t = t.sort_values(["who", "club", "year", "day", "game"], ignore_index=True)
    played, recent, ever = t.minutes > 0, fade(t.day, today, e["ice"]), fade(t.day, today, e["half"])

    def share(there):
        mine, net, record = (np.bincount(t.who, x*there, n) for x in (recent*t.minutes, recent*t.net, ever*t.net/60))
        return (np.divide(mine, net, out=np.zeros(n), where=net > 0)*record+.35*NEWCOMER)/(record+NEWCOMER)
    there = played.groupby([t.who, t.club, t.month]).transform("any")
    if np.isfinite(e["ice"]):
        run = played.groupby([t.who, t.club, t.year]).cumsum()
        out = (~played).groupby([t.who, t.club, t.year, run]).transform("sum")
        there &= (1-share(there)[t.who])**out >= AWAY
    return share(there)


def ice_time(e, m):
    """Expected minutes a game in each phase when healthy: recent games count most, and missed games for nothing.

    A short record pulls a skater toward the lower quarter of the position. An absence does not.
    A goalie's is his share of the net.
    """
    today, n, pos = opening(e, m), len(e["ids"]), e["pos"][season(e, m)]
    p = e["skaters"][e["skaters"].day < today]
    w, record = fade(p.day, today, e["ice"]), np.bincount(p.who, fade(p.day, today, e["half"]), n)
    spent = dict(five=p.minutes-(p.pp+p.pk)/60, pp=p.pp/60, pk=p.pk/60)
    games = pd.Series(np.bincount(p.who, w, n), pos.index).replace(0, np.nan)
    usual = pd.DataFrame({k: np.bincount(p.who, w*x, n) for k, x in spent.items()}, pos.index).div(games, axis=0)
    low = usual.groupby(pos).transform(lambda x: x.quantile(.25)).fillna(0)
    out = (usual.fillna(0).mul(record, axis=0)+NEWCOMER*low).div(record+NEWCOMER, axis=0)
    return out.assign(five=np.where(pos == "G", 60*nets(e, today), out.five)).add_prefix("ice_")


def main_job(r, pos):
    """Offense and defense as one rating. For goalies it is defense and penalty kill.

    Every goalie has to kill penalties, so unlike a skater he gets nothing for doing it, and doing it badly costs him.

    An even player is split by JOB. The better a player is at one side, the more it counts, smoothly. Everyone plays at
    both ends, so each side keeps at least LEAST of the total.
    """
    job = (pos.map(JOB).fillna(.5)-LEAST)/(1-2*LEAST)
    with np.errstate(invalid="ignore"):         # players without a rating stay without one
        best = TILT*np.logaddexp(np.log(job)+r.offense/TILT, np.log(1-job)+r.defense/TILT)
    return (LEAST*(r.offense+r.defense)+(1-2*LEAST)*best).where(pos != "G", (1-SHORT)*r.defense+SHORT*r.pk)


def relative(s, k, scale):
    """Ice time in a phase against the norm for the position: 1 is the average regular, and minutes past it count less
    and less. They count least for defensemen, who get big minutes more easily, so those say less about the player.
    """
    start = scale["start"][k]
    # Heavy five-on-five minutes distinguish defensemen less than special-team usage.
    powers = dict(EXTRA, D=1/3) if k == "five" else EXTRA
    return ((s["ice_"+k]-start)/(s.pos.map(scale["ice"][k])-start)).clip(lower=0)**s.pos.map(powers)


def points(r, s, scale):
    """Everything about a player in one sum: in each phase, how good he is there times how much he plays there.

    Special-team time goes to better and more trusted skaters, so it only ever adds. Goalies have none. `played` is the share of games that
    count: all of them for talent, and only those he played for a season.
    """
    out, quality = 0., dict(five=main_job(r, s.pos), pp=r.pp, pk=r.pk)
    for k, worth in WORTH.items():
        margin = quality[k]-s.pos.map(scale["base"][k])
        if k == "five":
            margin = margin+(PAST_GOOD-1)*(quality[k]-GOOD).clip(lower=0).where(s.pos != "F", 0)
            margin = margin-(PAST_GOOD-D_PAST_ELITE)*(quality[k]-D_ELITE).clip(lower=0).where(s.pos == "D", 0)
        gain = s.pos.map(worth)*margin*relative(s, k, scale)
        out = out+(gain if k == "five" else gain.clip(lower=0).fillna(0))
    return out*s.played


def lined_up(x, pos, curves):
    """Points beyond the typical regular's, on the league-wide scale: a level, and a slope on either side of it."""
    level, below, above = (pos.map({p: c[i] for p, c in curves.items()}) for i in range(3))
    return level+below*x.clip(upper=0)+above*x.clip(lower=0)


def overall(r, s, scale):
    """The four ratings, ice time in each phase and position in, one number out."""
    return lined_up(points(r, s, scale)-scale["typical"], s.pos, scale["curves"])


# ---------------------------------------------------------------- 6 scale


def softplus(z):
    with np.errstate(invalid="ignore"):         # players without a rating stay without one
        return np.logaddexp(0., z)


def display(x, spec=None):
    """The scale people see: 80 reads 92, an average regular about 73, and the top is open. No rank changes."""
    k = spec or DISPLAY

    def rise(v):
        v = v-k["knee"]
        return k["low"]*v+(k["high"]-k["low"])*k["width"]*softplus(v/k["width"])
    return k["anchor_y"]+rise(x)-rise(k["anchor_x"])


NEEDS = dict(F=["rating", "offense", "defense"], D=["rating", "offense", "defense"], G=["rating", "defense", "pk"])


def complete(out):
    """The same ratings, or an error if anyone lacks a number his position must have."""
    bad = [i for i, x in zip(out.index, out.to_dict("records"))
           if x["pos"] not in NEEDS or not np.isfinite([x[k] for k in NEEDS[x["pos"]]]).all()]
    if bad:
        raise ValueError(f"{len(bad)} players without a full rating, such as {bad[:3]}")
    return out


def rate(e, m, scale=None, bonus=True):
    """All five ratings on one day, as displayed, with what went into them."""
    scale, s = scale or SCALE, sides(e, m, bonus)
    r = rated(s, scale)
    return display(r[list(SIDES)].assign(rating=overall(r, s, scale))).join(s[["pos", "ice_five", "ice_pp", "ice_pk"]])


def today(e):
    """Ratings after the last game, overall on opening day and what the bonus adds."""
    when = e["when"]
    m, start = len(when), int(when.index[when.year == NOW][0])
    out = rate(e, m)
    last = pd.Series(e["last"][m], out.index)
    active = last >= when["first"][start]
    out = out.assign(name=[e["names"][i] for i in e["ids"]], opening_rating=rate(e, start).rating,
                     bonus_points=out.rating-rate(e, m, bonus=False).rating,
                     overall_rank=out.rating[active].rank(ascending=False, method="min"),
                     rank=out.rating[active].groupby(out.pos).rank(ascending=False, method="min"),
                     last_day=[date.fromordinal(int(d)).isoformat() if d else "" for d in last])
    front = ["name", "pos", "rating", *SIDES, "overall_rank", "rank", "opening_rating", "bonus_points",
             "ice_five", "ice_pp", "ice_pk", "last_day"]
    return complete(out[last > 0][front]).rename_axis("id").sort_values("rating", ascending=False, kind="stable")


def this_year(e, year=NOW):
    """How good each player's season was: the same ratings from that season's games alone."""
    e = one_season(e, year)
    out = rate(e, len(e["when"]))
    p = pd.concat([e[k] for k in ("skaters", "goalies")]).groupby("who").minutes.agg(["size", "mean"]).reindex(range(len(out)))
    out = out.assign(name=[e["names"][i] for i in e["ids"]], games=p["size"].to_numpy(), minutes=p["mean"].to_numpy())
    out = out[out.games > 0].astype(dict(games=int))
    out = out.assign(overall_rank=out.rating.rank(ascending=False, method="min"),
                     rank=out.rating.groupby(out.pos).rank(ascending=False, method="min"))
    front = ["name", "pos", "rating", *SIDES, "overall_rank", "rank", "games", "minutes"]
    return complete(out[front]).rename_axis("id").sort_values("rating", ascending=False, kind="stable")

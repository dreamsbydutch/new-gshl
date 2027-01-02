"""Hockey Talent from season files to ratings, on a small made-up league. Every step runs for real."""
from contextlib import contextmanager
from pathlib import Path
import pickle
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

import hockey_engine as engine
from hockey_games import COLUMNS, NOW
from hockey_state import load

YEARS = range(NOW-2, NOW+1)
CLUBS, FORWARDS, DEFENSEMEN = 6, 9, 4
ROSTER = FORWARDS+DEFENSEMEN+1
SKILL = dict(zip(range(1, CLUBS*ROSTER+1), np.random.default_rng(4).normal(size=CLUBS*ROSTER)))
AT = {k: i for i, k in enumerate(COLUMNS)}


def roster(club):
    ids = np.arange(ROSTER)+1+(club-1)*ROSTER
    return ids[:FORWARDS], ids[FORWARDS:-1], ids[-1]


def league():
    """Three seasons of four months, with three games a day. Better players create more and allow less."""
    rng, out = np.random.default_rng(7), {}

    def pick(ids, count, weight):               # without repeats, the heavy ones most often
        return [int(ids[k]) for k in np.argsort(rng.exponential(size=len(ids))/weight)[:count]]
    for y in YEARS:
        s = dict(rows=[], games=[], shifts=[], context=[], kills=[], nets=[])
        for i in range(4*22*CLUBS//2):
            month, day = divmod(i//3, 22)
            day = pd.Timestamp(y-1+(month == 3), (10, 11, 12, 1)[month], 1+day).toordinal()
            if i % 3 == 0:
                order = rng.permutation(CLUBS)+1
            home, away = (int(k) for k in order[i % 3*2:i % 3*2+2])
            game, rows, score = y*10000+i, {}, 0
            for side, club in ((1, home), (-1, away)):
                f, d, g = roster(club)
                rows.update({int(p): [game, int(p), side, k, *[0.]*(len(COLUMNS)-4)] for k, ids in enumerate((f, d, [g])) for p in ids})
                rows[int(g)][AT["time"]] = 3600.
            goalies = [int(roster(c)[2]) for c in (home, away)]

            def five(club):
                f, d, _ = roster(club)          # the first lines and pairs play most
                return [*pick(f, 3, np.linspace(3, 1, FORWARDS)), *pick(d, 2, np.linspace(3, 1, DEFENSEMEN))]
            for _ in range(20):
                lines, seconds = [five(home), five(away)], float(rng.integers(60, 180))
                level = [sum(SKILL[p] for p in k) for k in lines]
                xg = [seconds/3600*2.5*np.exp(.1*(level[j]-level[1-j])) for j in range(2)]
                goals = [int(rng.poisson(xg[j]*np.exp(-.2*SKILL[goalies[1-j]]))) for j in range(2)]
                s["shifts"].append([*lines[0], *lines[1], seconds, rng.integers(-1, 2), np.sign(score), *xg, *goals])
                s["context"].append([game, 0, home, away, *goalies])
                score += goals[0]-goals[1]
                for j, line in enumerate(lines):
                    for p in line:
                        rows[p][AT["time"]] += seconds
                    who = pick(line, 3, np.exp([SKILL[p]+(k < 3) for k, p in enumerate(line)]))
                    rows[who[0]][AT["ixg"]] += xg[j]
                    for p, k in zip(who, ("goals", "a1", "a2")):
                        rows[p][AT[k]] += goals[j]
                    keeper = rows[goalies[1-j]]
                    keeper[AT["xga"]] += xg[j]
                    keeper[AT["allowed"]] += goals[j]
            for j, (up, down) in enumerate(((home, away), (away, home))):
                shooters, killers, xg = five(up), five(down)[1:], .2
                goal = int(rng.poisson(xg))
                s["kills"].append([game, down, up, *killers, *shooters, goalies[1-j], 110., xg, goal, rng.integers(-1, 2)])
                for ids, k in ((shooters, "pp"), (killers, "pk")):
                    for p in ids:
                        for c, x in (("time", 110.), (k, 110.), (k+"x", xg), (k+"g", goal)):
                            rows[p][AT[c]] += x
                rows[shooters[0]][AT["drawn"]] += 2
                rows[killers[0]][AT["committed"]] += 2
                s["nets"] += [[game, goalies[1-j], 1, xg, goal],
                              [game, goalies[1-j], 0, rows[goalies[1-j]][AT["xga"]], rows[goalies[1-j]][AT["allowed"]]]]
            s["rows"] += rows.values()
            s["games"].append([game, day, home, away, score])
        out[y] = {k: np.array(v, float) for k, v in s.items()}
        out[y].update(ids=np.array(list(SKILL)), names=np.array([f"Player {i}" for i in SKILL]))
    return out


@contextmanager
def files(seasons):
    """A folder the engine can read, with births left out so nothing from the real league gets in."""
    with tempfile.TemporaryDirectory() as root, patch.object(engine, "FIRST", YEARS[0]), patch.object(engine, "BIRTHS", "none.json"):
        folder = Path(root)/"hockey-evidence/games"
        folder.mkdir(parents=True)
        for y, s in seasons.items():
            np.savez(folder/f"{y}.npz", **s)
        yield root


def learned(seasons):
    with files(seasons) as root:
        return engine.learned(root)


def changed(seasons, y, **parts):
    return {**seasons, y: {**seasons[y], **parts}}


class PipelineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.league = league()
        cls.e = learned(cls.league)
        cls.talent, cls.season = engine.today(cls.e), engine.this_year(cls.e)

    def test_everyone_gets_the_ratings_of_his_position(self):
        for t in (self.talent, self.season):
            self.assertEqual(len(t), len(SKILL))
            self.assertTrue(np.isfinite(t.rating).all() and t.index.is_unique)
            self.assertTrue(t[t.pos != "G"][["offense", "defense"]].notna().all(axis=None))
            self.assertTrue(t[t.pos == "G"][["offense", "pp"]].isna().all(axis=None))
            self.assertTrue(t[t.pos == "G"][["defense", "pk"]].notna().all(axis=None))

    def test_better_players_rate_higher(self):
        t = self.talent
        for p in "FDG":
            mine = t.rating[t.pos == p]
            self.assertGreater(np.corrcoef(mine, [SKILL[i] for i in mine.index])[0, 1], .5)

    def test_rating_changes_nothing_it_was_given(self):
        rules = [engine.SCALE, engine.BEST, engine.DISPLAY, engine.JOB, engine.EXTRA, engine.WORTH, engine.PROOF, engine.FIRM]
        before = pickle.dumps((self.e, rules))
        talent, season = engine.today(self.e), engine.this_year(self.e)
        engine.this_year(self.e, NOW-1)
        self.assertEqual(pickle.dumps((self.e, rules)), before)
        pd.testing.assert_frame_equal(talent, self.talent, check_exact=True)
        pd.testing.assert_frame_equal(season, self.season, check_exact=True)
        pd.testing.assert_frame_equal(engine.today(self.e), self.talent, check_exact=True)

    def test_the_order_of_the_files_does_not_matter(self):
        rng, mixed = np.random.default_rng(1), {}
        for y, s in self.league.items():
            p = rng.permutation(len(s["shifts"]))
            mixed[y] = {**s, **{k: rng.permutation(s[k]) for k in ("rows", "games", "kills", "nets")},
                        "shifts": s["shifts"][p], "context": s["context"][p]}
        e = learned(mixed)
        pd.testing.assert_frame_equal(engine.today(e).sort_index(), self.talent.sort_index(), rtol=1e-8)
        pd.testing.assert_frame_equal(engine.this_year(e).sort_index(), self.season.sort_index(), rtol=1e-8)

    def test_later_games_never_reach_back(self):
        s = self.league[NOW]
        rows, shifts, nets = s["rows"].copy(), s["shifts"].copy(), s["nets"].copy()
        rows[:, [AT[k] for k in ("goals", "ixg", "a1", "allowed")]] *= 5
        shifts[:, 13:] *= 5
        nets[:, 3:] *= 5
        e = learned(changed(self.league, NOW, rows=rows, shifts=shifts, nets=nets))
        start = int(e["when"].index[e["when"].year == NOW][0])
        pd.testing.assert_frame_equal(engine.rate(e, start), engine.rate(self.e, start), check_exact=True)
        self.assertGreater((engine.today(e).rating-self.talent.rating).abs().max(), 1)

    def test_opening_night_with_no_goals_power_plays_or_penalty_kills(self):
        s, rows = self.league[NOW], self.league[NOW]["rows"].copy()
        game = s["games"][0, 0]
        rows[:, [AT[k] for k in ("pp", "pk", "ppx", "pkx", "ppg", "pkg", "goals", "a1", "a2", "allowed")]] = 0
        rows, shifts = rows[rows[:, 0] == game], s["shifts"][s["context"][:, 0] == game].copy()
        shifts[:, [12, 15, 16]] = 0
        ghost = np.zeros((1, len(COLUMNS)))     # drew a penalty, without ice time or a name
        ghost[0, :4], ghost[0, AT["drawn"]] = [game, 9999, 0, -1], 2
        empty = np.array([], float)             # how hockey_games.py saves a part with nothing in it
        with np.errstate(all="raise"):
            e = learned(changed(self.league, NOW, games=s["games"][:1], rows=np.vstack([rows, ghost]), shifts=shifts,
                                context=s["context"][s["context"][:, 0] == game], kills=empty, nets=empty))
            talent, season = engine.today(e), engine.this_year(e)
        self.assertFalse(any(np.isnan(t[:, engine.SKATER.index("pp_play")]).any() for t in e["table"]["own"].values()))
        self.assertEqual((len(talent), len(season)), (len(SKILL), 2*ROSTER))
        # One night changes little, and proves nothing about a goalie.
        self.assertLess((talent.rating-talent.opening_rating).abs().max(), 10)
        self.assertLess(season.rating[season.pos == "G"].max(), 110)

    def test_a_bad_season_file_stops_everything(self):
        s, last = self.league[NOW], self.league[NOW-1]

        def put(k, row, column, value):
            x = s[k].copy()
            x[row, column] = value
            return {k: x}
        twice = {k: np.vstack([s[k], s[k][:1]]) for k in ("rows", "games", "nets")}
        bad = {"a number is missing": put("shifts", 5, 13, np.nan), "listed twice in a game": dict(rows=twice["rows"]),
               "a game listed twice": dict(games=twice["games"]), "counted twice": dict(nets=twice["nets"]),
               "below zero": put("rows", 3, AT["goals"], -1), "no club or position": put("rows", 3, AT["side"], 0),
               "no length": put("shifts", 5, 10, 0), "on the ice twice": put("shifts", 5, 0, s["shifts"][5, 1]),
               "did not dress": put("shifts", 5, 0, 9999), "do not match": dict(games=s["games"][1:]),
               "not listed": put("kills", 0, 0, 5), "plays itself": put("games", 0, 3, s["games"][0, 2]),
               "before the season": put("games", 0, 1, last["games"][0, 1])}
        for reason, parts in bad.items():
            with self.subTest(reason), files(changed(self.league, NOW, **parts)) as root:
                with self.assertRaisesRegex(ValueError, f"{NOW} season file: .*{reason}"):
                    load(root, YEARS)
        with files({**self.league, NOW: {k: x for k, x in s.items() if k != "nets"}}) as root:
            with self.assertRaisesRegex(ValueError, "a part is missing"):
                load(root, YEARS)

    def test_a_player_without_a_full_rating_stops_everything(self):
        for p, k in (("F", "offense"), ("D", "rating"), ("G", "pk")):
            out = self.talent.copy()
            who = out.index[out.pos == p][0]
            out.loc[who, k] = np.nan
            with self.assertRaisesRegex(ValueError, str(who)):
                engine.complete(out)
        self.assertIs(engine.complete(self.talent), self.talent)

    def test_numbers_only_move_on_purpose(self):
        """If you meant to change ratings, copy the numbers this prints. If you did not, something broke."""
        want = {12: [83.16, 103.93, 75.27, np.nan],
                1: [64.4, 58.1, 68.02, np.nan], 15: [62.48, 57.45, 61.72, np.nan], 10: [72.48, 73.46, 68.58, 66.74],
                38: [66.58, 54.68, 62.57, 26.05], 14: [92.38, np.nan, 89.82, 88.15], 42: [97.36, np.nan, 110.61, 67.72]}
        t = self.talent
        found = {int(i): t.loc[i, ["rating", "offense", "defense", "pk"]].astype(float).round(2).tolist() for i in want}
        for i, x in want.items():
            np.testing.assert_allclose(found[i], x, rtol=0, atol=.011, err_msg=f"player {i}, now {found}")


class StayTest(unittest.TestCase):
    def test_going_back_to_a_former_club_starts_a_new_stay(self):
        # Player 1 plays two games for club 1, two for club 2, then two for club 1 again. All ten others stay put.
        def lineup(game):
            mine, theirs = np.arange(10, 15), np.arange(20, 25)
            (theirs if game in (2, 3) else mine)[0] = 1
            return [*mine, *theirs, 3600., 0, 0, 0, 0, 0, 0]
        ids = pd.Index([1, *range(10, 15), *range(20, 25)])
        s = dict(shifts=np.array([lineup(g) for g in range(6)], float), context=np.array([[g] for g in range(6)]),
                 games=pd.DataFrame(dict(day=range(6), home=1, away=2, month=0), index=range(6)))
        t = engine.with_without(s, ids, 2027)
        mine = t[t.who == 0].sort_values("day")
        self.assertEqual(mine.club.tolist(), [1, 1, 2, 2, 1, 1])
        self.assertEqual((mine.hours_on.sum(), mine.hours_off.sum()), (6, 0))


if __name__ == "__main__":
    unittest.main()

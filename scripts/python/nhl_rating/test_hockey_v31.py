from pathlib import Path
import unittest

import numpy as np
import pandas as pd

import hockey_v31 as v


def lessons(seed=2, months=range(7, 11)):
    """Blocks where forwards' and defensemen's scoring matter differently, and goals differ from chances."""
    rng, blocks, n = np.random.default_rng(seed), {}, len(v.COLUMNS)
    f, d = (v.COLUMNS.index(("attack", "scoring", p)) for p in "FD")
    for m in months:
        x = rng.normal(size=(2000, n))
        y = np.column_stack([x[:, f]+.2*x[:, d], 3*x[:, f]+.6*x[:, d]])       # chances, goals
        blocks[m] = dict(hours=2000., gram=x.T @ x, rhs=x.T @ y)
    return blocks


class FormulaTest(unittest.TestCase):
    def test_positions_can_share_one_formula_or_differ(self):
        def pair(tie):
            w = v.walk(lessons(), tie, 1.)[11]
            return w["attack", "scoring", "F"], w["attack", "scoring", "D"]
        apart, near, same = pair(1.), pair(8.), pair(1e9)
        self.assertAlmostEqual(same[0], same[1], 3)
        self.assertGreater(apart[0]-apart[1], near[0]-near[1])
        self.assertGreater(near[0]-near[1], same[0]-same[1])

    def test_the_lesson_blends_chances_and_goals(self):
        chances, goals, half = (v.walk(lessons(), 8., mix)[11] for mix in (1., 0., .5))
        np.testing.assert_allclose(half, (chances+goals)/2)
        self.assertGreater(goals["attack", "scoring", "F"], 2*chances["attack", "scoring", "F"])

    def test_formulas_come_from_earlier_months_only(self):
        blocks = lessons()
        first = v.walk(blocks, 8., .5)
        self.assertEqual(sorted(first), [8, 9, 10, 11])
        blocks[10] = {**blocks[10], "rhs": -blocks[10]["rhs"]}
        second = v.walk(blocks, 8., .5)
        pd.testing.assert_series_equal(first[10], second[10])
        self.assertGreater((first[11]-second[11]).abs().max(), .1)

    def test_inputs_reach_only_their_own_position(self):
        x = v.by_position(np.ones((3, 2)), np.array(["F", "D", "G"]))
        self.assertEqual(x.tolist(), [[1, 1, 0, 0], [0, 0, 1, 1], [0, 0, 0, 0]])


class WorkloadTest(unittest.TestCase):
    def minutes(self, skaters, nets=(), pos="FFFF", today=400, month=9):
        s = pd.DataFrame(skaters, columns=["who", "month", "day", "minutes"])
        g = pd.DataFrame(nets, columns=["who", "month", "day", "minutes", "net"])
        return v.workload(s, g, month, today, np.array(list(pos)))

    def test_missed_games_cost_nothing_but_recent_games_count_most(self):
        full = [(0, 1, d, 20.) for d in range(300, 340)]
        hurt = [(1, 1, d, 20.) for d in range(300, 340, 2)]
        rising = [(2, 1, d, 10.+10*(d >= 320)) for d in range(300, 340)]
        falling = [(3, 1, d, 20.-10*(d >= 320)) for d in range(300, 340)]
        out = self.minutes(full+hurt+rising+falling)
        self.assertLess(abs(out[0]-out[1]), .4)
        self.assertGreater(out[2], out[3]+.5)

    def test_later_games_are_not_known_yet(self):
        early = [(0, 1, 300, 20.), (1, 1, 300, 10.)]
        np.testing.assert_array_equal(self.minutes(early, pos="FF"), self.minutes(early+[(1, 9, 401, 30.)], pos="FF"))

    def test_goalies_are_judged_on_months_they_played(self):
        # One starter missed half the year. Both took 60 of 80 hours in the months they played.
        whole = [(0, m, 100*m, 1800., 2400.) for m in (1, 2)]
        nets = [*whole, (1, 2, 200, 1800., 2400.), (2, 2, 200, 120., 2400.)]
        out = self.minutes([], nets, "GGG", today=300, month=3)
        self.assertLess(abs(out[0]-out[1]), 3)
        self.assertGreater(out[1], 2*out[2])
        self.assertLess(out[0], 45)


class ValueTest(unittest.TestCase):
    WEIGHT, FRINGE = dict(five=1.5, special=1., goalie=1.), dict(F=-.2, D=-.1, G=-.05)

    def table(self, **columns):
        base = dict.fromkeys(["attack", "defense", "power", "kill", "discipline", "saving"], 0.)
        n = len(next(iter(columns.values())))
        return pd.DataFrame({**{k: [x]*n for k, x in base.items()}, "pos": ["F"]*n, "ev_share": [.8]*n, **columns})

    def test_more_ice_helps_anyone_better_than_a_fringe_player(self):
        t = self.table(attack=[-.1, -.1, -.3, -.3])            # below average, then below fringe
        out = v.value(t, np.array([20., 10., 20., 10.]), self.WEIGHT, self.FRINGE)
        self.assertGreater(out[0], out[1])
        self.assertGreater(out[1], 0)
        self.assertLess(out[2], out[3])

    def test_groups_carry_their_own_weight(self):
        t = self.table(attack=[1., 0, 0], power=[0, 1., 0], saving=[0, 0, 1.])
        np.testing.assert_allclose(v.rate(t, dict(five=2., special=3., goalie=5.)), [1.6, 3, 5])

    def test_the_scale_has_no_cap_and_keeps_equal_steps(self):
        anchors = dict(average=5., best=35.)
        out = v.score(pd.Series([5., 35., 65., -25.]), anchors)
        self.assertEqual(out.tolist(), [50, 100, 150, 0])

    def test_balance_follows_whole_games(self):
        rng = np.random.default_rng(4)
        x = rng.normal(size=(20000, 3))*[.3, .1, .2]
        games = pd.DataFrame(x, columns=["five", "special", "goalie"])
        games["actual"] = x @ [2, 1, .5]+rng.normal(size=len(x))
        found = v.balance(games)
        for k, true in zip(found, [2, 1, .5]):
            self.assertAlmostEqual(found[k], true, delta=.12)
        few = v.balance(games.head(20))                 # little evidence stays near one
        self.assertLess(abs(few["special"]-1), .3)

    def test_regulars_are_the_most_used_at_each_position(self):
        pos = np.array(["F"]*30+["D"]*10+["G"]*3)
        hours = np.r_[np.arange(30, 0, -1), np.arange(10, 0, -1), [50, 20, 1]].astype(float)
        t = pd.DataFrame(dict(who=np.arange(43), year=2025, club=1, minutes=hours*60))
        e = dict(skaters=t[t.who < 40], nets=t[t.who >= 40], ids=pd.Index(range(43)))
        found, regular = v.regular(e, 2025, pos)
        np.testing.assert_allclose(found, hours)
        self.assertEqual(np.flatnonzero(regular).tolist(), [*range(12), *range(30, 36), 40, 41])

    def test_shortened_names_never_replace_full_ones(self):
        seasons = {y: dict(ids=np.array([1, 2, 3]), names=np.array(k)) for y, k in (
            (2026, ["Bo Horvat", "J.T. Miller", "A. Fox"]), (2027, ["B. Horvat", "J. Miller", "Adam Fox"]))}
        self.assertEqual(v.full_names(seasons), {1: "Bo Horvat", 2: "J.T. Miller", 3: "Adam Fox"})


if __name__ == "__main__":
    unittest.main()

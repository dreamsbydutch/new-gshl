import unittest

import numpy as np
import pandas as pd

import hockey_v32 as v
from hockey_state import SKATER


def table(hours):
    out = np.zeros((len(hours), len(SKATER)))
    out[:, SKATER.index("hours")] = hours
    return out


def lessons(forward, defense, seed=5, months=range(7, 11)):
    """Blocks where light use changes results by a known net amount at each position."""
    rng, blocks, n = np.random.default_rng(seed), {}, len(v.COLUMNS)
    f, d = (v.COLUMNS.index(("net", "light_use", p)) for p in "FD")
    for m in months:
        x = rng.normal(size=(3000, n))
        y = np.repeat((forward*x[:, f]+defense*x[:, d])[:, None], 2, axis=1)
        blocks[m] = dict(hours=3000., gram=x.T @ x, rhs=x.T @ y)
    return blocks


class LightUseTest(unittest.TestCase):
    def test_regulars_are_zero_and_it_rises_as_ice_time_falls(self):
        jobs = v.REGULARS["F"]*v.CLUBS
        hours = np.r_[np.linspace(50, 20, jobs), 15, 10, 0]
        out = v.light_use(table(hours), np.array(["F"]*len(hours)), np.ones(len(hours), bool))
        self.assertEqual(out[:jobs].max(), 0)
        np.testing.assert_allclose(out[jobs:], [.25, .5, 0])      # newcomers have their own input

    def test_each_position_has_its_own_bar(self):
        hours = np.r_[np.full(v.REGULARS["F"]*v.CLUBS, 20.), np.full(v.REGULARS["D"]*v.CLUBS, 40.), 20, 20, 30]
        pos = np.array(["F"]*v.REGULARS["F"]*v.CLUBS+["D"]*v.REGULARS["D"]*v.CLUBS+["F", "D", "G"])
        out = v.light_use(table(hours), pos, np.ones(len(pos), bool))
        self.assertEqual(out[-3:].tolist(), [0, .5, 0])

    def test_players_who_left_do_not_move_the_bar(self):
        jobs = v.REGULARS["D"]*v.CLUBS
        hours, pos = np.r_[np.full(jobs, 10.), 5, np.full(50, 90.)], np.array(["D"]*(jobs+51))
        active = np.r_[np.ones(jobs+1, bool), np.zeros(50, bool)]
        self.assertAlmostEqual(v.light_use(table(hours), pos, active)[jobs], .5)


class FormulaTest(unittest.TestCase):
    def test_light_use_is_learned_separately_from_earlier_months(self):
        blocks = lessons(.3, -.2)
        first = v.walk(blocks)
        self.assertAlmostEqual(first[11]["net", "light_use", "F"], .3, delta=.05)
        self.assertAlmostEqual(first[11]["net", "light_use", "D"], -.2, delta=.05)
        blocks[10] = {**blocks[10], "rhs": -blocks[10]["rhs"]}
        second = v.walk(blocks)
        pd.testing.assert_series_equal(first[10], second[10])
        self.assertLess(second[11]["net", "light_use", "F"], first[11]["net", "light_use", "F"])

    def test_ratings_match_version_31_except_for_light_use(self):
        jobs = {p: v.REGULARS[p]*v.CLUBS for p in "FD"}
        pos = np.array(["F"]*(jobs["F"]+1)+["D"]*(jobs["D"]+1)+["G"])
        n, rng = len(pos), np.random.default_rng(1)
        state = rng.random((n, len(SKATER)))
        state[:, SKATER.index("hours")] = np.where(np.isin(np.arange(n), [jobs["F"], n-2]), 5., 10.)
        ids = pd.Index(range(n))
        e = dict(ids=ids, when=pd.DataFrame(dict(first=[400], year=[2025])), states={v.HALF: {0: state}},
                 pos={2025: pd.Series(pos, index=ids)}, last=np.full((1, n), 390.))
        weights = v.walk(lessons(.3, -.2))[11]
        kill = pd.Series(.1, index=pd.MultiIndex.from_tuples(v.v31.KILL_COLUMNS))
        new = v.rating(e, 0, weights, kill, np.zeros(n))
        old = v.v31.rating(e, 0, weights.drop(index="net", level=0), kill, np.zeros(n))
        change = (new[["attack", "defense"]]-old[["attack", "defense"]]).to_numpy()
        light = np.flatnonzero(np.abs(change).max(axis=1) > 1e-12)
        self.assertEqual(light.tolist(), [jobs["F"], n-2])
        np.testing.assert_allclose(change[:, 0], change[:, 1])     # split evenly, so only the net moves
        self.assertGreater(change[jobs["F"], 0], 0)
        self.assertLess(change[n-2, 0], 0)
        pd.testing.assert_series_equal(new.kill, old.kill)


if __name__ == "__main__":
    unittest.main()

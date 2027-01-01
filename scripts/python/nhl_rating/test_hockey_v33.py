import unittest

import numpy as np
import pandas as pd

import hockey_v33 as v

EQUAL = dict(five=1., special=1., goalie=1.)


def season(seed, forward=1., defense=1., miss=0., rows=60000, games=4000):
    """Made-up results with known position weights and a known shortfall for fringe players."""
    rng = np.random.default_rng(seed)
    hours = np.full(rows, .01)
    z = np.column_stack([rng.normal(size=(rows, 2)), rng.integers(0, 2, (rows, 4)), np.ones(rows)]).astype(float)
    rate = z @ np.r_[forward, defense, np.full(4, miss/2/.8), 0]
    goals = hours*rate+rng.normal(size=rows)*.1*np.sqrt(hours)
    w = pd.DataFrame(rng.normal(size=(games, 4)), columns=["F", "D", "special", "goalie"])
    fringe = rng.integers(0, 3, (games, 3)).astype(float)
    w[["fringe_F", "fringe_D", "fringe_G"]] = fringe
    w["actual"] = forward*w.F+defense*w.D+w.special+w.goalie+miss*fringe.sum(axis=1)+.1*rng.normal(size=games)
    return dict(left=z.T @ (z*hours[:, None]), right=z.T @ goals, square=(goals**2/hours).sum(), count=rows,
                saves=np.array([miss*5000, 5000.]), whole=w)


class LearnTest(unittest.TestCase):
    def test_nothing_is_corrected_without_evidence(self):
        self.assertEqual(v.learn({}, EQUAL), dict(stretch=1., miss=0.))

    def test_it_recovers_a_known_stretch_and_shortfall(self):
        found = v.learn({2020: season(1, defense=1.3), 2021: season(2, defense=1.3)}, EQUAL)
        self.assertAlmostEqual(found["stretch"], 1.3, delta=.03)
        found = v.learn({2020: season(3, miss=-.1), 2021: season(4, miss=-.1)}, EQUAL)
        self.assertAlmostEqual(found["stretch"], 1., delta=.03)
        self.assertAlmostEqual(found["miss"], -.1, delta=.02)

    def test_a_useless_sample_counts_as_no_evidence(self):
        c, cover = np.array([1., -.2, 0]), np.eye(3)
        self.assertEqual(v.ratio(c, cover), (0., np.inf))
        self.assertAlmostEqual(v.pool([(0., .2), (0., np.inf), (.4, .2)])[0], .2)

    def test_steadier_evidence_counts_for_more(self):
        estimate, error = v.pool([(0., .1), (1., .3)])
        self.assertAlmostEqual(estimate, .1)
        self.assertLess(error, .1)


class RatingTest(unittest.TestCase):
    def test_only_defensemen_at_five_on_five_are_stretched(self):
        t = pd.DataFrame(dict(pos=["F", "D", "G"], attack=[1., 1, 0], defense=[-1., -1, 0], power=[1., 1, 0],
                              saving=[0., 0, 1]))
        out = v.stretched(t, 1.1)
        self.assertEqual(out.attack.tolist(), [1, 1.1, 0])
        self.assertEqual(out.defense.tolist(), [-1, -1.1, 0])
        pd.testing.assert_frame_equal(out[["power", "saving"]], t[["power", "saving"]])
        pd.testing.assert_frame_equal(v.stretched(out, 1/1.1), t)

    def test_fringe_players_are_found_from_earlier_games_only(self):
        n = v.JOBS["D"]+2
        t = pd.DataFrame(dict(who=np.arange(n), month=0, day=100, minutes=np.arange(n, 0, -1.)))
        none = t.iloc[:0]
        e = dict(when=pd.DataFrame(dict(first=[90, 150])), last=np.zeros((3, n)), skaters=t, nets=none)
        pos = np.array(["D"]*n)
        self.assertEqual(np.flatnonzero(v.fringe(e, 1, pos)).tolist(), [n-2, n-1])
        later = pd.DataFrame(dict(who=[n-1], month=1, day=160, minutes=1e6))
        e["skaters"] = pd.concat([t, later])
        self.assertEqual(np.flatnonzero(v.fringe(e, 1, pos)).tolist(), [n-2, n-1])


if __name__ == "__main__":
    unittest.main()

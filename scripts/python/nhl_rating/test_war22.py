import unittest
import numpy as np
import pandas as pd
from war22 import stable_gap, reserve_gap, weights, teammate, alternatives


class RecordedGoalies(unittest.TestCase):
    def test_reference_cutoffs(self):
        self.assertEqual(stable_gap(0.2, 100, []), 0.2)
        self.assertAlmostEqual(stable_gap(0.4, 10000, [999, 0.1, 0.2, 0.3]), 0.3)
        self.assertEqual(reserve_gap([(1, 10)], 0.25), 0.25)
        self.assertAlmostEqual(
            reserve_gap([(999, 1), (-1, 10), (-2, 10), (-3, 40)], 0), 0.1
        )

    def test_teammate_excludes_focal_player(self):
        a = pd.DataFrame(
            dict(
                shares=[{"a": 0.5, "b": 0.5}, {"a": 1.0}, {"b": 1.0}],
                centered=[200.0, -3.0, 1.0],
                hours=[10.0, 5.0, 25.0],
            )
        )
        self.assertAlmostEqual(teammate(a)[0], 0.5 * (-3 / 30 + 1 / 50))
        a.loc[0, "centered"] = 0
        self.assertAlmostEqual(teammate(a)[0], -0.04)

    def test_exposure_and_conservation(self):
        g = pd.DataFrame(
            dict(
                hours=[60.0, 10.0],
                schedule=[82, 82],
                saving=[18.0, -4.0],
                centered=[6.0, -6.0],
                gar=[19.0, -4.0],
                ga=[110, 15],
                faced=[1000, 140],
                glm=[16.0, 0.0],
                shares=[{"x": 1.0}, {"x": 1.0}],
            )
        )
        a = alternatives(g, 0.2, 0.1, 0.5)
        for k in ["context", "era", "glm_mix"]:
            self.assertAlmostEqual(a[k].sum(), g.gar.sum())
        np.testing.assert_allclose(a["workload"], [18, -4])
        np.testing.assert_allclose(a["stable"], [13, -5])
        self.assertAlmostEqual(a["reliability"].iloc[0], 16)

    def test_conversion_warmup_and_bounds(self):
        a = pd.DataFrame(dict(F=[100, -100], D=[0, 0], G=[0, 0], w=[1000, -1000]))
        np.testing.assert_allclose(weights([a] * 2), [1, 1, 1])
        np.testing.assert_allclose(weights([a] * 3), [1.5, 1, 1])

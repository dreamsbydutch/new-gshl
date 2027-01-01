import unittest

import numpy as np
import pandas as pd

import hockey_v35 as v


def season(seed, defense=v.FLAT["D"], goalies=v.FLAT["G"], count=1000):
    """Made-up players whose positions follow the mix, until each position's values are bent by a curve."""
    rng = np.random.default_rng(seed)
    share = v.shares(np.arange(1, count+1))
    draw = rng.random(count)
    pos = np.where(draw < share["G"], "G", np.where(draw < share["G"]+share["D"], "D", "F"))
    t = pd.DataFrame(dict(value=np.sort(rng.gamma(2., 4., count))[::-1], pos=pos))
    return t.assign(value=v.lined_up(t.value, t.pos, dict(F=v.FLAT["F"], D=defense, G=goalies)), regular=t.value > 5)


class MixTest(unittest.TestCase):
    def test_the_top_hundred_follow_the_two_requested_ratios(self):
        for rank in (1, 50, 100):
            x = v.shares(rank)
            self.assertAlmostEqual(x["F"]/x["D"], 3.5)
            self.assertAlmostEqual((x["F"]+x["D"])/x["G"], 9.25)

    def test_defensemen_even_out_and_goalies_thin_out_lower_down(self):
        x = v.shares(np.arange(1, 1201))
        forwards, skaters = x["F"]/x["D"], (x["F"]+x["D"])/x["G"]
        self.assertTrue((np.diff(forwards) <= 1e-12).all() and (np.diff(skaters) >= -1e-12).all())
        np.testing.assert_allclose(forwards[[999, 1199]], 1)
        np.testing.assert_allclose(skaters[[999, 1199]], 11)
        np.testing.assert_allclose(sum(x.values()), 1)
        self.assertGreater(skaters[599], 10)

    def test_it_counts_positions_at_each_depth(self):
        found = v.mix([5, 9, 1, 7], ["F", "G", "D", "F"], np.array([1, 2, 4, 9]))
        self.assertEqual({p: x.tolist() for p, x in found.items()},
                         dict(G=[1, 1, 1, 1], D=[0, 0, 1, 1], F=[0, 1, 2, 2]))


class CurveTest(unittest.TestCase):
    def test_nobody_passes_a_player_at_the_same_position(self):
        t = season(1)
        moved = v.lined_up(t.value, t.pos)
        for p in v.TARGET:
            q = t.pos == p
            self.assertEqual(t.value[q].rank().tolist(), moved[q].rank().tolist())
        pd.testing.assert_series_equal(moved[t.pos == "F"], t.value[t.pos == "F"], check_names=False)

    def test_the_two_pieces_meet_at_the_average_regular(self):
        worth = pd.Series([v.KNEE-1, v.KNEE, v.KNEE+1])
        out = v.lined_up(worth, ["D"]*3, dict(D=(1., 2., .5)))
        np.testing.assert_allclose(out, [2*v.KNEE-1, 2*v.KNEE+1, 2*v.KNEE+3.5])

    def test_the_fit_undoes_squeezed_positions(self):
        t = [season(k, defense=(2., .7, 0.), goalies=(1., .6, 0.)) for k in range(4)]
        curves = v.fit_curves(t)
        self.assertEqual(curves["F"], v.FLAT["F"])
        self.assertLess(v.misfit(t, curves), v.misfit(t, v.FLAT)/3)

    def test_the_mix_is_not_a_quota(self):
        usual, strong = season(3), season(3)
        strong.loc[strong.pos == "D", "value"] += 4
        depth = np.array([100])
        few, many = (v.mix(v.lined_up(t.value, t.pos), t.pos, depth)["D"][0] for t in (usual, strong))
        self.assertGreater(many, few+10)


class ScaleTest(unittest.TestCase):
    def test_average_regular_and_best_player_anchor_the_scale(self):
        t = [season(5), season(6)]
        found = v.anchors(t, v.FLAT)
        self.assertAlmostEqual(found["average"], np.mean([x.value[x.regular].mean() for x in t]))
        self.assertAlmostEqual(found["best"], np.mean([x.value.max() for x in t]))


if __name__ == "__main__":
    unittest.main()

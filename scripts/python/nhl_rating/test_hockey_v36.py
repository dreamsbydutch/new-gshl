import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

import hockey_v34 as v34
import hockey_v36 as v

DAY = 740000


def sides(pp=(np.nan, 0.), pk=(np.nan, 0.), main=100.):
    """One forward's overall points from a rating and a share of the club's time in each phase."""
    s = pd.DataFrame(dict(pp_share=[pp[1]], pk_share=[pk[1]]))
    return float(v.mixed(pd.Series([main]), s, pd.DataFrame(dict(pp=[pp[0]], pk=[pk[0]]))).iloc[0])


class WorkloadTest(unittest.TestCase):
    def projection(self, count, gap, position="F", later=()):
        # Two peers at ten minutes fix the position's lower quartile at ten.
        rows = [(0, 0, DAY-gap-2*i, 20.) for i in range(count)]
        rows += [(1, 0, DAY-1, 10.), (2, 0, DAY-1, 10.), *later]
        skaters = pd.DataFrame(rows, columns=["who", "month", "day", "minutes"])
        nets = pd.DataFrame(dict(who=[3], month=[0], day=[DAY-3], minutes=[60.], net=[180.]))
        pos = pd.Series([position]*3+["G"])
        base = v.v31.workload(skaters, nets, 1, DAY, pos.to_numpy())
        e = dict(skaters=skaters, minutes={1: base}, pos={2027: pos},
                 when=pd.DataFrame(dict(first=[DAY-900, DAY], year=[2026, 2027])))
        return base, v.workload(e, 1)

    def test_long_absence_blends_both_half_lives_and_still_fades_daily(self):
        base, result = self.projection(160, 480)
        self.assertAlmostEqual(base[0], 15.97533148)
        self.assertAlmostEqual(result[0], 18.85454784)
        self.assertAlmostEqual(self.projection(160, 570)[1][0], 18.75338572)
        # 52.50 games on the two-year clock give partial protection.
        self.assertAlmostEqual(self.projection(90, 480, "D")[1][0], 17.21277517)

    def test_few_games_regular_workloads_and_goalies_are_unchanged(self):
        for count, gap in [(0, 480), (15, 480), (160, 1)]:
            base, result = self.projection(count, gap)
            np.testing.assert_array_equal(result, base)

    def test_future_games_cannot_change_a_return_forecast(self):
        later = [(0, 1, DAY+i, 5.) for i in range(20)]
        np.testing.assert_array_equal(self.projection(160, 480, later=later)[1],
                                      self.projection(160, 480)[1])


class SpecialTeamsTest(unittest.TestCase):
    def test_the_requested_weights(self):
        full = v.FULL
        self.assertAlmostEqual(sides(), 92.5)
        self.assertAlmostEqual(sides(pp=(80., full)), 87.5+10)
        self.assertAlmostEqual(sides(pk=(80., full)), 87.5+8)
        self.assertAlmostEqual(sides(pp=(80., full), pk=(60., full)), 82.5+12+6)
        self.assertAlmostEqual(sides(pp=(100., full), pk=(100., full)), 107.5)

    def test_playing_a_phase_never_lowers_anyone(self):
        for main in (-10., 20., 60., 110.):
            alone = sides(main=main)
            for rating in (-20., 10., 50., 100.):
                one = sides(pk=(rating, .5), main=main)
                self.assertGreaterEqual(one, alone-1e-9)
                self.assertGreaterEqual(sides(pk=(rating, .5), pp=(-20., .5), main=main), one-1e-9)

    def test_the_extra_power_play_weight_ramps_with_both_shares(self):
        self.assertAlmostEqual(sides(pp=(90., .20), pk=(80., .20)), sides())
        self.assertAlmostEqual(sides(pp=(80., .30), pk=(80., .20)), 97.5)
        self.assertAlmostEqual(sides(pp=(80., .25), pk=(80., .30)), (95.5+102.5)/2)
        self.assertAlmostEqual(sides(pp=(80., .30), pk=(80., .25)), (97.5+102.5)/2)
        self.assertAlmostEqual(sides(pp=(80., .25), pk=(80., .25)), (92.5+97.5+95.5+102.5)/4)

    def test_missing_penalty_kill_rating_keeps_the_power_play_only_weight(self):
        self.assertAlmostEqual(sides(pp=(80., .50), pk=(np.nan, .50)), 87.5+10)

    def test_a_weak_phase_leaves_the_other_credit_intact(self):
        self.assertAlmostEqual(sides(pp=(80., .50), pk=(20., .50)), sides(pp=(80., .50)))
        self.assertAlmostEqual(sides(pp=(30., .50), pk=(80., .50)), sides(pk=(80., .50)))

    def test_shares_come_from_recent_games_and_one_game_is_not_enough(self):
        rows = pd.DataFrame(dict(who=[0]*20+[1], pp=[60.]*20+[120.], pk=0., club_pp=240., club_pk=240.))
        e = dict(ids=[7, 8], when=pd.DataFrame(dict(first=[DAY], year=[2027])), last=np.array([[DAY]]))
        found = v.shares(e, {2027: (rows, np.full(21, DAY-5.))}, 0)
        self.assertGreater(found[0, 0], v.SHARE)
        self.assertLess(found[1, 0], v.SHARE)
        self.assertEqual(found[0, 1], 0)


class PlayTest(unittest.TestCase):
    def test_a_strength_covers_half_of_a_weakness_it_makes_up_for(self):
        offense, defense = pd.Series([.3, .1, -.2, .2, -.1]), pd.Series([-.1, -.3, .5, .2, -.2])
        np.testing.assert_allclose(v.covered(offense, defense), [.05, .05, .1, 0, 0])

    def test_penalties_drawn_are_offense_and_taken_are_defense(self):
        f = pd.DataFrame(dict(pos=["F", "D", "G"], attack=.1, defense=.1, power=.1, kill=.1, ev_share=.8, saving=.2,
                              discipline=[.1, -.1, 0]))
        table = np.full((3, len(v.SKATER)), .5)
        share = np.array([[.5, .1], [.1, .5], [0, 0]])
        out = v.sides(f, table, share)
        even, penalty = .08*v.BALANCE["five"], .1*v.BALANCE["special"]
        np.testing.assert_allclose(out.offense[:2], [even+penalty, even])
        np.testing.assert_allclose(out.defense[:2], [even, even-penalty])
        np.testing.assert_allclose(out[["pp", "pk"]], [[.2, np.nan], [np.nan, .2], [np.nan, np.nan]])
        self.assertTrue(out.loc[2, list(v.SIDES)].isna().all())

    def test_the_bonus_has_no_ceiling_but_slows_down(self):
        gain = np.array([0, .05, .1, .2, .4, 2.])
        paid = v.rising(gain)
        self.assertTrue((np.diff(paid) > 0).all() and (np.diff(np.diff(paid)/np.diff(gain)) < 0).all())
        self.assertGreater(paid[-1], v34.LIMIT*2)
        self.assertLess(v34.capped(2.), v34.LIMIT*1.001)


class BonusTest(unittest.TestCase):
    def paid(self, pos, attack, defense, sure=1.):
        own = pd.DataFrame(dict(pos=[pos], attack=.1, defense=.1))
        f = v.combine(own, own.assign(attack=.1+attack, defense=.1+defense), np.array([sure])).iloc[0]
        return f.attack-.1, f.defense-.1, f.bonus

    def test_a_defenseman_earns_half_for_attack_and_in_full_for_defense(self):
        np.testing.assert_allclose(self.paid("D", .1, 0), [v.rising(.05), 0, v.rising(.05)], atol=1e-12)
        np.testing.assert_allclose(self.paid("D", 0, .1), [0, v.rising(.1), v.rising(.1)], atol=1e-12)
        np.testing.assert_allclose(self.paid("F", .1, 0), [v.rising(.1), 0, v.rising(.1)], atol=1e-12)

    def test_no_side_is_ever_lowered(self):
        for pos in "FD":
            for attack in (-.2, -.05, 0, .05, .2):
                for defense in (-.2, -.05, 0, .05, .2):
                    a, d, bonus = self.paid(pos, attack, defense)
                    self.assertGreaterEqual(min(a, d, bonus), -1e-12)
                    self.assertAlmostEqual(a+d, bonus)

    def test_a_loss_counts_in_full_and_a_tiny_gain_pays_a_tiny_bonus(self):
        self.assertEqual(self.paid("D", .1, -.06)[2], 0)            # half of .1 does not cover the loss
        self.assertLess(self.paid("F", .085, -.08)[0], .006)

    def test_nothing_without_a_clear_decline(self):
        self.assertEqual(self.paid("F", .1, .1, 0.), (0, 0, 0))


class GoalieTest(unittest.TestCase):
    def test_few_games_sit_near_a_backup_whatever_the_results(self):
        games = pd.DataFrame(dict(who=[0]*10+[1]*200, day=[DAY-1]*210, hours=1.))
        hot, known, new = v.steady(np.array([.2, .2, .2]), games, DAY)
        self.assertLess(hot, 0)
        self.assertAlmostEqual(known, .2)
        self.assertAlmostEqual(new, v.BACKUP)
        poor = v.steady(np.array([-.2, -.2, 0]), games, DAY)
        self.assertGreater(poor[0], poor[1])


class ScaleTest(unittest.TestCase):
    def test_average_and_best_read_50_and_100(self):
        for p in "FD":
            for i, want in enumerate((50, 100)):
                s = pd.DataFrame({"pos": [p], **{k: [v.FIT["sides"][k][p][i]] for k in v.SIDES}})
                np.testing.assert_allclose(v.rated(s, v.FIT), want)

    def test_display_scale_is_smooth_strictly_increasing_and_hits_anchors(self):
        grid = np.linspace(-50., 160., 1000)
        mapped = v.display(grid)
        slopes = np.diff(mapped)/np.diff(grid)
        self.assertTrue((slopes > v.DISPLAY["low"]-1e-6).all())
        self.assertTrue((slopes < v.DISPLAY["high"]+1e-6).all())
        self.assertAlmostEqual(v.display(80.), 92., places=6)
        self.assertTrue(72.5 < v.display(50.) < 74.)
        self.assertTrue(113. < v.display(100.) < 115.)
        self.assertGreater(v.display(126.), 150.)

    def test_display_preserves_nans_and_pandas_containers(self):
        frame = pd.DataFrame(dict(offense=[50., 80.], pp=[np.nan, 100.]), index=[10, 20])
        out = v.display(frame)
        self.assertIsInstance(out, pd.DataFrame)
        self.assertEqual(out.index.tolist(), [10, 20])
        self.assertTrue(np.isnan(out.loc[10, "pp"]))
        self.assertAlmostEqual(out.loc[20, "offense"], 92., places=6)
        series = v.display(frame["offense"])
        self.assertIsInstance(series, pd.Series)
        np.testing.assert_allclose(series.to_numpy(), out["offense"].to_numpy())


if __name__ == "__main__":
    unittest.main()

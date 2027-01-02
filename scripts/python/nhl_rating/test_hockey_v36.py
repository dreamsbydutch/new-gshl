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


class SpecialTeamsTest(unittest.TestCase):
    def test_the_requested_weights(self):
        full = v.FULL
        self.assertAlmostEqual(sides(), 95)
        self.assertAlmostEqual(sides(pp=(80., full)), 92.5+4)
        self.assertAlmostEqual(sides(pk=(80., full)), 92.5+4)
        self.assertAlmostEqual(sides(pp=(80., full), pk=(60., full)), 90+4+3)
        self.assertAlmostEqual(sides(pp=(100., full), pk=(100., full)), 100)

    def test_playing_a_phase_never_lowers_anyone(self):
        for main in (-10., 20., 60., 110.):
            alone = sides(main=main)
            for rating in (-20., 10., 50., 100.):
                one = sides(pk=(rating, .5), main=main)
                self.assertGreaterEqual(one, alone-1e-9)
                self.assertGreaterEqual(sides(pk=(rating, .5), pp=(-20., .5), main=main), one-1e-9)

    def test_credit_starts_from_nothing_at_the_threshold(self):
        self.assertAlmostEqual(sides(pp=(90., v.SHARE)), sides())
        half = sides(pp=(90., (v.SHARE+v.FULL)/2))
        self.assertTrue(sides() < half < sides(pp=(90., v.FULL)))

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


if __name__ == "__main__":
    unittest.main()

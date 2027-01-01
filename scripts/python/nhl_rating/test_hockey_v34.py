import unittest

import numpy as np
import pandas as pd

import hockey_v34 as v


def shift(home, away, seconds=3600., goals=(0, 0), xg=(0., 0.)):
    return [*home, *away, seconds, 0, 0, *xg, *goals]


def one_season(shifts, games, home, away):
    """A season of made-up shifts. `games` says which game each shift belongs to, one game a day."""
    n = max(games)+1
    table = pd.DataFrame(dict(home=home, away=away, day=np.arange(n)+100, month=0), index=pd.RangeIndex(n, name="game"))
    return dict(shifts=np.array(shifts, float), context=np.array(games)[:, None], games=table)


def ratings(attack, defense):
    return pd.DataFrame(dict(pos="F", attack=attack, defense=defense, power=.1))


class ClearTest(unittest.TestCase):
    def test_only_an_obvious_decline_counts(self):
        drop = np.array([-5., -.1, 0, .1, .2, .3, .9, 4.])
        error = np.array([.1, .1, .1, .1, .1, .1, .1, np.inf])
        np.testing.assert_allclose(v.clear(drop, error), [0, 0, 0, 0, .5, 1, 1, 0], atol=1e-12)


class CombineTest(unittest.TestCase):
    def test_a_club_that_holds_up_never_lowers_a_player(self):
        own, credited = ratings([.3, .3, .3], [.1, .1, .1]), ratings([.1, .5, .5], [0., .2, .2])
        for sure in (0., .5, 1.):
            out = v.combine(own, credited, np.full(3, sure))
            self.assertTrue((v.net(out) >= v.net(own)-1e-12).all())
            self.assertEqual(out.bonus[0], 0)
            self.assertEqual((out.attack[0], out.defense[0]), (.3, .1))

    def test_the_bonus_grows_with_how_clear_the_decline_is(self):
        own, credited = ratings([.3]*3, [.1]*3), ratings([.31]*3, [.11]*3)
        out = v.combine(own, credited, np.array([0., .5, 1.]))
        np.testing.assert_allclose(out.bonus, [0, .01, .02], atol=3e-4)        # small bonuses are paid almost in full
        np.testing.assert_allclose(v.net(out), .4+out.bonus)
        self.assertEqual(out.power.tolist(), own.power.tolist())

    def test_big_bonuses_level_off(self):
        gain = np.array([.05, .1, .2, .3, 2.])
        out = v.combine(ratings([.3]*5, [.1]*5), ratings(.3+gain/2, .1+gain/2), np.ones(5))
        self.assertTrue((np.diff(out.bonus) > 0).all())
        self.assertTrue((out.bonus <= np.minimum(gain, v.LIMIT)).all())
        np.testing.assert_allclose(out.bonus.iloc[-1], v.LIMIT)
        np.testing.assert_allclose(out.attack-.3, out.defense-.1)


class WithoutTest(unittest.TestCase):
    def setUp(self):
        self.ids = pd.Index(range(1, 21))
        self.a, self.b, self.c = list(range(1, 6)), list(range(6, 11)), list(range(11, 16))

    def test_time_without_covers_the_bench_and_missed_games(self):
        others = [2, 3, 4, 5, 16]
        s = one_season([shift(self.a, self.b, goals=(2, 0)), shift(others, self.b, goals=(0, 1)),
                        shift(self.b, others, goals=(3, 0))], [0, 0, 1], [1, 2], [2, 1])
        t = v.with_without(s, self.ids, 2020)
        t = t[t.who == 0]
        self.assertEqual(t.hours_on.tolist(), [1, 0])
        self.assertEqual(t.hours_off.tolist(), [1, 1])
        self.assertEqual(t.margin_on.tolist(), [1, 0])              # half of two goals
        self.assertEqual(t.margin_off.tolist(), [-.5, -1.5])
        drop, error = v.decline(t.assign(w=1.), 20)
        self.assertAlmostEqual(drop[0], 2.)
        self.assertAlmostEqual(error[0], np.sqrt(v.NOISE*(1+1/2)))
        self.assertTrue(np.isinf(error[1:]).all())

    def test_a_player_who_moves_is_judged_against_each_club_only_while_there(self):
        moved = [1, 12, 13, 14, 15]
        s = one_season([shift(self.a, self.b), shift(moved, self.b), shift([2, 3, 4, 5, 16], self.b)], [0, 1, 2],
                       [1, 3, 1], [2, 2, 2])
        t = v.with_without(s, self.ids, 2020)
        self.assertEqual(t[t.who == 0][["club", "day"]].values.tolist(), [[1, 100], [3, 101]])

    def test_a_club_that_improves_without_a_player_shows_no_clear_decline(self):
        t = pd.DataFrame(dict(who=[0, 1], club=1, year=2020, w=1., hours_on=500., margin_on=[0., 500.], hours_off=500.,
                              margin_off=[250., 0.]))
        drop, error = v.decline(t, 2)
        np.testing.assert_allclose(drop, [-.5, 1])
        self.assertEqual(v.clear(drop, error).tolist(), [0, 1])


class OnIceTest(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(1)
        rows, self.ids = 900, pd.Index(range(1, 31))
        c = np.zeros((rows, 17))
        c[:, :10] = np.array([rng.permutation(30)[:10]+1 for _ in range(rows)])
        c[:, 10], c[:, 11], c[:, 12] = 60, rng.integers(-1, 2, rows), rng.integers(-1, 2, rows)
        c[:, 13:15] = rng.random((rows, 2))*.05+.1*(c[:, :10] == 7).reshape(rows, 2, 5).any(axis=2)
        c[:, 15:] = rng.random((rows, 2)) < .05
        months = v.BEGIN+2
        games = pd.DataFrame(dict(day=np.arange(rows)+1, month=np.arange(rows)*months//rows), index=range(rows))
        self.season = dict(shifts=c, context=np.arange(rows)[:, None], games=games)
        self.when = pd.DataFrame(dict(first=games.groupby("month").day.min(), year=2020))

    def test_it_finds_the_player_whose_club_creates_most(self):
        last = v.on_ice({2020: self.season}, self.ids, self.when, {})[len(self.when)]
        self.assertEqual(last[:, 0].argmax(), 6)

    def test_tough_opponents_are_allowed_for(self):
        end, plain = len(self.when), v.on_ice({2020: self.season}, self.ids, self.when, {})
        known = pd.DataFrame(dict(attack=0., defense=0.), index=self.ids)
        known.loc[1, ["attack", "defense"]] = 1.
        fair = v.on_ice({2020: self.season}, self.ids, self.when, {m: known for m in range(end)})
        gained = fair[end]-plain[end]
        self.assertTrue((gained[1:] > 0).all())                    # everyone else has faced player 1
        np.testing.assert_allclose(gained[0], 0, atol=1e-12)       # who never faces themselves

    def test_later_games_never_reach_back(self):
        before = v.on_ice({2020: self.season}, self.ids, self.when, {})
        late = (self.season["games"].month >= v.BEGIN+1).to_numpy()
        self.season["shifts"][late, 13:] *= 9
        after = v.on_ice({2020: self.season}, self.ids, self.when, {})
        np.testing.assert_array_equal(before[v.BEGIN+1], after[v.BEGIN+1])
        self.assertFalse(np.allclose(before[v.BEGIN+2], after[v.BEGIN+2]))


if __name__ == "__main__":
    unittest.main()

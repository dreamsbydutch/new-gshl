import unittest

import numpy as np
import pandas as pd

from hockey_candidate import SIDES
from hockey_offense import (expected_minutes, game_scales, planned_ice, shift_scales, team_deviation,
                            with_unknowns)


class OffenseTest(unittest.TestCase):
    def test_expected_minutes_ignore_tonights_split_but_learn_from_earlier_games(self):
        usual = np.array([20., 10.])
        played = np.array([[25., 5], [6, 24], [15, 15], [15, 15]])   # home rows for games 1, 2 then visitors
        out = expected_minutes(played, np.array([1, 2, 1, 2]), usual)
        np.testing.assert_allclose(out[0], [20, 10])
        np.testing.assert_allclose(out.sum(axis=1), played.sum(axis=1))
        # Game 2 sees game 1 (25+15 for the first player), never its own 6-24 split.
        share = np.array([(100+40)/7, (50+20)/7])
        np.testing.assert_allclose(out[1], share/share.sum()*30)

    def test_expected_minutes_are_zero_for_scratches(self):
        out = expected_minutes(np.array([[30., 0], [0, 30]]), np.array([1, 1]), np.array([20., 20.]))
        self.assertEqual(out.tolist(), [[30, 0], [0, 30]])

    def test_planned_ice_keeps_sides_and_credits_the_main_goalie(self):
        last = pd.DataFrame(dict(pos=list("FFGG"), time=[1200*50, 600*50, 3600*50, 3600*50], gp=50),
                            index=[1, 2, 3, 4])
        ice = np.array([[9, 1, 600], [9, 2, 1200], [9, 3, 1000], [9, 4, 2600], [9, 5, -900]])
        out = pd.DataFrame(planned_ice(ice, np.array([[9, 1]]), last)).set_index(1)[2]
        self.assertEqual(out[4], 3600)
        self.assertNotIn(3, out.index)
        self.assertAlmostEqual(out[1], 1200)
        self.assertAlmostEqual(out[2], 600)
        self.assertEqual(out[5], -900)

    def test_score_driven_minutes_bias_games_but_not_shifts(self):
        # Every unit of offense is worth one goal per hour. Losing teams then lean on their star line.
        rng = np.random.default_rng(6)
        rows = []
        for game in range(3000):
            luck = rng.normal(size=2)
            for side in (0, 1):
                star = np.clip(.5-.2*luck[side], .1, .9)
                for value, hours in [(1., star), (-1., 1-star)]:
                    rows.append([game, side, value, hours, hours*(3+value+.5*luck[side]+rng.normal()*.1)])
        d = pd.DataFrame(rows, columns=["game", "side", "F_attack", "hours", "goals"])
        for k in SIDES[1:]:
            d[k] = rng.normal(size=len(d))*.01
        d = d.assign(G=0., home=np.where(d.side == 0, 1., -1.), zone=rng.normal(size=len(d)),
                     score=rng.normal(size=len(d)), year=2024)
        self.assertAlmostEqual(shift_scales(d, level="within")["F_attack"], 1, delta=.05)
        z = d[SIDES].mul(d.hours, axis=0).assign(goals=d.goals, hours=d.hours, G=0., game=d.game,
                                                 side=d.side, year=2024).groupby(["side", "game"]).agg(
            {**dict.fromkeys(SIDES, "sum"), "goals": "sum", "hours": "sum", "G": "sum", "year": "first"})
        z = z.reset_index().assign(home=lambda q: np.where(q.side == 0, 1., -1.))
        self.assertLess(game_scales(z, "goals", 5)[0][0], .3)
        self.assertLess(team_deviation(z, np.zeros(len(z)), "goals", 5)[0][0], .3)

    def test_unknown_players_get_the_lower_quartile_of_active_players(self):
        f = pd.DataFrame(dict(pos=list("FFFFF"), last_seen=[2025]*4+[2024]), index=range(5))
        r = pd.Series([0., 1, 2, 3, -99], index=range(5))
        ids = pd.Index([1, 7])
        out = with_unknowns(r, f, ids, pd.Series(["F", "F"], index=ids), 2026)
        self.assertEqual(out.tolist(), [1, .75])


if __name__ == "__main__":
    unittest.main()

import unittest

import numpy as np
import pandas as pd

from hockey_evidence import observe
from hockey_talent import ballot, lineup_matrix, sufficient, train, ATTACK, DEFEND
from collections import Counter, defaultdict


class HockeyTalentTest(unittest.TestCase):
    def test_lineup_symmetry_and_context(self):
        stint = np.array([[*range(10), 60, -1, 2, .1, .3, 0, 1]])
        ids = pd.Index(range(10))
        rows = lineup_matrix(stint, ids).toarray()
        np.testing.assert_array_equal(rows[:,-3:], [[1,-1,2],[-1,1,-2]])
        self.assertEqual(rows[0,0], 1)
        self.assertEqual(rows[0,15], 1)
        self.assertEqual(rows[1,10], 1)
        xx, xy, rate = sufficient(stint, ids)
        self.assertAlmostEqual(xx[0,15], 1/60)
        np.testing.assert_allclose(rate, [12,30])
        self.assertAlmostEqual(xy[0,1], -.5)
        self.assertAlmostEqual(xy[10,1], .5)

    def test_special_teams_and_empty_net(self):
        shift = dict(home=list(range(5)),away=list(range(5,9)),seconds=40,
                     situation="5v4:GG",usableForProcess=True,homeGoals=1,homeXg=.3)
        totals = defaultdict(Counter)
        observe(dict(eligible=True,players=[],stints=[shift,dict(shift,situation="5v4:GE")]),
                {},totals,[])
        self.assertEqual(totals[0]["ppg"],1)
        self.assertEqual(totals[6]["pkx"],.3)
        self.assertEqual(totals[6]["pk"],40)

    def test_votes_use_the_requested_pool(self):
        pool = pd.DataFrame(dict(pos=list("FDG")*10, name=["p"]*30,
                                 season_goals=range(30), defense=-np.arange(30)))
        pool.index.name = "id"
        votes = pd.DataFrame(dict(year=[2026]*4, award=["Hart","Norris","Vezina","Selke"],
                                  id=[29,28,27,0]))
        result = ballot(pool,2026,"season",votes)
        self.assertEqual([r["hits"] for r in result], [1,1,0,1])

    def test_training_does_not_access_future_seasons(self):
        ids = pd.Index(range(6), name="id")
        h = pd.DataFrame({k: np.arange(6,dtype=float) for k in set(ATTACK+DEFEND)})
        h.index = ids
        h["pos"] = list("FFFDDG")
        h["goalie"] = .1
        h["season_goals"] = 0
        h["hours"] = 1
        game = (ids[:5], np.eye(13), np.ones(13), 2., h.loc[[5],["hours","season_goals"]])
        coef, saving, context = train({2020:h,2021:None}, {2020:game,2021:None}, 2021)
        self.assertTrue(np.isfinite(coef).all())
        self.assertEqual(saving,0)
        self.assertEqual(len(context),3)

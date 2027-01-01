from collections import Counter, defaultdict
import unittest

import numpy as np
import pandas as pd

from hockey_attribution import calibration, comparisons, exposure, fit, goalie_reliability, transfers, VARIANTS
from hockey_evidence import observe


class AttributionTest(unittest.TestCase):
    def test_goalie_and_club_are_on_defending_side(self):
        s = np.array([[*range(10),60,-1,1,.1,.2,0,1]])
        c = np.array([[2025020001,20251007,21,25,100,101]])
        x, _ = exposure(s,c,pd.Index(range(10)),pd.Index([100,101]))
        np.testing.assert_array_equal(x.toarray()[:,-6:],[[0,1,1,0,0,1],[1,0,0,1,1,0]])
        c[0,5] = 100
        with self.assertRaises(ValueError):
            exposure(s,c,pd.Index(range(10)),pd.Index([100,101]))

    def test_extract_context_matches_only_eligible_stints(self):
        ev = dict(home=list(range(5)),away=list(range(5,10)),homeZone=-1,seconds=60,
                  homeXg=.2,awayXg=.1,situation="5v5:GG",usableForProcess=True,
                  homeGoalie=88,awayGoalie=89,score=0,homeGoals=0,awayGoals=0)
        game = dict(eligible=True,players=[],gameId=2025020001,date="2025-10-07",
                    homeTeam=1,awayTeam=2,stints=[ev,dict(ev,usableForProcess=False)])
        shifts, context = [], []
        observe(game,{},defaultdict(Counter),shifts,context)
        self.assertEqual(len(shifts),1)
        self.assertEqual(context,[[2025020001,20251007,1,2,88,89]])

    def test_calibration_has_no_future_outcome_access(self):
        rng = np.random.default_rng(19)
        columns = ["F_attack","F_defense","D_attack","D_defense","G","hours","home"]
        data = pd.DataFrame(rng.normal(size=(100,7)),columns=columns)
        data["year"] = np.repeat(range(2022,2027),20)
        data["goals"] = data[columns[:-3]].sum(axis=1)+.25*data.G
        self.assertAlmostEqual(fit(data,2024,"goals",columns)["G"],.25)
        _, before = calibration(data)
        data.loc[data.year>=2024,"goals"] = 900.
        _, after = calibration(data)
        np.testing.assert_allclose(before.iloc[0],after.iloc[0])
        with self.assertRaises(ValueError):
            fit(data,2023,"goals",columns)

    def test_transfer_uses_disjoint_club_sets(self):
        rows = [dict(id=i,pos="F",year=y,ev=10,teams="1 2" if y==2021 else club,
                     relative_goals=i,relative_xg=i,**dict.fromkeys(VARIANTS,i))
                for i,club in enumerate(["2 3","2","4","5"]) for y in [2021,2022]]
        result = transfers(pd.DataFrame(rows).set_index("id"))
        self.assertEqual(len(result),4)
        self.assertTrue((result.n==2).all())
        np.testing.assert_allclose(result.original,1)

    def test_uncertainty_uses_paired_games(self):
        data = pd.DataFrame(dict(year=[2024]*4,game=[1,1,2,2],target="goals",
                                 actual=0.,a=2.,b=1.))
        result = comparisons(data,[("a","b")]).iloc[0]
        self.assertEqual(result.games,2)
        self.assertEqual(result.gain,50)
        self.assertEqual(result.low,result.high)

    def test_goalie_shrinkage_uses_prior_noise_and_current_exposure(self):
        rows = pd.DataFrame(dict(year=[2019,2020,2021,2021,2022],
                                 allowed=[80,120,90,9,200],season_goals=[20,-20,10,1,900]))
        now = goalie_reliability(rows,2021)
        self.assertAlmostEqual(now.iloc[0].adjusted,7.5)
        self.assertLess(now.iloc[1].reliability,now.iloc[0].reliability)
        pd.testing.assert_frame_equal(now,goalie_reliability(rows.iloc[:-1],2021))
        with self.assertRaises(ValueError):
            goalie_reliability(rows,2020)

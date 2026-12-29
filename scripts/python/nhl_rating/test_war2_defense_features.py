import unittest
import pandas as pd
from war2_defense_features import context, fit, bootstrap


class DefenseFeatures(unittest.TestCase):
    def test_links_use_defense_partners_and_opposing_forwards_only(self):
        players = {
            str(i): dict(
                position="D" if i < 3 else "F",
                minutes=200,
                goalsAboveReplacement=i,
                components=dict(offensiveProcess=i),
            )
            for i in range(8)
        }
        event = dict(
            partners={"0": {"0": 99999, "1": 7200, "2": 3600, "7": 99999}},
            opp={"0": {"2": 99999, "7": 21600, "6": 21600}},
        )
        rows = context(event, players)
        self.assertAlmostEqual(rows["0"]["reliance"], 0.4)
        self.assertAlmostEqual(rows["0"]["main_quality"], 0.04)
        self.assertAlmostEqual(rows["0"]["elite_share"], 1 / 3)
        self.assertEqual(sum(rows["2"].values()), 0)

    def test_future_outcomes_do_not_change_prediction(self):
        a = pd.DataFrame(
            dict(
                year=[2020, 2021, 2022, 2023],
                base=[0.0] * 4,
                dynamic=[0.1] * 4,
                actual=[0.2, 0.3, 0.4, 0.5],
                minutes=[300] * 4,
                load=[14, 17, 19, 21],
            )
        )
        expected = fit(a, ["load"], 2022)
        a.loc[a.year >= 2022, ["actual", "minutes"]] = 10000
        pd.testing.assert_series_equal(expected, fit(a, ["load"], 2022))

    def test_paired_resampling(self):
        a = pd.DataFrame(
            dict(
                id=["a", "b", "a"],
                minutes=[200, 300, 400],
                actual=[0.0] * 3,
                hybrid=[1.0, 2.0, 3.0],
                alternative=[0.5, 1.0, 1.5],
            )
        )
        for value in bootstrap(a, "alternative"):
            self.assertAlmostEqual(value, -50)

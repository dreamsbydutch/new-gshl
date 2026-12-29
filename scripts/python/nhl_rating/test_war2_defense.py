import unittest
import pandas as pd
from war2_defense import rolling, evaluate, GPW


class DefenseReplay(unittest.TestCase):
    def setUp(self):
        self.rows = pd.DataFrame(
            dict(
                year=[2022, 2023, 2024],
                hybrid=[0.0, 0.1, 0.2],
                actual=[-0.1, 0.0, 1000.0],
                minutes=[60, 120, 180],
                load=[17.0, 18.0, 19.0],
            )
        )

    def test_target_results_do_not_change_correction(self):
        rows = self.rows
        test = rows.tail(1)
        for k, v in rolling(rows, test, 2024).items():
            self.assertAlmostEqual(
                v.iloc[0], rolling(rows.head(2), test, 2024)[k].iloc[0]
            )
            if k != "role" and k != "spread":
                self.assertAlmostEqual(v.iloc[0], 0.1)

    def test_short_history(self):
        with self.assertRaises(ValueError):
            rolling(self.rows, self.rows, 2023)

    def test_signed_error_uses_actual_minutes(self):
        a = self.rows.head(2).assign(year=2022)
        result = evaluate(a, ["hybrid"], "test")[0]
        self.assertAlmostEqual(result["bias"], 0.15 / GPW)
        self.assertAlmostEqual(result["rmse"], (0.025**0.5) / GPW)

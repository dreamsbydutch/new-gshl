from pathlib import Path
import unittest
from unittest.mock import patch
import numpy as np
import pandas as pd
from war21 import components, forecast, MODELS, OFFENSE, DEFENSE, PENALTY


class SplitModel(unittest.TestCase):
    def test_reconciliation(self):
        row = dict(
            components=dict(
                offensiveProcess=3, finishing=-1, defensiveProcess=4, penalties=-2
            ),
            goalsAboveReplacement=4,
        )
        self.assertEqual(components(row), (2, 4, -2))
        row["goalsAboveReplacement"] = 3
        with self.assertRaises(ValueError):
            components(row)

    @patch("war21.reference_shifts", return_value={"mean3": 0.04})
    @patch("war21.load", return_value={"refs": {"F": -0.2, "D": -0.1}})
    def test_origins_and_controls(self, *_):
        rows = []
        for y in range(2020, 2028):
            for i, pos in enumerate("FFDDG"):
                r = {k: float(i) for k in OFFENSE + DEFENSE + PENALTY}
                r.update(
                    id=i,
                    pos=pos,
                    year=y,
                    minutes=500,
                    actual=0.1,
                    attack=i * 0.1,
                    process=0.2,
                    discipline=-0.1,
                    dynamic=0.3,
                    base=0.1,
                    work=(1 + i) * 100,
                    hybrid=0.15,
                )
                rows.append(r)
        d = pd.DataFrame(rows)
        rates = {p: {y: y / 10000 for y in range(2019, 2027)} for p in "FDG"}
        a, _ = forecast(d.copy(), rates, Path("."))
        d.loc[d.year >= 2024, ["minutes", "attack", "process", "discipline"]] = 1000
        for pos in "FD":
            rates[pos][2024] = 10
        b, _ = forecast(d, rates, Path("."))
        pd.testing.assert_frame_equal(
            a.loc[a.year == 2024, MODELS], b.loc[b.year == 2024, MODELS]
        )
        for pos in "FD":
            t = a[(a.year == 2024) & (a.pos == pos)]
            self.assertAlmostEqual(np.average(t.v21, weights=t.work), 0.2022)
            np.testing.assert_allclose(
                t.forward_blend, t.blend if pos == "F" else t.hybrid
            )
        np.testing.assert_allclose(a.loc[a.pos == "G", MODELS], 0.19)

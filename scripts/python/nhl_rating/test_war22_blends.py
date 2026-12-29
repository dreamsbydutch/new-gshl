import unittest
import pandas as pd
from war22_blends import blend, GRID, rolling


class BlendTest(unittest.TestCase):
    def test_grid_and_interpolation(self):
        df = pd.DataFrame(dict(recorded=[10.0], reserve_conversion=[-2.0], half=[4.0]))
        b = blend(df)
        self.assertEqual(sorted(GRID.values()), list(range(0, 101, 5)))
        self.assertAlmostEqual(b.blend80.iloc[0], 0.4)
        self.assertEqual(b.half.iloc[0], 4)
        self.assertEqual(len(df.columns), 3)

    def test_bad_midpoint_fails(self):
        with self.assertRaises(AssertionError):
            blend(
                pd.DataFrame(dict(recorded=[2.0], reserve_conversion=[1.0], half=[0.0]))
            )

    def test_selection_never_uses_test_year(self):
        data = []
        for year in range(2012, 2027):
            for k, n in GRID.items():
                x = n / 100 if year < 2015 else -n / 100
                data.append(dict(year=year, lag=0, model=k, w=x, pts=x, gd=x))
        choices = (
            rolling(pd.DataFrame(data)).query("model=='adaptive'").set_index("year")
        )
        self.assertEqual(choices.loc[2015, "strength"], 100)
        self.assertEqual(choices.loc[2018, "strength"], 0)

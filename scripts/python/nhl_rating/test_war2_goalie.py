import unittest
from war2_goalie import reference_shifts


class Calibration(unittest.TestCase):
    def setUp(self):
        self.pool = dict(
            year=2026,
            refs={"G": -0.55},
            rows=[dict(pos="G", rate=-i / 100) for i in range(80, 0, -1)],
        )
        self.history = {y: 0.2 for y in range(2016, 2027)}

    def test_cutoff_and_rate_sign(self):
        self.history[2025] = 0.5
        a = reference_shifts(self.pool, self.history, 2026)
        self.assertEqual(a["rank55"], 0)
        self.assertAlmostEqual(a["rank64"], 0.09)
        self.assertAlmostEqual(a["mean3"], -0.25)
        self.history[2026] = 999
        self.assertEqual(a, reference_shifts(self.pool, self.history, 2026))

    def test_reject_incomplete_comparison(self):
        self.pool["rows"].pop(0)
        with self.assertRaises(ValueError):
            reference_shifts(self.pool, self.history, 2026)


if __name__ == "__main__":
    unittest.main()

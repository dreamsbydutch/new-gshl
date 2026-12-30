import unittest
import numpy as np
from goalie_quality import prior_minutes


class GoalieQualityTest(unittest.TestCase):
    def test_recovers_known_signal_and_noise(self):
        rng = np.random.default_rng(3)
        minutes = rng.uniform(500, 3600, 4000)
        shots = minutes / 2
        noise, spread = 0.5 * 0.1 * 0.9, 0.0035
        value = minutes * rng.normal(0, spread, 4000) + rng.normal(
            0, np.sqrt(noise * minutes)
        )
        fitted = prior_minutes(minutes, value, shots * 0.1, shots)
        self.assertAlmostEqual(fitted / (noise / spread**2), 1, delta=0.12)

    def test_rejects_pure_chance_and_bad_minutes(self):
        ones = np.ones(5)
        with self.assertRaises(ValueError):
            prior_minutes(1000 * ones, 0 * ones, 45 * ones, 500 * ones)
        with self.assertRaises(ValueError):
            prior_minutes(0 * ones, ones, ones, 10 * ones)


if __name__ == "__main__":
    unittest.main()

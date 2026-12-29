import unittest
import pandas as pd
import numpy as np
from war2_depth import policies, workload, roles


class DepthTests(unittest.TestCase):
    def test_rate_changes_do_not_use_future_role(self):
        df = pd.DataFrame(
            dict(
                hybrid=[0.1] * 3,
                adjustment=[0.2] * 3,
                reserve=[False, True, True],
                persistent=[False, False, True],
                late=[False, True, False],
                dressed=[60, 12, 20],
                starts=[40, 6, 10],
                actual_depth=[True, False, True],
            )
        )
        other = df.copy()
        other.actual_depth = ~other.actual_depth
        names = policies(df)
        policies(other)
        pd.testing.assert_frame_equal(df[names], other[names])
        np.testing.assert_allclose(df.club_half, [0.3, 0.2, 0.2])
        np.testing.assert_allclose(df.club_zero, [0.3, 0, 0])
        np.testing.assert_allclose(df.persistent_half, [0.3, 0.3, 0.2])
        np.testing.assert_allclose(df.late_half, [0.3, 0.2, 0.3])

    def test_dressed_backup_counts_even_if_unused(self):
        def observation(i, n, s):
            team = dict(
                teamAbbr="A",
                teamGames=2,
                minutes=60 * s,
                starts=s,
                gamesPlayed=s,
                dressedGames=n,
            )
            return dict(**team, year=2022, nhlPlayerId=i, teams=[team])

        games = [
            dict(
                gameId=j,
                year=2022,
                date=str(j),
                teams=[dict(teamAbbr="A", dressed=[dict(nhlPlayerId=i) for i in ids])],
            )
            for j, ids in enumerate([(1, 2), (2, 3)])
        ]
        r = roles(
            dict(
                games=games,
                observations=[
                    observation(1, 1, 1),
                    observation(2, 2, 0),
                    observation(3, 1, 1),
                ],
            )
        )
        self.assertEqual(r[2022, "2"]["rank"], 1)
        self.assertEqual(r[2022, "3"]["rank"], 3)
        self.assertEqual(r[2022, "2"]["played"], 0)

    def test_workload_training_stops_before_target(self):
        rng = np.random.default_rng(3)
        df = pd.DataFrame({"year": np.repeat(np.arange(2017, 2028), 12)})
        for (
            col
        ) in "work82 starts82 dressed82 age age2 career older82 reserve persistent late gap target82".split():
            df[col] = rng.uniform(0, 100, len(df))
        other = df.copy()
        other.loc[other.year >= 2024, "target82"] += 500
        workload(df)
        workload(other)
        mask = df.year.between(2022, 2024)
        for col in ["usage", "usage_role"]:
            np.testing.assert_allclose(df.loc[mask, col], other.loc[mask, col])
            self.assertFalse(
                df.loc[df.year == 2025, col].equals(other.loc[other.year == 2025, col])
            )


if __name__ == "__main__":
    unittest.main()

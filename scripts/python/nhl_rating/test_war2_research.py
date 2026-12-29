"""Small synthetic fixtures for the chronological WAR experiment."""

import unittest
import numpy as np
import pandas as pd
from war2_research import (
    GROUPS,
    score,
    intervals,
    depth,
    ranking_metrics,
    partial_season,
    COMPARISONS,
)


class Replay(unittest.TestCase):
    def test_future_targets_cannot_move_prior_forecasts(self):
        rng = np.random.default_rng(42)
        fields = sorted(set(" ".join(GROUPS.values()).split()))
        rows = [
            dict(
                year=year,
                pos=p,
                minutes=500.0,
                base=0.08,
                dynamic=0.12,
                actual=rng.normal(),
                **dict(zip(fields, rng.normal(size=len(fields))))
            )
            for year in range(2017, 2028)
            for p in "FDG"
            for _ in range(16)
        ]
        a = pd.DataFrame(rows)
        b = a.copy()
        b.loc[b.year >= 2025, "actual"] += 100
        names = score(a)
        for pos, arm in [
            ("F", "combined_dynamic"),
            ("D", "defense"),
            ("G", "goalie_quality"),
        ]:
            rows = a[(a.pos == pos) & (a.year >= 2022)]
            np.testing.assert_array_equal(rows.position_specific, rows[arm])
            expected = rows.goalie_quality if pos == "G" else rows.combined_dynamic
            np.testing.assert_array_equal(rows.hybrid, expected)
            self.assertTrue((rows.position_specific != rows.base).any())
        score(b)
        mask = a.year <= 2025
        pd.testing.assert_frame_equal(a.loc[mask, names], b.loc[mask, names])
        self.assertFalse(
            a.loc[a.year == 2026, "combined"].equals(b.loc[b.year == 2026, "combined"])
        )
        widths = lambda d: intervals(d).query("year<=2025").halfwidth_war60
        pd.testing.assert_series_equal(widths(a), widths(b))
        np.testing.assert_allclose(a.loc[a.pos == "G", "defense"], 0.08)
        np.testing.assert_allclose(a.loc[a.pos == "D", "rebounds"], 0.08)

    def test_rankings_distinguish_rates_from_workload(self):
        rows = [
            dict(
                year=2022,
                pos=p,
                base=51 - j,
                combined_dynamic=51 - j,
                position_specific=j,
                hybrid=j,
                actual=j,
                minutes=1 if j < 51 else 100,
            )
            for p in "FDG"
            for j in range(1, 52)
        ]
        report = ranking_metrics(pd.DataFrame(rows))
        f = report[report.pos == "F"].set_index("model")
        self.assertAlmostEqual(f.loc["base", "rate_spearman"], -1)
        self.assertGreater(f.loc["base", "war_spearman"], -1)
        self.assertEqual(f.loc["base", "top50_hits"], 49)
        self.assertEqual(f.loc["position_specific", "top50_hits"], 50)
        self.assertEqual(f.loc["position_specific", "rmse"], 0)

    def test_partial_season_matches_only_preseason_id_and_position(self):
        forecast = pd.DataFrame(
            [
                dict(
                    year=2027,
                    id=str(i),
                    pos=p,
                    **{k: (1 + i % 2) / 2 for k in COMPARISONS}
                )
                for i, p in enumerate("FFDDGGF")
            ]
        )
        snapshot = dict(
            seasonStartYear=2026,
            modelVersion="nhl-hockey-overall-reviewed-v1",
            through="2026-12-28",
            rows=[
                dict(
                    nhlPlayerId=i,
                    position=p,
                    minutes=120,
                    goalsAboveReplacement=1 + i % 2,
                )
                for i, p in enumerate("FFDDGGDG")
            ],
        )
        report = partial_season(forecast, snapshot)
        self.assertTrue((report.query("pos=='ALL'").n == 6).all())
        self.assertTrue((report.rmse == 0).all())
        snapshot["rows"].append(snapshot["rows"][0])
        with self.assertRaises(ValueError):
            partial_season(forecast, snapshot)

    def test_depth_is_below_regular_slots(self):
        players = [
            dict(position="D", teams=["ABC"], minutes=120, goalsAboveReplacement=2)
        ] * 6
        players.append(
            dict(position="D", teams=["ABC"], minutes=60, goalsAboveReplacement=0)
        )
        self.assertAlmostEqual(depth(players, "D"), -12 / 13)


if __name__ == "__main__":
    unittest.main()

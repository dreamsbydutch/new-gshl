import unittest
from collections import Counter, defaultdict
from war2_defense_events import adjusted, transitions
from war2_defense_metrics import measures, defense_only, BASE
import pandas as pd


def play(kind, second, team, zone="D"):
    return dict(
        eventId=second,
        typeDescKey=kind,
        timeInPeriod=f"00:{second:02}",
        situationCode="1551",
        periodDescriptor={"number": 1},
        details=dict(playerId=42, eventOwnerTeamId=team, zoneCode=zone),
    )


class DefenseMetrics(unittest.TestCase):
    def test_advance_ends_at_stoppage_or_timeout(self):
        for kind, sec, want in [
            ("missed-shot", 11, 1),
            ("goal", 12, 0),
            ("stoppage", 4, 0),
        ]:
            players = defaultdict(Counter)
            transitions(
                {"shots": []},
                [
                    play("takeaway", 1, 1),
                    play(kind, sec, 1, "O"),
                    play("goal", 14, 1, "O"),
                ],
                players,
            )
            self.assertEqual(players[42]["advance"], want)

    def test_opposing_chance_cost(self):
        players = defaultdict(Counter)
        transitions(
            {"shots": [dict(situation="5v5:GG", eventId=6, xg=0.12)]},
            [play("giveaway", 1, 1), play("shot-on-goal", 6, 2, "O")],
            players,
        )
        self.assertAlmostEqual(players[42]["cost"], 0.12)
        self.assertEqual(players[42]["chance"], 1)

    def test_adjusted_rate_sign(self):
        a, b, c = list(range(5)), list(range(5, 10)), list(range(10, 15))
        result = adjusted([(a, b, 3600, 2, 4), (c, b, 3600, 2, 1)])
        self.assertGreater(result[0], result[10])

    def test_pooling_and_zero_history(self):
        self.assertTrue(all(v == 0 for v in measures([{}]).values()))
        x = measures(
            [
                dict(minutes=300, process=1),
                dict(minutes=200, process=2, takeaway=5, advance=3),
            ]
        )
        self.assertAlmostEqual(x["multi_process"], 60 * 2.3 / 730)
        self.assertEqual(x["advance_rate"], 0)
        self.assertEqual(x["pooled_advance"], 0.2)

    def test_defense_forecasts_ignore_future_outcomes(self):
        rows = []
        archive = {}
        for year in range(2020, 2027):
            archive[year] = {}
            for i in range(3):
                a = {c: float(i) for c in BASE}
                a.update(year=year, id=str(i), minutes=600, actual=1.0)
                rows.append(a)
                archive[year][str(i)] = {"process": float(i)}
        data = pd.DataFrame(rows)
        before = defense_only(data, {}, archive)
        archive[2026]["1"]["process"] = 99.0
        after = defense_only(data, {}, archive)
        pd.testing.assert_frame_equal(
            before[before.period == "2025"], after[after.period == "2025"]
        )
        self.assertGreater(after.iloc[0].rmse_goals, before.iloc[0].rmse_goals)

import unittest

from fetch_nhl_daily_stats import build_goalie_stat_row, reconcile_goalie_counts


def goalie_stats(row):
    return build_goalie_stat_row(
        date="2026-10-24", game_id=2026020176, season=20262027,
        game_type=2, team_id=22, team_abbr="EDM", opponent_abbr="TOR",
        opponent_display="TOR", score_display="L,2-7", team_goalies=[row],
        team_goals_against=7, row=row, roster_spot=None,
    )


class GoalieBoxscoreCountsTests(unittest.TestCase):
    def test_final_vejmelka_correction_requires_the_reviewed_game_and_exact_tuple(self):
        row = {"playerId": 8478872, "shotsAgainst": 32, "saves": 29,
               "goalsAgainst": 4, "toi": "61:44", "decision": "W"}
        context = {"date": "2026-10-24", "gameId": 2026020177,
                   "team": "UTA", "opponent": "TBL"}
        self.assertEqual(reconcile_goalie_counts(row, context), (32, 28, 4))
        other_game = {**context, "gameId": 2026020178}
        self.assertEqual(reconcile_goalie_counts(row, other_game), (33, 29, 4))
        self.assertEqual(reconcile_goalie_counts({**row, "saves": 30}, context), (34, 30, 4))

    def test_final_official_jarry_discrepancy_is_bound_to_identity_game_and_tuple(self):
        row = {"playerId": 8477465, "shotsAgainst": 30, "saves": 25,
               "goalsAgainst": 6, "toi": "59:45", "decision": "L"}
        context = {"date": "2026-10-24", "gameId": 2026020176,
                   "team": "EDM", "opponent": "TOR"}
        self.assertEqual(reconcile_goalie_counts(row, context), (30, 25, 6))
        for key, value in {"playerId": 1, "shotsAgainst": 29, "saves": 26,
                           "goalsAgainst": 7, "toi": "59:44", "decision": "W"}.items():
            changed = {**row, key: value}
            with self.subTest(key=key):
                self.assertEqual(reconcile_goalie_counts(changed, context),
                                 (changed["saves"] + changed["goalsAgainst"],
                                  changed["saves"], changed["goalsAgainst"]))
        for key in context:
            with self.subTest(key=key):
                self.assertEqual(reconcile_goalie_counts(row, {**context, key: "wrong"}),
                                 (31, 25, 6))

    def test_vladar_api_counts_are_preserved_for_the_exact_game(self):
        row = {"playerId": 8478435, "shotsAgainst": 19, "saves": 16,
               "goalsAgainst": 4, "toi": "58:15", "decision": "L"}
        context = {"date": "2026-11-15", "gameId": 2026020326,
                   "team": "PHI", "opponent": "EDM"}
        self.assertEqual(reconcile_goalie_counts(row, context), (19, 16, 4))
        other_game = {**context, "gameId": 2026020327}
        self.assertEqual(reconcile_goalie_counts(row, other_game), (20, 16, 4))

    def test_consistent_native_counts_are_preserved_without_fallback_fields(self):
        self.assertEqual(reconcile_goalie_counts({"shotsAgainst": 30, "saves": 24,
                                                  "goalsAgainst": 6}), (30, 24, 6))

    def test_uncorroborated_saves_are_preserved_by_raising_shots(self):
        row = {"shotsAgainst": 30, "saves": 25, "goalsAgainst": 6,
               "savePctg": .8, "evenStrengthShotsAgainst": "23/28",
               "powerPlayShotsAgainst": "0/1", "shorthandedShotsAgainst": "1/1"}
        for patch in ({"savePctg": .833333}, {"savePctg": None},
                      {"powerPlayShotsAgainst": "0/2"},
                      {"shorthandedShotsAgainst": "malformed"},
                      {"shorthandedShotsAgainst": "2/1"}):
            with self.subTest(patch=patch):
                self.assertEqual(reconcile_goalie_counts({**row, **patch}), (31, 25, 6))

    def test_week_11_shot_shortfalls_recalculate_save_percentage(self):
        for player, shots, saves, goals in [(8482193, 42, 37, 6), (8475683, 33, 30, 4)]:
            with self.subTest(player=player):
                source = {"playerId": player, "toi": "60:00", "shotsAgainst": shots,
                          "saves": saves, "goalsAgainst": goals, "savePctg": saves / shots}
                result = goalie_stats(source)
                self.assertEqual(result["SA"], str(saves + goals))
                self.assertEqual((result["SV"], result["GA"]), (str(saves), str(goals)))
                self.assertAlmostEqual(float(result["SVP"]), saves / (saves + goals), places=5)
                self.assertEqual(source["shotsAgainst"], shots)

    def test_do_not_lower_shots_or_invent_missing_counts(self):
        for row in [{"shotsAgainst": 32, "saves": 25, "goalsAgainst": 6},
                    {"saves": 25, "goalsAgainst": 6},
                    {"shotsAgainst": 30, "saves": 32, "goalsAgainst": -1}]:
            with self.subTest(row=row), self.assertRaisesRegex(ValueError, "Uncorroborated"):
                reconcile_goalie_counts(row)

    def test_goalie_counts_that_blocked_dutch_rudders_poo_balances_refresh(self):
        # Official boxscores' saves disagree with both strength splits and savePctg.
        # https://api-web.nhle.com/v1/gamecenter/2026020176/boxscore
        # https://api-web.nhle.com/v1/gamecenter/2026020177/boxscore
        for player, shots, goals, saves, pct, splits, expected in [
            (8477465, 30, 6, 25, .8, ("23/28", "0/1", "1/1"), "24"),
            (8478872, 11, 3, 9, .727273, ("5/7", "2/3", "1/1"), "8"),
        ]:
            with self.subTest(player=player):
                source = {
                    "playerId": player, "toi": "20:00", "shotsAgainst": shots,
                    "goalsAgainst": goals, "saves": saves, "savePctg": pct,
                    **dict(zip(("evenStrengthShotsAgainst", "powerPlayShotsAgainst",
                                "shorthandedShotsAgainst"), splits)),
                }
                result = goalie_stats(source)
                self.assertEqual(result["SV"], expected)
                self.assertEqual(int(result["SV"]) + int(result["GA"]), int(result["SA"]))
                self.assertAlmostEqual(float(result["SVP"]), pct, places=5)
                self.assertEqual(source["saves"], saves)


if __name__ == "__main__":
    unittest.main()

import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import numpy as np
import pandas as pd
from scipy import sparse

import hockey_v2 as v
from hockey_role import club_strength, game_lines, later_goals, past_roles, season_roles


class RoleTest(unittest.TestCase):
    def test_lines_come_from_ice_time_rank_within_position(self):
        pos = np.array(list("FFFFDDD"))
        line = game_lines(np.array([[10., 14, 12, 9, 20, 18, 16], [0, 5, 0, 6, 0, 7, 0]]), pos)
        self.assertEqual(line.tolist(), [[1, 1, 1, 2, 1, 1, 2], [0, 1, 0, 1, 0, 1, 0]])
        # Extra forwards stay on the fourth line.
        self.assertEqual(game_lines(np.arange(14., 0, -1)[None], np.array(["F"]*14))[0, -1], 4)

    def test_club_strength_is_positive_for_scoring_more_and_allowing_less(self):
        rows = pd.DataFrame(dict(goals=[3., 1.], xg=[3., 1.], hours=[1., 1.]))
        t = club_strength(rows, np.array([[10, 20]]))
        self.assertEqual(t.loc[10].tolist(), [1, 1])
        self.assertEqual(t.loc[20].tolist(), [-1, -1])

    def test_a_traded_player_blends_both_clubs_by_ice_time(self):
        # Game 1: club 10 beats 20. Game 2: club 30 ties 20. Player 1 has 3 hours for 10 and 1 for 30.
        s = dict(ids=pd.Index([1, 2]), frame=pd.DataFrame(dict(pos=["F", "F"]), index=[1, 2]),
                 ice=sparse.csr_matrix(np.array([[3., 0], [1, 0], [0, 2], [0, 2]])),
                 rows=pd.DataFrame(dict(goals=[3., 2, 1, 2], xg=[3., 2, 1, 2], hours=1.)))
        club = np.array([[10, 20], [30, 20]])
        t, q = season_roles(s, club), club_strength(s["rows"], club)
        self.assertAlmostEqual(t.club_scoring[1], .75*q.club_scoring[10]+.25*q.club_scoring[30])
        self.assertEqual(t.line.tolist(), [-1, -1])
        older = past_roles({2019: t, 2020: t.assign(line=-3.)}, 2021, .5)
        self.assertAlmostEqual(older.line[1], (-1*.5-3)/1.5)

    def test_later_goals_recovers_scoring_and_prevention_credit(self):
        rng, n = np.random.default_rng(4), 60
        x = pd.DataFrame(rng.normal(size=(n, 1)), columns=["line"])
        z = np.zeros((4000, 2*n+3))
        for r in z:
            who = rng.permutation(n)[:10]
            r[who[:5]] = r[n+who[5:]] = 1
        z[:, -1] = 1
        # Each unit of line adds 0.3 goals for and removes 0.2 against.
        y = z @ np.r_[.3*x.line, -.2*x.line, 0, 0, 2.5]
        s = dict(gram=z.T @ z, rhs=z.T @ y, rows=pd.DataFrame(dict(goals=y, hours=1.)))
        value, cov = later_goals({2026: s}, {2026: x})
        self.assertAlmostEqual(value.line, .5, delta=.01)
        self.assertGreater(cov.loc["line", "line"], 0)


class VersionTwoTest(unittest.TestCase):
    def test_club_record_credits_the_scorer_and_the_opponents_defense(self):
        strength = pd.DataFrame(dict(club_scoring=[.4, 0], club_prevention=[0, .1]), index=[10, 20])
        out = v.club_record(strength, np.array([[10, 20]]), [2., 2.])
        np.testing.assert_allclose(out, [2*(.4-.1), 0])
        # A new club is treated as average.
        np.testing.assert_allclose(v.club_record(strength, np.array([[10, 99]]), [1., 1.]), [.4, 0])

    def test_only_players_without_evidence_get_the_newcomer_flag(self):
        h = pd.DataFrame(dict(pos="F", last_seen=2026, **{k: [1., 2, 3] for k in {*v.ATTACK, *v.DEFEND}}),
                         index=[1, 2, 3])
        ids = pd.Index([1, 2, 3, 8, 9])
        a, d = v.inputs(h, 2027, ids, pd.Series(list("FFFFD"), index=ids), True)
        self.assertEqual(a.new_F.tolist(), [0, 0, 0, 1, 0])
        self.assertEqual(d.new_D.tolist(), [0, 0, 0, 0, 1])
        self.assertEqual(a.loc[8, v.ATTACK].abs().sum(), 0)

    def test_goalie_records_shrink_with_less_evidence_and_ignore_later_seasons(self):
        def season(saved, shots):
            return pd.DataFrame(dict(season_goals=saved, expected=shots, allowed=np.subtract(shots, saved),
                                     hours=np.divide(shots, 2.5), workload=.5), index=[1, 2, 3, 4], dtype=float)
        records = {2017: season([30, 3, -30, 0], [150, 15, 150, 150])}
        records[2018] = season([-99, 0, 0, 0], [150, 150, 150, 150])
        x = v.goalie_inputs(records, 2018, pd.Index([1, 2, 5]))
        # Goalies 1 and 2 saved goals at the same rate, but 2 has a tenth of the evidence.
        self.assertGreater(x.saved[1], 2*x.saved[2])
        self.assertGreater(x.saved[2], 0)
        self.assertEqual(x.loc[5].tolist(), [0, 0, 1, 1])

    def test_frozen_newcomer_rating_is_used_only_for_unknown_players(self):
        f = pd.DataFrame(dict(pos=list("FFDG"), attack=[.5, -.2, -.1, 0], defense=0., rate=[.5, -.2, -.1, 0],
                              saving=[0, 0, 0, -.1], role_attack=[.3, -.3, -.1, 0], role_defense=0.,
                              role_rate=[.3, -.3, -.1, 0]), index=[7, -1, -2, -3])
        r = v.with_newcomers(f, pd.Series(["F", "F", "G"], index=[7, 100, 200]))
        self.assertEqual(r["version2"].attack.tolist(), [.5, -.2, 0])
        self.assertEqual(r["role"].attack.tolist(), [.3, -.3, 0])
        self.assertEqual(r["role"].saving[200], -.1)

    def test_missed_seasons_are_listed_without_a_rank(self):
        f = pd.DataFrame(dict(pos="F", rate=[.1, .3, .2], role_rate=[.2, .1, .1], last_seen=[2026, 2025, 2026]),
                         index=[1, 2, 3])
        t = v.ranking(f, dict(F=20.), 2027)
        self.assertEqual(t.index.tolist(), [2, 3, 1])
        self.assertTrue(np.isnan(t.position_rank[2]))
        self.assertEqual((t.position_rank[3], t.role_rank[1]), (1, 1))
        self.assertAlmostEqual(t.above_role[3], 2)

    def test_scoring_refuses_changed_files_few_games_and_second_runs(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder)
            def lock(**changes):
                (out/"locked.json").write_text(json.dumps({**dict(code={}, inputs={}), **changes}))
                return v.digest(out/"locked.json")
            with self.assertRaisesRegex(ValueError, "forecast changed"):
                lock()
                v.score(out, "0"*64, out, out=out)
            with self.assertRaisesRegex(ValueError, "code changed"):
                v.score(out, lock(code={"hockey_v2.py": "0"}), out, out=out)
            context = np.array([[1, 20261230], [2, 20261231], [3, 20270101]])
            with mock.patch.object(v, "read_games", return_value=(None, None, context, None, None)):
                with self.assertRaisesRegex(ValueError, "Only 2 of"):
                    v.score(out, lock(), out, out=out)
            self.assertEqual([p.name for p in out.iterdir()], ["locked.json"])
            (out/"score.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "already been scored"):
                v.score(out, lock(), out, out=out)


if __name__ == "__main__":
    unittest.main()

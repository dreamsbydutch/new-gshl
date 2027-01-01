import gzip
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import pandas as pd

from hockey_candidate import (calibrate, digest, freeze, history, luck, margin_scores, margins, offset,
                              rate, read_games, score, standard, COUNTS, RATES, SIDES)


def season(year, **changes):
    n = 6
    f = pd.DataFrame(dict(name=list("abcdef"), pos=list("FFDDGG"), ev=10., hours=12., gp=20, pk=3600.,
                          season_goals=[0.]*4+[20., -20.], allowed=[0.]*4+[80., 120.], expected=[0.]*4+[100., 100.],
                          **{k: 1. for k in RATES+COUNTS}), index=pd.Index(range(n), name="id"))
    for k, v in changes.items():
        f[k] = v
    return dict(year=year, frame=f)


class CandidateTest(unittest.TestCase):
    def test_goalie_luck_uses_only_earlier_seasons_and_shrinks(self):
        seasons = {y: season(y) for y in (2019, 2020, 2021)}
        v = luck(seasons, 2021)
        # 2 seasons of two goalies: (400-80 + 400-120)/(2*100^2)
        self.assertAlmostEqual(v, 600/20000)
        seasons[2021]["frame"].loc[4, "season_goals"] = 1000
        self.assertAlmostEqual(luck(seasons, 2021), v)
        h = history({y: seasons[y] for y in (2019, 2020)}, 2021)
        raw = h.season_goals[4]/h.hours[4]
        self.assertTrue(0 < h.saving[4] < raw)
        self.assertAlmostEqual(h.saving[4], raw*v*160/(1+v*160))

    def test_absent_player_keeps_evidence_without_moving_the_scale(self):
        a, b = season(2019, chances=[5., 1, 1, 1, 0, 0]), season(2020, chances=[0., 1, 1, 3, 0, 0])
        b["frame"] = b["frame"].drop(0)
        h = history({2019: a, 2020: b}, 2021)
        self.assertEqual(h.last_seen[0], 2019)
        self.assertAlmostEqual(h.chances[0], 5)
        z = standard(h, ["chances"], 2021)
        self.assertAlmostEqual(z.chances[1], 0)
        self.assertGreater(z.chances[0], 0)

    def test_calibration_recovers_position_scales_with_goalies_fixed(self):
        rng = np.random.default_rng(3)
        z = pd.DataFrame(rng.normal(size=(400, 4)), columns=SIDES)
        z["hours"], z["home"], z["G"] = 1., np.tile([1., -1], 200), rng.normal(size=400)
        z["year"] = np.repeat([2022, 2023], 200)
        true = dict(zip(SIDES, [.6, 1.4, .5, 1.3]))
        z["goals"] = 2.5+.05*z.home+z.G+sum(z[k]*v for k, v in true.items())
        found = calibrate(z)
        for k in SIDES:
            self.assertAlmostEqual(found[k], true[k])
        np.testing.assert_allclose(offset(z, found), z.goals-2.5-.05*z.home)
        with self.assertRaises(ValueError):
            calibrate(z[z.year == 2022])

    def test_rating_applies_even_strength_scale_only_to_even_strength(self):
        f = pd.DataFrame(dict(pos=["F", "D", "G"], attack=[1., 1, 0], defense=[1., 1, 0], ev_share=[.8, .5, 0],
                              pp_play=[.2, 0, 0], discipline=[.1, 0, 0], saving=[0, 0, .3]))
        r = rate(f, dict(F_attack=.5, F_defense=2., D_attack=.1, D_defense=1.))
        np.testing.assert_allclose(r, [.8*2.5+.3, .5*1.1, .3])

    def test_margin_orientation_and_unknown_players(self):
        ice = np.array([[8, 1, 3600], [8, 2, -1800], [7, 9, -3600], [7, 1, 3600]])
        g = margins(ice, np.array([[8, 2], [7, -1]]), dict(x=pd.Series({1: 1., 2: 4.})))
        self.assertEqual(g.x.tolist(), [-1, 1])
        with self.assertRaises(ValueError):
            margins(ice, np.array([[8, 2]]), {})

    def test_margin_correlation_ignores_scale(self):
        rng = np.random.default_rng(4)
        g = pd.DataFrame(dict(actual=rng.normal(size=80)))
        g["a"] = g.actual+rng.normal(size=80)
        g["b"] = 7*g.a+3
        t = margin_scores(g, ["a", "b"], draws=50)
        self.assertAlmostEqual(t.behind[1], 0)
        self.assertAlmostEqual(t.r[0], np.corrcoef(g.a, g.actual)[0, 1])

    def test_reader_rejects_changed_archive_and_excludes_empty_net_goals(self):
        def shot(e, home, goalie):
            return dict(eventId=e, period=1, second=e, home=home, kind="GOAL", shooter=1, goalie=goalie, xg=.2)
        people = [dict(id=1, name="a", team=5, position="F", seconds=60),
                  dict(id=2, name="b", team=6, position="G", seconds=60)]
        game = dict(gameId=2026020001, date="2026-10-01", eligible=True, homeTeam=5, awayTeam=6, players=people,
                    stints=[], penalties=[dict(drawn=1, committed=None, minutes=10)],
                    shots=[shot(1, True, 2), shot(2, True, 0), shot(3, False, 3)])
        with TemporaryDirectory() as d:
            path, audit = Path(d)/"s.gz", Path(d)/"a.json"
            path.write_bytes(gzip.compress(json.dumps([game]).encode()))
            meta = dict(outputGzipSha256=hashlib.sha256(path.read_bytes()).hexdigest(), year=2027,
                        expectedGames=1, eligible=1, assists={"1": [2, 1]})
            audit.write_text(json.dumps(meta))
            rows, _, _, ice, margin = read_games((path, audit, 2027))
            self.assertEqual(margin.tolist(), [[2026020001, 0]])
            self.assertEqual(ice[:, 2].tolist(), [60, -60])
            self.assertEqual((rows[0]["a1"], rows[0]["drawn"], rows[1]["allowed"]), (2, 5, 1))
            path.write_bytes(path.read_bytes()+b"x")
            with self.assertRaises(ValueError):
                read_games((path, audit, 2027))

    def test_new_season_is_scored_once_from_the_locked_file(self):
        with TemporaryDirectory() as d:
            out = Path(d)/"hockey-evidence/candidate"
            out.mkdir(parents=True)
            (out/"locked.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "changed"):
                score(Path(d), "0"*64, Path(d))
            (out/"score.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "already been scored"):
                score(Path(d), digest(out/"locked.json"), Path(d))
            with self.assertRaisesRegex(ValueError, "already open"):
                freeze(Path(d))


if __name__ == "__main__":
    unittest.main()

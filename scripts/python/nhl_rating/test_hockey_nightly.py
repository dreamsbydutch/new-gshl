from contextlib import redirect_stdout
import io
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

import hockey_nightly as nightly


def ratings(shift=0., count=40):
    """Published columns for a league of `count` players."""
    ids = pd.RangeIndex(1, count+1, name="id")
    x = 100.-np.arange(count)+shift
    rank = pd.Series(x, ids).rank(ascending=False)
    now = pd.DataFrame(dict(name=[f"Player {i}" for i in ids], pos="F", rating=x, offense=60., defense=40., pp=np.nan,
                            pk=55.5, overall_rank=rank, rank=rank, minutes=20., last_day="2026-12-30"), ids)
    return now, now.assign(games=30)


def report(games=100, through="2026-12-30", bad=2, archive="a"):
    return dict(through=through, games=games, expectedGames=games, eligible=games-bad, assists={},
                outputGzipSha256=archive)


class Folder(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home, self.out = Path(folder.name)/"home", Path(folder.name)/"out"
        (self.home/"base/hockey-evidence/games").mkdir(parents=True)
        (self.home/"code").mkdir()
        (self.home/"code/a.py").write_text("x = 1")
        self.seal()

    def seal(self):
        (self.home/"manifest.json").write_text(json.dumps(
            dict(season=nightly.NOW, files=nightly.fingerprints(self.home))))

    def status(self):
        return json.loads((self.out/"status.json").read_text())

    def night(self, day, audit, shift=0., count=40, **more):
        """One run with the download and the rebuild replaced."""
        now, year = ratings(shift, count)
        found = dict(side_effect=audit) if isinstance(audit, Exception) else dict(return_value=audit)
        club = pd.Series("TOR", now.index)
        with (patch.object(nightly, "export", **found) as self.export, patch.object(nightly, "build") as self.build,
              patch.object(nightly, "talent", return_value=now), patch.object(nightly, "season", return_value=year),
              patch.object(nightly, "clubs", return_value=club), redirect_stdout(io.StringIO()),
              patch.object(nightly, "share", side_effect=more.get("sharing")) as self.share):
            return nightly.nightly(self.home, self.out, day, False, more.get("accept", False), more.get("repo"))


class Nights(Folder):
    def test_a_new_night_is_published_whole(self):
        self.assertTrue(self.night("2026-12-31", report()))
        self.assertTrue(self.night("2027-01-01", report(108, "2026-12-31", archive="b"), .2))
        s = self.status()
        self.assertEqual((s["through"], s["games"], s["problem"], s["checked"]), ("2026-12-31", 108, None, "2027-01-01"))
        self.assertEqual(s["most_moved"], dict(talent=.2, season=.2))
        self.assertEqual(pd.read_csv(self.out/"talent.csv").rating.max(), 100.2)
        self.assertEqual(sorted(p.name for p in (self.out/"daily").iterdir()), ["2026-12-30.csv", "2026-12-31.csv"])
        self.assertEqual(list(self.out.glob("*.new")), [])
        self.assertEqual(list(self.home.glob("work-*")), [])

    def test_later_runs_the_same_day_do_nothing(self):
        self.night("2026-12-31", report())
        self.assertTrue(self.night("2026-12-31", report(108, "2026-12-31", archive="b")))
        self.export.assert_not_called()

    def test_no_new_games_keeps_the_ratings(self):
        self.night("2026-12-31", report())
        self.assertTrue(self.night("2027-01-01", report(), 50))
        self.build.assert_not_called()
        self.assertEqual((self.status()["checked"], self.status()["through"]), ("2027-01-01", "2026-12-30"))
        self.assertEqual(pd.read_csv(self.out/"talent.csv").rating.max(), 100)

    def test_a_failed_download_keeps_the_ratings_and_is_tried_again(self):
        self.night("2026-12-31", report())
        self.assertFalse(self.night("2027-01-01", RuntimeError("Unfinished NHL game")))
        self.assertEqual((self.status()["problem"], self.status()["through"]), ("Unfinished NHL game", "2026-12-30"))
        self.assertIn("not updated. Unfinished NHL game", (self.out/"log.txt").read_text())
        self.assertTrue(self.night("2027-01-01", report(108, "2026-12-31", archive="b")))
        self.assertIsNone(self.status()["problem"])

    def test_a_held_night_is_published_only_after_a_review(self):
        self.night("2026-12-31", report())
        late = report(108, "2026-12-31", archive="b")
        self.assertFalse(self.night("2027-01-01", late, 30))
        self.assertIn("1 in 20 talent ratings moved 30.0 points", self.status()["problem"])
        self.assertEqual(pd.read_csv(self.out/"talent.csv").rating.max(), 100)
        self.assertEqual(self.status()["games"], 100)
        self.assertTrue(self.night("2027-01-01", late, 30, accept=True))
        self.assertEqual(pd.read_csv(self.out/"talent.csv").rating.max(), 130)

    def test_a_first_failure_leaves_no_ratings(self):
        self.assertFalse(self.night("2026-12-31", RuntimeError("no network")))
        self.assertEqual(self.status(), dict(checked="2026-12-31", problem="no network"))
        self.assertTrue(self.night("2026-12-31", report()))

    def test_changed_files_stop_the_run(self):
        (self.home/"code/a.py").write_text("x = 2")
        self.assertFalse(self.night("2026-12-31", report()))
        self.export.assert_not_called()
        self.seal()
        self.assertTrue(self.night("2026-12-31", report()))

    def test_a_new_install_rebuilds_without_new_games(self):
        self.night("2026-12-31", report())
        (self.home/"code/a.py").write_text("x = 2")
        self.seal()
        self.night("2026-12-31", report(), .1)
        self.build.assert_called_once()
        self.assertEqual(pd.read_csv(self.out/"talent.csv").rating.max(), 100.1)

    def test_a_deleted_day_does_not_block_later_ones(self):
        self.night("2026-12-31", report())
        (self.out/"daily/2026-12-30.csv").unlink()
        self.assertTrue(self.night("2027-01-01", report(108, "2026-12-31", archive="b")))

    def test_only_abandoned_work_is_cleared(self):
        for name, age in (("work-old", 2*86400), ("work-new", 60)):
            (self.home/name).mkdir()
            os.utime(self.home/name, (time.time()-age,)*2)
        self.night("2026-12-31", report())
        self.assertEqual([p.name for p in self.home.glob("work-*")], ["work-new"])

    def test_nothing_leaves_the_computer_unless_asked(self):
        self.night("2026-12-31", report())
        self.share.assert_not_called()

    def test_the_app_gets_each_night_once(self):
        self.assertTrue(self.night("2026-12-31", report(), repo="a/b"))
        self.share.assert_called_once_with((self.out/"app.json").read_text(), "a/b")
        self.night("2026-12-31", report(), repo="a/b")
        self.share.assert_not_called()
        self.night("2027-01-01", report(), repo="a/b")
        self.share.assert_not_called()
        self.night("2027-01-02", report(108, "2026-12-31", archive="b"), .2, repo="a/b")
        self.share.assert_called_once()

    def test_a_failed_share_is_tried_again_without_a_rebuild(self):
        self.assertFalse(self.night("2026-12-31", report(), repo="a/b", sharing=RuntimeError("no network")))
        self.assertIn("app not updated. no network", (self.out/"log.txt").read_text())
        self.assertEqual((self.status()["problem"], self.status()["through"]), (None, "2026-12-30"))
        self.assertTrue(self.night("2026-12-31", report(), repo="a/b"))
        self.export.assert_not_called()
        self.share.assert_called_once()

    def test_a_held_night_is_not_shared(self):
        self.night("2026-12-31", report(), repo="a/b")
        self.assertFalse(self.night("2027-01-01", report(108, "2026-12-31", archive="b"), 30, repo="a/b"))
        self.share.assert_not_called()

    def test_an_open_spreadsheet_is_named(self):
        self.out.mkdir()
        (self.out/"talent.csv").write_text("old")
        with patch.object(nightly.time, "sleep"), patch.object(nightly.os, "replace", side_effect=PermissionError):
            with self.assertRaisesRegex(RuntimeError, "talent.csv is open"):
                nightly.replace(self.out/"talent.csv", "new")
        self.assertEqual((self.out/"talent.csv").read_text(), "old")

    def test_two_runs_cannot_share_a_folder(self):
        with nightly.only_one(self.home):
            with self.assertRaises(OSError), nightly.only_one(self.home):
                pass
        with nightly.only_one(self.home):
            pass


class Checks(unittest.TestCase):
    def found(self, audit, shift=0., count=40, new=None):
        old, last = nightly.together(*ratings()), dict(through="2026-12-30", games=100, eligible=98)
        return nightly.problems(nightly.together(*ratings(shift, count)) if new is None else new, audit, old, last)

    def test_an_ordinary_night_passes(self):
        self.assertEqual(self.found(report(108, "2026-12-31", 3), .3, 41), [])

    def test_lost_games_and_players(self):
        self.assertIn("fewer games", self.found(report(99))[0])
        self.assertIn("fewer games", self.found(report(120, "2026-12-29"))[0])
        self.assertIn("fewer players", self.found(report(108, "2026-12-31"), count=30)[0])
        self.assertIn("finished games are missing", self.found({**report(108), "expectedGames": 109})[0])

    def test_a_night_of_bad_reports(self):
        self.assertIn("8 of 10 new games failed", self.found(report(110, "2026-12-31", 10))[0])
        self.assertEqual(self.found(report(103, "2026-12-31", 4)), [])

    def test_more_movement_is_allowed_after_missed_nights(self):
        self.assertEqual(len(self.found(report(150, "2026-12-31"), 6)), 2)
        self.assertEqual(self.found(report(150, "2027-01-05"), 6), [])

    def test_one_player_going_wrong(self):
        now, year = ratings(count=60)
        now.loc[3, "rating"] += 50
        new = nightly.together(now, year)
        old, last = nightly.together(*ratings(count=60)), dict(through="2026-12-30", games=100, eligible=98)
        self.assertEqual(nightly.problems(new, report(108, "2026-12-31"), old, last),
                         ["Player 3 moved 50.0 points for talent in 1 days"])
        old["games"] = 5                        # a newcomer can move a long way
        self.assertEqual(nightly.problems(new, report(108, "2026-12-31"), old, last), [])

    def test_missing_ratings(self):
        t = nightly.together(*ratings())
        t.loc[3, "season"] = np.nan
        self.assertIn("missing a rating", self.found(report(108), new=t)[0])


class App(unittest.TestCase):
    def test_rows(self):
        now, year = ratings(count=4)
        now.loc[2, "last_day"], now.loc[3, "last_day"] = "2026-04-10", "2024-04-10"
        club = pd.Series({1: "VAN/MIN", 4: "TOR"})
        data = json.loads(nightly.for_app(now, year.loc[[1, 4]], club, report()))
        self.assertEqual((data["season"], data["through"], data["games"]), (nightly.NOW, "2026-12-30", 100))
        sides = [60, 40, None, 55.5]
        self.assertEqual(data["players"], [[1, "Player 1", "F", "VAN/MIN", 100, 100, 30, 20, sides],
                                           [2, "Player 2", "F", "", 99, None, 0, None, sides],        # out all season
                                           [4, "Player 4", "F", "TOR", 97, 97, 30, 20, sides]])       # 3 has retired
        now.loc[1, "rating"] = np.nan
        with self.assertRaises(ValueError):
            nightly.for_app(now, year.loc[[1, 4]], club, report())

    def test_clubs_in_order(self):
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder)/"hockey-evidence/games").mkdir(parents=True)
            np.savez(Path(folder)/"hockey-evidence/games/2027.npz",
                     games=[[1, 10, 23, 30, 0], [2, 20, 10, 23, 0], [3, 15, 30, 10, 0]],
                     rows=[[2, 7, 1, 0, 60.], [1, 7, 1, 0, 60.], [3, 7, 1, 0, 0.], [1, 8, -1, 0, 60.]])
            self.assertEqual(nightly.clubs(Path(folder), 2027).to_dict(), {7: "VAN/TOR", 8: "MIN"})

    def test_sharing_reads_back_what_it_wrote(self):
        text, calls, kept = nightly.compact(dict(through="2026-12-31")), [], {}

        def github(*args, **more):
            calls.append(args)
            if "PUT" in args:
                sent = json.loads(more["input"])
                self.assertEqual((sent["branch"], sent.get("sha")), ("ratings-data", kept.get("sha")))
                kept.update(sha="new", content=sent["content"])
            return dict(kept) or None
        with patch.object(nightly, "github", side_effect=github):
            nightly.share(text, "a/b")
            self.assertEqual(len(calls), 3)
            nightly.share(text, "a/b")                          # already there
            self.assertEqual(len(calls), 4)
            with self.assertRaisesRegex(RuntimeError, "newer"):
                nightly.share(nightly.compact(dict(through="2026-12-30")), "a/b")
        with patch.object(nightly, "github", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "read back"):
                nightly.share(text, "a/b")


class Install(unittest.TestCase):
    def test_finished_months_then_the_current_ones(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = Path(folder)/"a.npz", Path(folder)/"b.npz"
            np.savez_compressed(a, **{"gram-7": [7.], "gram-8": [8.], "gram-9": [9.]}, months=[7, 8, 9])
            nightly.finished_months(a, b, 9)
            with self.assertRaises(ValueError):
                nightly.add_months(b, {8: dict(gram=np.array([1.]))})
            nightly.add_months(b, {9: dict(gram=np.array([2.])), 10: dict(gram=np.array([3.]))})
            with np.load(b) as z:
                self.assertEqual(z["months"].tolist(), [7, 8, 9, 10])
                self.assertEqual([float(z[f"gram-{m}"][0]) for m in (7, 8, 9, 10)], [7, 8, 2, 3])

    def test_every_needed_module_is_copied(self):
        found = nightly.modules(nightly.HERE, "hockey_nightly")
        for k in ("hockey_v35", "hockey_v36", "hockey_season", "hockey_state", "hockey_archive"):
            self.assertIn(k, found)
        self.assertNotIn("numpy", found)


if __name__ == "__main__":
    unittest.main()

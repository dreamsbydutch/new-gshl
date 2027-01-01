import datetime
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
import pandas as pd

import hockey_v3 as v
from hockey_games import COLUMNS, player_games, season_files
from hockey_state import SUMS, design, fade, features, months, player_days, positions, solve, states

DAY = datetime.date(2024, 10, 1).toordinal()


def league(seed=3, starts=(0, 31, 61, 92), games=12):
    """A toy season: four clubs, six forwards, four defensemen and a goalie each."""
    rng = np.random.default_rng(seed)
    rows, shifts, context, listed = [], [], [], []
    for m, start in enumerate(starts):
        for g in range(games):
            game, (home, away) = 1000*m+g, rng.permutation(4)[:2]+1
            seconds = {}
            for _ in range(20):
                five = [[c*100+i for i in (*rng.permutation(6)[:3], *(6+rng.permutation(4)[:2]))] for c in (home, away)]
                length = int(rng.integers(30, 60))
                shifts.append([*five[0], *five[1], length, 0, 0, *rng.random(2)*.1, *rng.integers(0, 2, 2)*(rng.random(2) < .1)])
                context.append([game, 20241001, home, away, home*100+99, away*100+99])
                for i in five[0]+five[1]:
                    seconds[i] = seconds.get(i, 0)+length
            for c, side in ((home, 1), (away, -1)):
                for i, s in [*((i, s) for i, s in seconds.items() if i//100 == c), (c*100+99, 1200)]:
                    r = dict.fromkeys(COLUMNS, 0)
                    r.update(game=game, id=i, side=side, pos=2 if i % 100 == 99 else int(i % 100 >= 6), time=s, pp=10,
                             ppx=.1, ppg=rng.random() < .1, goals=rng.random() < .1, xga=2., allowed=rng.integers(0, 5))
                    rows.append([r[k] for k in COLUMNS])
            listed.append([game, DAY+start+g, home, away, 0])
    t = pd.DataFrame(np.array(rows, float), columns=COLUMNS).astype(dict(game=int, id=int, side=int, pos=int))
    g = pd.DataFrame(listed, columns=["game", "day", "home", "away", "margin"]).set_index("game")
    g["month"] = [i//1000 for i in g.index]
    return {2025: dict(rows=t, shifts=np.array(shifts, float), context=np.array(context), games=g)}


def build(seasons, half, **options):
    ids = pd.Index(np.unique(np.concatenate([s["rows"].id for s in seasons.values()])))
    pos = positions(seasons, ids)
    days, when = player_days(seasons, ids, pos)
    return states(seasons, ids, pos, days, when, half, 1, **options), (ids, pos, days, when)


class EvidenceTest(unittest.TestCase):
    def test_small_months_join_a_neighbor(self):
        first = [datetime.date(2024, 9, 29).toordinal()]*3
        rest = [datetime.date(2024, m, 5).toordinal() for m in (10, 11) for _ in range(80)]
        late = [datetime.date(2024, 12, 2).toordinal()]*5
        self.assertEqual(np.bincount(months(first+rest+late)).tolist(), [83, 85])

    def test_every_day_lowers_a_games_weight(self):
        w = fade([99, 98, 70, 0], 100, 100.)
        self.assertTrue((np.diff(w) < 0).all())
        self.assertAlmostEqual(w[-1], .5)
        self.assertAlmostEqual(w[0]/w[1], 2**.01)      # the same small step every day
        self.assertEqual(fade([99, 0], 100, np.inf).tolist(), [1, 1])

    def test_player_games_keep_assists_sides_and_the_goalie_in_net_margin(self):
        g = dict(eligible=True, gameId=7, date="2026-12-31", homeTeam=1, awayTeam=2, stints=[],
                 players=[dict(id=10, name="A", team=1, position="F", seconds=600),
                          dict(id=20, name="B", team=2, position="G", seconds=3600)],
                 shots=[dict(kind="GOAL", shooter=10, goalie=20, xg=.2, home=True),
                        dict(kind="GOAL", shooter=10, goalie=None, xg=.9, home=True)],
                 penalties=[dict(committed=10, drawn=None, minutes=10)])
        plays = [dict(typeDescKey="goal", periodDescriptor=dict(periodType=p), details=dict(assist1PlayerId=10))
                 for p in ("REG", "SO")]
        names = {}
        rows, _, _, game = player_games(g, plays, names)
        t = pd.DataFrame(rows, columns=COLUMNS).set_index("id")
        self.assertEqual(t.loc[10, ["side", "pos", "goals", "a1", "committed"]].tolist(), [1, 0, 2, 1, 5])
        self.assertEqual(t.loc[20, ["side", "pos", "faced", "allowed"]].tolist(), [-1, 2, 1, 1])
        self.assertEqual((game[-1], names[20]), (1, "B"))


    def test_current_season_totals_come_from_its_games(self):
        base = dict.fromkeys(COLUMNS, 0)
        rows = [{**base, "game": g, "id": 7, "pos": p, "time": s, "goals": 1} for g, p, s in ((1, 1, 50), (2, 0, 90))]
        rows.append({**base, "game": 2, "id": 8, "pos": -1})      # credited with an event but never dressed
        with tempfile.TemporaryDirectory() as folder:
            season_files(Path(folder), 2027, [list(r.values()) for r in rows], np.zeros(1), np.zeros(1), {7: "Al Bo"})
            t = json.loads((Path(folder)/"2027.json").read_text())
        self.assertEqual([(r["id"], r["name"], r["pos"], r["gp"], r["time"], r["goals"]) for r in t],
                         [(7, "Al Bo", "F", 2, 140, 2)])


class StateTest(unittest.TestCase):
    def test_running_totals_equal_a_direct_weighted_fit(self):
        seasons = league()
        for half in (45., np.inf):
            out, (ids, pos, days, when) = build(seasons, half)
            keepers, clubs, today = ids[(pos[2025] == "G").to_numpy()], pd.Index([1, 2, 3, 4]), when["first"][3]
            gram = rhs = 0
            for m in range(3):
                # Each shift is weighted by its own game's age.
                x, hours, y, day = design(seasons[2025], ids, keepers, clubs, m)
                w = fade(day, today, half)
                gram, rhs = gram+(x.T @ x.multiply((hours*w)[:, None])).toarray(), rhs+x.T @ (y*w[:, None])
            q = days["month"] < 3
            total = pd.DataFrame(days["values"][q]*fade(days["day"][q], today, half)[:, None], columns=SUMS)
            total = total.groupby(days["who"][q]).sum().reindex(range(len(ids)), fill_value=0)
            direct = features(total.to_numpy(), solve(gram, rhs, len(ids), len(keepers)), pos[2025])
            pd.testing.assert_frame_equal(out[3], direct, rtol=1e-8, atol=1e-10)

    def test_later_games_never_change_an_earlier_rating(self):
        seasons, changed = league(), league()
        late = changed[2025]["games"].month >= 2
        q = np.isin(changed[2025]["context"][:, 0], changed[2025]["games"].index[late])
        changed[2025]["shifts"][q, 13:17] += 3
        a, b = build(seasons, 45.)[0], build(changed, 45.)[0]
        pd.testing.assert_frame_equal(a[2], b[2])
        self.assertGreater((a[3].scoring-b[3].scoring).abs().max(), 0)

    def test_every_earlier_game_counts(self):
        seasons, changed = league(), league()
        changed[2025]["shifts"][:5, 15] += 2           # opening night
        a, b = build(seasons, 45.)[0], build(changed, 45.)[0]
        shift = [(a[m].scoring-b[m].scoring).abs().max() for m in (1, 4)]
        self.assertGreater(shift[1], 0)
        self.assertGreater(shift[0], shift[1])         # but it fades


class RatingTest(unittest.TestCase):
    def test_weights_come_from_earlier_months_only(self):
        rng, columns = np.random.default_rng(1), [("attack", "goals", "365"), ("defense", "chances", "365"), *v.SHIFT]
        blocks = {}
        for m in range(7, 11):
            x = rng.normal(size=(500, len(columns)))
            y = np.column_stack([x[:, 0], x[:, 0]+.5*x[:, 1]])
            blocks[m] = dict(hours=500., gram=x.T @ x, rhs=x.T @ y)
        speed = (dict(goals="365"), dict(chances="365"))
        first = v.walk(blocks, columns, speed)
        self.assertEqual(sorted(first), [8, 9, 10, 11])
        self.assertGreater(first[11]["attack", "goals", "365"], .5)
        blocks[10] = dict(hours=500., gram=blocks[10]["gram"], rhs=-blocks[10]["rhs"])
        second = v.walk(blocks, columns, speed)
        pd.testing.assert_series_equal(first[10], second[10])
        self.assertLess(second[11].iloc[0], first[11].iloc[0])

    def test_goalie_with_more_evidence_moves_further_from_average(self):
        g = pd.DataFrame([(0, 100, 80, 40), (1, 10, 8, 4), (2, 100, 122, 40)], columns=["who", "xga", "allowed", "hours"])
        g = g.assign(year=1, month=0, day=10)
        x = v.goalie_table(g, 30, 365., 4)
        self.assertGreater(x[0, 0], 2*x[1, 0])
        self.assertGreater(x[1, 0], 0)
        self.assertEqual(x[:, 2].tolist(), [0, 0, 0, 1])
        self.assertAlmostEqual(x[:, 1].sum(), 32)
        # A game on the forecast day itself is not known yet.
        later = pd.concat([g, g.assign(day=30, allowed=0)])
        np.testing.assert_array_equal(v.goalie_table(later, 30, 365., 4), x)

    def test_a_start_date_leaves_out_earlier_games_and_needs_enough_new_ones(self):
        g = pd.DataFrame([(0, 5, 3, 1, 1), (0, 5, 6, 1, 9), (1, 5, 5, 1, 9)], columns=["who", "xga", "allowed", "hours", "day"])
        g = g.assign(month=0)
        self.assertGreater(v.saved_rate(g, 0, 2)[0][0], 0)
        self.assertLess(v.saved_rate(g, 0, 2, start=9)[0][0], 0)
        with self.assertRaisesRegex(ValueError, "Only 2 of 600"):
            v.report(dict(day=pd.Series([1, 9, 9])), None, None, None, None, "", 9)

    def test_full_names_survive_shortened_reports(self):
        seasons = {y: dict(ids=np.array([1, 2]), names=np.array(k))
                   for y, k in ((2026, ["Adam Fox", "A. Bo"]), (2027, ["A. Fox", "Al Bo"]))}
        self.assertEqual(v.full_names(seasons), {1: "Adam Fox", 2: "Al Bo"})

    def test_inputs_are_centered_on_active_players_and_neutral_for_strangers(self):
        table = np.zeros((5, len(v.SKATER)))
        table[:, v.SKATER.index("hours")] = [10, 10, 10, 10, 0]
        table[:, v.SKATER.index("goals")] = [1, 2, 3, 9, 0]
        out = v.inputs(table, np.array(list("FFFFF")), np.array([True, True, True, False, True]), ["goals"])[:, 0]
        np.testing.assert_allclose(out, [-1, 0, 1, 4, 0])


if __name__ == "__main__":
    unittest.main()

import unittest

import numpy as np
import pandas as pd

import hockey_season as v
from hockey_games import COLUMNS
from hockey_state import SKATER, positions

CLUBS, SKATERS, GAMES = 4, 9, 60                # six forwards, three defensemen and a goalie per club


def made_up(seed=1):
    """A small league in which every game has shifts, penalty kills and box scores."""
    rng = np.random.default_rng(seed)
    rows, shifts, context, kills, games = [], [], [], [], []
    for g in range(GAMES):
        clubs = rng.permutation(CLUBS)[:2]
        sides = [100*(c+1)+np.arange(SKATERS) for c in clubs]
        nets = [100*(c+1)+50 for c in clubs]
        games.append([g, g+1, *(clubs+1), 0])
        for side, who, net in zip((1, -1), sides, nets):
            for i in who:
                made = rng.poisson(.3, 4)
                rows.append([g, i, side, int(i % 100 >= 6), 900+30*(i % 100), 90, 90, 0, 0, 0, 0, made[0], .3*made[1],
                             made[2], made[3], 2*rng.integers(0, 2), 2*rng.integers(0, 2), 0, 0, 0])
            rows.append([g, net, side, 2, 3600, *[0]*12, 30, 3., rng.poisson(3)])
        for _ in range(30):
            on = [rng.permutation(who)[:5] for who in sides]
            shifts.append([*on[0], *on[1], 60, rng.integers(-1, 2), rng.integers(-1, 2), *rng.random(2)*.05,
                           *(rng.random(2) < .04)])
            context.append([g, 0, *(clubs+1), *nets])
        for j in (0, 1):
            kills.append([g, clubs[j]+1, clubs[1-j]+1, *rng.permutation(sides[j])[:4], *rng.permutation(sides[1-j])[:5],
                          nets[j], 90, .1*rng.random(), rng.random() < .15, 1])
    table = pd.DataFrame(rows, columns=COLUMNS).astype(dict(game=int, id=int, side=int, pos=int))
    games = pd.DataFrame(games, columns=["game", "day", "home", "away", "margin"]).set_index("game").assign(month=0)
    return dict(rows=table, shifts=np.array(shifts, float), context=np.array(context), kills=np.array(kills, float),
                games=games)


class SeasonTest(unittest.TestCase):
    def setUp(self):
        self.s = made_up()
        self.ids = pd.Index(np.unique(self.s["rows"].id))
        self.pos = positions({2020: self.s}, self.ids)[2020]

    def describe(self, s):
        return v.describe(s, self.ids, self.pos, 2020)

    def season(self, s):
        """A full description in the shape the rating reads."""
        found = {k: np.stack([x]*(v.FOLDS+1)) for k, x in self.describe(s).items()}
        return dict(ids=self.ids, pos=self.pos, clubs=CLUBS, **found)


class HiddenTest(SeasonTest):
    def test_every_game_is_hidden_exactly_once(self):
        self.assertTrue((sum(v.hidden(self.s, k).astype(int) for k in range(v.FOLDS)) == 1).all())
        kept, out = v.part(self.s, ~v.hidden(self.s, 2)), v.part(self.s, v.hidden(self.s, 2))
        for field in ("shifts", "kills", "rows"):
            self.assertEqual(len(kept[field])+len(out[field]), len(self.s[field]))
        self.assertFalse(set(kept["games"].index) & set(out["games"].index))

    def test_a_description_never_sees_the_hidden_games(self):
        before = self.describe(v.part(self.s, ~v.hidden(self.s, 0)))
        out = self.s["games"].index[v.hidden(self.s, 0)]
        self.s["shifts"][np.isin(self.s["context"][:, 0], out), 13:] += 1
        self.s["rows"].loc[self.s["rows"].game.isin(out), ["goals", "ixg", "drawn", "allowed"]] += 5
        after = self.describe(v.part(self.s, ~v.hidden(self.s, 0)))
        for k in before:
            np.testing.assert_array_equal(before[k], after[k])

    def test_weights_come_from_earlier_seasons_and_leave_out_ice_time(self):
        table = self.describe(self.s)["own"]
        blocks = {y: v.totals(table, made_up(y), self.ids, self.pos.to_numpy()) for y in (1, 2, 3)}
        first = v.fit(blocks)
        blocks[3] = {k: 5*x for k, x in v.totals(table, made_up(9), self.ids, self.pos.to_numpy()).items()}
        second = v.fit(blocks)
        pd.testing.assert_series_equal(first[3], second[3])
        self.assertFalse(np.allclose(first[4], second[4]))
        self.assertNotIn("usage", first[4].index.get_level_values(1))


class DescribeTest(SeasonTest):
    def test_on_ice_results_find_the_player_whose_club_creates_most(self):
        c = self.s["shifts"]
        c[:, 13:15] += .2*(c[:, :10] == 203).reshape(len(c), 2, 5).any(axis=2)
        own = self.describe(self.s)["own"][:, SKATER.index("creation")]
        self.assertEqual(self.ids[own.argmax()], 203)

    def test_a_traded_player_is_measured_against_the_new_club(self):
        r = self.s["rows"]
        late = r.game >= 30
        r.loc[late & (r.id == 100), "side"] = 0
        home = self.s["games"].home.reindex(r.game).to_numpy()
        moved = late & (r.id == 201) & (home == 2)
        r.loc[moved, "id"] = 100                # player 100 finishes the season with the second club
        r.drop(r.index[(r.side == 0)], inplace=True)
        games = pd.Series(v.club_games(self.s, self.ids), self.ids)
        count = pd.concat([self.s["games"].home, self.s["games"].away]).value_counts()
        self.assertEqual(games[100], count[2])
        self.assertEqual(games[101], count[1])

    def test_goalies_and_skaters_are_described(self):
        d = self.describe(self.s)
        self.assertTrue(np.isfinite(d["nets"]).all())
        self.assertTrue((d["nets"][self.pos == "G", 2] > 0).all() and (d["nets"][self.pos != "G"] == 0).all())
        self.assertAlmostEqual(d["nets"][:, 0].sum(), d["nets"][:, 1].sum())       # xG is matched to goals


class RatingTest(SeasonTest):
    def setUp(self):
        super().setUp()
        self.d = self.season(self.s)
        blocks = {y: v.totals(self.d["own"][0], made_up(y), self.ids, self.pos.to_numpy()) for y in (1, 2)}
        self.weights = (v.fit(blocks)[3], v.fit(blocks)[3],
                        v.v31.walk(blocks, v.TIE, v.MIX, True, v.UNIT, v.STOP)[3])

    def test_missed_games_earn_nothing(self):
        full = v.table(self.d, self.weights)
        half = v.table({**self.d, "hours": self.d["hours"]/2}, self.weights).assign(discipline=full.discipline)
        rates = v.rate(half)-pd.Series(half.pos.map(v.FRINGE))
        np.testing.assert_allclose(rates*half.season_hours, full.value/2)

    def test_a_season_in_progress_reads_as_a_full_one(self):
        full = v.table(self.d, self.weights)
        early = v.table({**self.d, "club_games": self.d["club_games"]/2}, self.weights)
        np.testing.assert_allclose(early.value, 2*full.value)

    def test_few_hours_pull_penalties_toward_none(self):
        full = v.rated(self.d, v.FULL, self.weights, v.REAL).discipline
        few = v.rated({**self.d, "hours": self.d["hours"]/4}, v.FULL, self.weights, v.REAL).discipline
        q = full != 0
        self.assertTrue((few[q].abs() < full[q].abs()).all())

    def test_a_club_that_holds_up_without_a_player_costs_nothing(self):
        none = dict(drop=np.zeros_like(self.d["drop"]))
        own = v.v34.net(v.rated({**self.d, **none}, v.FULL, self.weights, v.REAL))
        for drop in (-3., .5, 3.):
            sure = dict(drop=np.full_like(self.d["drop"], drop), error=np.full_like(self.d["error"], .2))
            t = v.rated({**self.d, **sure}, v.FULL, self.weights, v.REAL)
            self.assertTrue((v.v34.net(t) >= own-1e-12).all())
            self.assertTrue(t.bonus.between(0, v.v34.LIMIT).all())

    def test_every_position_starts_at_the_same_place_and_keeps_its_order(self):
        for p in "FDG":
            worth = np.linspace(-10, 40, 200)
            t = pd.DataFrame(dict(pos=p, value=worth))
            self.assertTrue((np.diff(v.rating(t, t.value)) > 0).all())
        t = pd.DataFrame(dict(pos=list("FDG"), value=0.))
        self.assertEqual(v.rating(t, t.value).nunique(), 1)
        # Uses the same display transform as hockey_v36 (internal 80 -> 92.0).
        at_80 = v.SCALE["average"]+(v.SCALE["best"]-v.SCALE["average"])*(80.-50.)/50.
        row = pd.DataFrame(dict(pos=["F"], value=[at_80*v.AVERAGE/v.v35.KNEE]))
        self.assertAlmostEqual(float(v.rating(row, row.value).iloc[0]), 92., places=5)

    def test_every_game_rating_only_fills_in_missed_games(self):
        t = v.table(self.d, self.weights)
        t["games"] = np.where(t.index % 2, t.club_games, t.club_games/2)
        f = v.finished(t)
        skater, missed = f.pos != "G", f.index % 2 == 0
        np.testing.assert_allclose(f.every_game_rating[skater & ~missed], f.rating[skater & ~missed])
        up = f[skater & missed]
        self.assertTrue(((up.every_game_rating > up.rating) == (up.value > 0)).all())
        self.assertTrue(f.every_game_rating[~skater].isna().all())
        parts = ["attack_goals", "defense_goals", "power_play_goals", "penalty_kill_goals", "penalty_goals",
                 "saving_goals", "fringe_goals"]
        np.testing.assert_allclose(f[parts].sum(axis=1), f.value)


class CurveTest(unittest.TestCase):
    def test_curves_start_at_zero_and_keep_rising(self):
        rng = np.random.default_rng(3)
        pos = np.repeat(list("FDG"), (560, 300, 90))
        t = pd.DataFrame(dict(pos=pos, value=rng.gamma(2, 3, len(pos))*np.where(pos == "G", 2, 1)-2))
        c = v.fit_curves([t])
        self.assertEqual([c[p][0] for p in "FDG"], [0, 0, 0])
        self.assertTrue(all(c[p][1] > 0 and c[p][1]+c[p][2] > 0 for p in "FDG"))
        self.assertLess(v.misfit([t], c), v.misfit([t], v.v35.FLAT))


if __name__ == "__main__":
    unittest.main()

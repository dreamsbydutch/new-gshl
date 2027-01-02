import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

import hockey_engine as engine
import hockey_fit

DAY = 740000


def player(pos="F", five=14., pp=2.5, pk=0., saving=np.nan, **ratings):
    """One player's ratings and minutes a game in each phase."""
    r = pd.DataFrame({k: [float(ratings.get(k, 50.))] for k in engine.SIDES}).assign(saving=saving)
    return r, pd.DataFrame(dict(pos=[pos], ice_five=five, ice_pp=pp, ice_pk=pk, played=1.))


def score(*args, **kwargs):
    return engine.overall(*player(*args, **kwargs), engine.SCALE).iloc[0]


class IceTimeTest(unittest.TestCase):
    def minutes(self, games, position="F", later=()):
        """One skater's games as (days ago, minutes, power-play minutes), next to two peers at ten minutes."""
        rows = [(0, DAY-ago, t, 60*pp, 0.) for ago, t, pp in games]+[(w, DAY-1-i, 10., 0., 0.) for w in (1, 2) for i in range(40)]
        skaters = pd.DataFrame([*rows, *later], columns=["who", "day", "minutes", "pp", "pk"])
        goalies = pd.DataFrame(dict(who=[3, 4], month=0, club=1, day=DAY-3, minutes=[60., 120.]))
        return engine.ice_time(dict(
            skaters=skaters, goalies=goalies, ids=range(5), half=engine.HALF, ice=engine.ICE, pos={2027: pd.Series([position]*3+["G"]*2)},
            when=pd.DataFrame(dict(first=[DAY-900, DAY], year=[2026, 2027]))), 1)

    def test_an_absence_costs_nothing(self):
        def regular(gap):
            return self.minutes([(gap+2*i, 20., 3.) for i in range(160)]).loc[0]
        self.assertAlmostEqual(regular(1).ice_five, 17, delta=.3)
        self.assertAlmostEqual(regular(480).ice_five, 17, delta=.5)
        self.assertAlmostEqual(regular(480).ice_pp, 3, delta=.2)

    def test_recent_games_count_most(self):
        old, new = [(200+2*i, 12., 0.) for i in range(60)], [(1+2*i, 20., 0.) for i in range(30)]
        self.assertGreater(self.minutes(old+new).ice_five[0], 17)

    def test_one_game_does_not_make_a_regular_or_a_special_teamer(self):
        found = self.minutes([(1, 20., 3.)]).loc[0]
        self.assertLess(found.ice_five, 13)
        self.assertLess(found.ice_pp, engine.SCALE["start"]["pp"])

    def test_future_games_cannot_change_a_forecast(self):
        games = [(1+2*i, 20., 3.) for i in range(50)]
        later = [(0, DAY+i, 5., 0., 0.) for i in range(20)]
        pd.testing.assert_frame_equal(self.minutes(games, later=later), self.minutes(games))

    def test_a_goalie_is_judged_on_his_share_of_the_net(self):
        few, more = self.minutes([(1, 20., 0.)]).ice_five[3:]
        self.assertLess(few, more)


class OverallTest(unittest.TestCase):
    def test_nothing_but_four_ratings_ice_time_by_phase_and_position_goes_in(self):
        r, s = player(offense=80, defense=60)
        extra = s.assign(name="x", attack=9., bonus=9., discipline=9., minutes=99., pp_share=.9, pk_share=.9)
        np.testing.assert_array_equal(engine.overall(r, s, engine.SCALE), engine.overall(r, extra, engine.SCALE))

    def test_every_rating_and_every_minute_helps(self):
        for pos in "FD":
            r, s = player(pos, pk=2.5)
            base = engine.overall(r, s, engine.SCALE).iloc[0]
            for k in engine.SIDES:
                self.assertGreater(engine.overall(r.assign(**{k: 90.}), s, engine.SCALE).iloc[0], base, (pos, k))
            for k in ("five", "pp", "pk"):
                self.assertGreater(engine.overall(r, s.assign(**{"ice_"+k: s["ice_"+k]+1}), engine.SCALE).iloc[0], base, (pos, k))

    def test_each_side_always_counts_for_its_least(self):
        for p in "FD":
            for offense, defense in ((150., 0.), (0., 150.)):
                r = pd.DataFrame(dict(offense=[offense, offense+1, offense], defense=[defense, defense, defense+1], saving=np.nan))
                x = engine.five_on_five(r, pd.Series(p, r.index))
                self.assertGreaterEqual(min(x[1], x[2])-x[0], engine.LEAST-1e-9)

    def test_an_even_player_keeps_his_rating_and_a_step_up_never_hurts(self):
        for p in "FD":
            for level in (-20., 50., 130.):
                r = pd.DataFrame(dict(offense=[level, level+5, level], defense=[level, level, level+5], saving=np.nan))
                even, offense, defense = engine.five_on_five(r, pd.Series(p, r.index))
                self.assertAlmostEqual(even, level)
                self.assertEqual(offense > defense, p == "F")
                self.assertGreater(min(offense, defense), even)

    def test_the_split_follows_the_player_past_his_position(self):
        def offense_part(p, offense, defense):
            r = pd.DataFrame(dict(offense=[offense, offense+.01], defense=defense, saving=np.nan))
            return np.diff(engine.five_on_five(r, pd.Series(p, r.index)))[0]/.01
        self.assertGreater(offense_part("F", 100., 60.), .75)
        self.assertLess(offense_part("F", 40., 90.), .5)            # a defensive forward is mostly defense
        self.assertGreater(offense_part("D", 110., 70.), .5)        # an attacking defenseman is mostly offense
        self.assertLess(offense_part("D", 50., 100.), .25)

    def test_goalies_have_only_their_saving(self):
        r, s = player("G", 40., pp=0., saving=60.)
        better = engine.overall(r.assign(saving=80.), s, engine.SCALE)
        self.assertGreater(better.iloc[0], engine.overall(r, s, engine.SCALE).iloc[0])
        np.testing.assert_array_equal(engine.overall(r.assign(**dict.fromkeys(engine.SIDES, np.nan)), s, engine.SCALE), engine.overall(r, s, engine.SCALE))


class SpecialTeamsTest(unittest.TestCase):
    def test_playing_a_phase_never_lowers_anyone(self):
        for k in ("pp", "pk"):
            for rating in (-20., 10., 50., 100.):
                r, s = player(pp=0.)
                with_phase = engine.overall(r.assign(**{k: rating}), s.assign(**{"ice_"+k: 3.}), engine.SCALE).iloc[0]
                self.assertGreaterEqual(with_phase, engine.overall(r, s, engine.SCALE).iloc[0]-1e-9)

    def test_the_power_play_counts_more_than_the_penalty_kill(self):
        for pos in "FD":
            r, s = player(pos, pp=0.)
            usual = {k: engine.overall(r, s.assign(**{"ice_"+k: engine.SCALE["ice"][k][pos]}), engine.SCALE).iloc[0] for k in ("pp", "pk")}
            self.assertGreater(usual["pp"], usual["pk"])
            self.assertGreater(usual["pk"], engine.overall(r, s, engine.SCALE).iloc[0])

    def test_a_missing_phase_leaves_the_other_credit_intact(self):
        r, s = player(pp=3., pk=3.)
        self.assertGreater(engine.overall(r.assign(pk=np.nan), s, engine.SCALE).iloc[0], score(pp=0.))

    def test_a_cameo_on_special_teams_counts_for_nothing(self):
        self.assertEqual(score(pp=engine.SCALE["start"]["pp"]), score(pp=0.))

    def test_minutes_past_the_norm_count_less_for_defensemen(self):
        for k in ("five", "pp", "pk"):
            usual, start = engine.SCALE["ice"][k], engine.SCALE["start"][k]
            for above in (1.1, 1.3, 1.6):       # the same ratio to the norm for both positions
                s = pd.DataFrame(dict(pos=["F", "D"], **{"ice_"+k: [start+above*(usual[p]-start) for p in "FD"]}))
                forward, defenseman = engine.relative(s, k, engine.SCALE)
                self.assertGreater(forward, defenseman)
                self.assertGreater(defenseman, 1)

    def test_the_average_regular_is_the_measure_of_ice_time(self):
        for k, usual in engine.SCALE["ice"].items():
            for p, minutes in usual.items():
                s = pd.DataFrame(dict(pos=[p], **{"ice_"+k: minutes}))
                self.assertAlmostEqual(engine.relative(s, k, engine.SCALE).iloc[0], 1.)

    def test_a_phase_is_rated_from_a_real_share_of_it(self):
        start = engine.SCALE["start"]["pp"]
        s = pd.DataFrame(dict(pos=["F", "F"], offense=0., defense=0., pp=.5, pk=0., saving=np.nan, ice_five=12.,
                              ice_pp=[start-.01, start+.01], ice_pk=0.))
        self.assertEqual(engine.rated(s, engine.SCALE).pp.notna().tolist(), [False, True])


class BonusTest(unittest.TestCase):
    def paid(self, pos, attack, defense, sure=1.):
        own = pd.DataFrame(dict(pos=[pos], attack=.1, defense=.1))
        f = engine.with_bonus(own, own.assign(attack=.1+attack, defense=.1+defense), np.array([sure])).iloc[0]
        return f.attack-.1, f.defense-.1, f.bonus

    def test_a_defenseman_earns_half_for_attack_and_in_full_for_defense(self):
        half, whole = engine.rising(.05), engine.rising(.1)
        np.testing.assert_allclose(self.paid("D", .1, 0), [half, 0, half], atol=1e-12)
        np.testing.assert_allclose(self.paid("D", 0, .1), [0, whole, whole], atol=1e-12)
        np.testing.assert_allclose(self.paid("F", .1, 0), [whole, 0, whole], atol=1e-12)

    def test_no_side_is_ever_lowered(self):
        for pos in "FD":
            for attack in (-.2, -.05, 0, .05, .2):
                for defense in (-.2, -.05, 0, .05, .2):
                    a, d, bonus = self.paid(pos, attack, defense)
                    self.assertGreaterEqual(min(a, d, bonus), -1e-12)
                    self.assertAlmostEqual(a+d, bonus)

    def test_nothing_without_a_clear_decline(self):
        self.assertEqual(self.paid("F", .1, .1, 0.), (0, 0, 0))
        np.testing.assert_allclose(engine.clear(np.array([-1., .1, .2, .3, 9.]), np.full(5, .1)), [0, 0, .5, 1, 1])

    def test_it_has_no_ceiling_but_slows_down(self):
        gain = np.array([0, .05, .1, .2, .4, 2.])
        paid = engine.rising(gain)
        self.assertTrue((np.diff(paid) > 0).all() and (np.diff(np.diff(paid)/np.diff(gain)) < 0).all())


class CreditTest(unittest.TestCase):
    def test_lessons_recover_what_inputs_are_worth(self):
        # Goals that follow one input exactly: that input earns the credit, and both positions share it.
        rng, want = np.random.default_rng(1), engine.COLUMNS_OF["five"]
        x = rng.normal(size=(4000, len(want)))
        y = .1*x[:, [want.index(("attack", "goals", p)) for p in "FD"]].sum(axis=1)
        block = dict(five_hours=4000., five_gram=x.T @ x, five_rhs=np.column_stack([x.T @ y]*2))
        w = engine.learn({7: block}, "five")
        self.assertEqual(list(w), [8])                              # nothing is known before the first month
        self.assertGreater(w[8]["attack", "goals", "F"], .05)
        self.assertLess(w[8].drop(("attack", "goals")).abs().max(), .01)

    def test_unknown_players_are_average_and_outliers_are_held(self):
        table = np.zeros((6, len(engine.SKATER)))
        table[:5, engine.SKATER.index("hours")] = 10
        table[:5, engine.SKATER.index("goals")] = [0, 1, 2, 3, 1000]
        x = engine.inputs(table, np.array(list("FFFFFF")), np.array([True]*4+[False]*2), ["goals"])[:, 0]
        self.assertEqual((x[5], x[4]), (0, 4))
        self.assertAlmostEqual(x[:4].mean(), 0)


class GoalieTest(unittest.TestCase):
    def test_few_games_sit_near_a_backup_whatever_the_results(self):
        def games(who, count, allowed):
            return [dict(who=who, year=2026, month=5, day=DAY-1, minutes=60., xga=3., allowed=allowed)]*count
        e = dict(goalies=pd.DataFrame(games(0, 6, 2.)+games(1, 200, 2.5)+games(2, 200, 3.6)), ids=range(4),
                 when=pd.DataFrame(dict(first=[DAY-200+20*i for i in range(7)]+[DAY], year=[2026]*8)),
                 last=np.full((9, 4), DAY-1), half=engine.HALF)
        hot, good, poor, new = engine.saved(e)[1][7]
        self.assertLess(hot, 0)
        self.assertGreater(good, hot)
        self.assertLess(poor, good)
        self.assertAlmostEqual(new, engine.BACKUP)


class SeasonTest(unittest.TestCase):
    def test_missed_games_earn_nothing(self):
        r, s = player(offense=80, defense=70, pk=1.5)
        whole = engine.points(r, s, engine.SCALE)[0]
        self.assertAlmostEqual(engine.points(r, s.assign(played=.5), engine.SCALE)[0], whole/2)

    def test_only_that_season_goes_in_and_every_game_counts_the_same(self):
        def games(year, month, day, who, count):
            return [dict(who=who, year=year, month=month, day=day+i, club=1, game=i, minutes=15., pp=0., pk=0.)
                    for i in range(count)]
        skaters = pd.DataFrame(games(2026, 0, DAY-400, 0, 8)+games(2027, 1, DAY, 0, 4)+games(2027, 1, DAY, 1, 1))
        goalies = pd.DataFrame([dict(who=w, year=y, month=m, day=d, club=1, minutes=60., xga=3., allowed=a)
                                for w, y, m, d, a in ((2, 2026, 0, DAY-400, 9.), (2, 2027, 1, DAY, 3.))])
        schedule = pd.DataFrame(dict(home=[1]*4, away=[2]*4, month=1))
        e = dict(ids=range(3), pos={2027: pd.Series(["F", "F", "G"])}, skaters=skaters, goalies=goalies,
                 when=pd.DataFrame(dict(first=[DAY-400, DAY], year=[2026, 2027])), seasons={2027: dict(games=schedule)},
                 last=np.array([[0]*3, [DAY-393]*3, [DAY+3, DAY, DAY]]), credit=dict(shared={1: "known"}),
                 weights=dict(shared={2: ()}, own={2: ()}, saved={2: (np.array([1., 0, 0, 0]), .1)}))
        with (patch.object(engine, "player_days", return_value=(None, None)), patch.object(engine, "decline"),
              patch.object(engine, "with_without", return_value=pd.DataFrame(dict(who=[0]))), patch.object(engine, "credit"),
              patch.object(engine, "states", return_value={1: pd.DataFrame([0.])}),
              patch.object(engine, "with_plain", return_value={1: None}) as plain):
            found = engine.one_season(e, 2027)
            worse = engine.one_season({**e, "goalies": goalies.assign(allowed=[90., 3.])}, 2027)
        self.assertEqual(set(found["skaters"].year), {2027})
        self.assertEqual(found["played"].tolist(), [1, .25, 1])
        self.assertEqual(plain.call_args.args[2], {0: "known"})         # opponents, by month of the season
        np.testing.assert_array_equal(found["saved"][1], worse["saved"][1])
        self.assertEqual(engine.fade(np.array([DAY-500, DAY]), DAY, found["half"]).tolist(), [1, 1])


class ScaleTest(unittest.TestCase):
    def test_average_and_best_read_50_and_100(self):
        spread = engine.SCALE["sides"]
        for p in "FDG":
            mine = ["saving"] if p == "G" else list(engine.SIDES)
            for i, want in enumerate((50, 100)):
                s = pd.DataFrame({"pos": [p], "ice_five": 15., "ice_pp": 3., "ice_pk": 3., **{k: [spread[k].get(p, (0, 1))[i]] for k in spread}})
                np.testing.assert_allclose(engine.rated(s, engine.SCALE)[mine], want)

    def test_lining_up_positions_never_reorders_one(self):
        x = pd.Series(np.linspace(-20, 150, 200))
        for p in "FDG":
            self.assertTrue((np.diff(engine.lined_up(x, pd.Series(p, x.index), engine.SCALE["curves"])) > 0).all())

    def test_display_is_smooth_rising_and_hits_its_anchors(self):
        grid = np.linspace(-50., 160., 1000)
        slopes = np.diff(engine.display(grid))/np.diff(grid)
        self.assertTrue((slopes > engine.DISPLAY["low"]-1e-6).all() and (slopes < engine.DISPLAY["high"]+1e-6).all())
        self.assertAlmostEqual(engine.display(80.), 92.)
        self.assertTrue(72.5 < engine.display(50.) < 74. and 113. < engine.display(100.) < 115.)
        out = engine.display(pd.DataFrame(dict(offense=[50., 80.], pp=[np.nan, 100.]), index=[10, 20]))
        self.assertTrue(np.isnan(out.loc[10, "pp"]) and out.index.tolist() == [10, 20])

    def test_the_baseline_mix(self):
        share = hockey_fit.baseline(np.array([1, 1000]))
        np.testing.assert_allclose(share["F"]/share["D"], [3.5, 1])
        np.testing.assert_allclose((share["F"]+share["D"])/share["G"], [9.25, 11])


if __name__ == "__main__":
    unittest.main()

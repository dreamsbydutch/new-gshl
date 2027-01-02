import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

import hockey_engine as engine
import hockey_fit
from hockey_games import net_rows

DAY = 740000


def player(pos="F", five=14., pp=2.5, pk=0., **ratings):
    """One player's ratings and minutes a game in each phase."""
    r = pd.DataFrame({k: [float(ratings.get(k, 50.))] for k in engine.SIDES})
    return r, pd.DataFrame(dict(pos=[pos], ice_five=five, ice_pp=pp, ice_pk=pk, played=1.))


def score(*args, **kwargs):
    return engine.overall(*player(*args, **kwargs), engine.SCALE).iloc[0]


class IceTimeTest(unittest.TestCase):
    def minutes(self, games, position="F", later=()):
        """One skater's games as (days ago, minutes, power-play minutes), next to two peers at ten minutes."""
        rows = [(0, DAY-ago, t, 60*pp, 0.) for ago, t, pp in games]+[(w, DAY-1-i, 10., 0., 0.) for w in (1, 2) for i in range(40)]
        skaters = pd.DataFrame([*rows, *later], columns=["who", "day", "minutes", "pp", "pk"])
        goalies = pd.DataFrame(dict(who=[3, 4], year=2026, month=0, club=1, game=0, day=DAY-3, minutes=[20., 40.]))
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

    def share(self, starts, half=engine.HALF, ice=engine.ICE):
        """A goalie's share of the net when he starts the games marked 1 in a club's season, a game every other day."""
        rows = [dict(who=0 if on == "1" else 1, year=2027, month=i//13, club=1, game=i, day=i*2, minutes=60.) for i, on in enumerate(starts)]
        return engine.nets(dict(goalies=pd.DataFrame(rows), ids=range(2), half=half, ice=ice), 2*len(starts))[0]

    def test_an_injury_does_not_cost_a_goalie_his_net(self):
        starter = "1101"*12
        healthy = self.share(starter)
        self.assertAlmostEqual(healthy, .73, delta=.03)
        for hurt in (starter+"1"+"0"*33, starter+"0"*10+"1101"*2+"0"*25):
            self.assertAlmostEqual(self.share(hurt), healthy, delta=.04)

    def test_rest_and_backup_work_still_count(self):
        backup = self.share("0001"*12)
        self.assertLess(backup, .35)
        self.assertLess(self.share("0001"*12+"0"*6), backup+.01)
        self.assertLess(self.share("1101"*6+"0100"*9), .5)              # lost the net without being away

    def test_missed_games_count_for_one_season(self):
        self.assertLess(self.share("1101"*6+"0"*8+"1101", np.inf, np.inf), .6)


class OverallTest(unittest.TestCase):
    def test_a_point_of_five_on_five_is_worth_more_to_good_defensemen_and_goalies_than_to_ordinary_ones(self):
        d, g = engine.D_FIVE_WORTH, engine.G_FIVE_WORTH
        for pos, worth, good, past in (("F", 1., 1., 1.), ("D", d, d*engine.PAST_GOOD, d*engine.D_PAST_ELITE),
                                       ("G", g, g*engine.PAST_GOOD, g*engine.PAST_GOOD)):
            r, s = player(pos, five=engine.SCALE["ice"]["five"][pos], pp=0.)
            base = engine.SCALE["base"]["five"][pos]

            def points(level):
                return engine.points(r.assign(offense=level, defense=level, pk=level if pos == "G" else r.pk), s, engine.SCALE).iloc[0]

            self.assertAlmostEqual(points(base), 0.)
            self.assertAlmostEqual(points(base-5.), -5*worth)
            self.assertAlmostEqual(points(50.)-points(40.), 10*worth)
            self.assertAlmostEqual(points(66.)-points(60.), 6*good)
            self.assertAlmostEqual(points(80.)-points(70.), 10*past)
            self.assertEqual(engine.points(r, s.assign(ice_five=0.), engine.SCALE).iloc[0], 0.)

    def test_heavy_minutes_count_a_little_for_defensemen_and_goalies(self):
        for pos, power in (("D", 1/3), ("G", engine.EXTRA["G"])):
            usual = engine.SCALE["ice"]["five"][pos]
            r, s = player(pos, five=usual, pp=0., offense=60., defense=60.)
            whole, heavy = (engine.points(r, s.assign(ice_five=usual*x), engine.SCALE).iloc[0] for x in (1, 1.25))
            self.assertAlmostEqual(heavy, whole*1.25**power)

    def test_an_ordinary_power_play_earns_a_defenseman_less_and_an_elite_one_the_same(self):
        def credit(pos, rating):
            r, s = player(pos, pp=engine.SCALE["ice"]["pp"][pos])
            return (engine.points(r.assign(pp=rating), s, engine.SCALE)-engine.points(r, s.assign(ice_pp=0.), engine.SCALE)).iloc[0]
        self.assertLess(credit("D", 55.), .8*credit("F", 55.))
        self.assertAlmostEqual(credit("D", 92.), credit("F", 92.), delta=.05)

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
                r = pd.DataFrame(dict(offense=[offense, offense+1, offense], defense=[defense, defense, defense+1], pk=np.nan))
                x = engine.main_job(r, pd.Series(p, r.index))
                self.assertGreaterEqual(min(x[1], x[2])-x[0], engine.LEAST-1e-9)

    def test_an_even_player_keeps_his_rating_and_a_step_up_never_hurts(self):
        for p in "FD":
            for level in (-20., 50., 130.):
                r = pd.DataFrame(dict(offense=[level, level+5, level], defense=[level, level, level+5], pk=np.nan))
                even, offense, defense = engine.main_job(r, pd.Series(p, r.index))
                self.assertAlmostEqual(even, level)
                self.assertEqual(offense > defense, p == "F")
                self.assertGreater(min(offense, defense), even)

    def test_the_split_follows_the_player_past_his_position(self):
        def offense_part(p, offense, defense):
            r = pd.DataFrame(dict(offense=[offense, offense+.01], defense=defense, pk=np.nan))
            return np.diff(engine.main_job(r, pd.Series(p, r.index)))[0]/.01
        self.assertGreater(offense_part("F", 100., 60.), .75)
        self.assertLess(offense_part("F", 40., 90.), .5)            # a defensive forward is mostly defense
        self.assertGreater(offense_part("D", 110., 70.), .5)        # an attacking defenseman is mostly offense
        self.assertLess(offense_part("D", 50., 100.), .25)

    def test_goalies_have_only_defense_and_penalty_kill(self):
        r, s = player("G", 40., pp=0., defense=60.)
        base = engine.overall(r, s, engine.SCALE).iloc[0]
        gain = {k: engine.overall(r.assign(**{k: r[k]+20}), s, engine.SCALE).iloc[0]-base for k in ("defense", "pk")}
        self.assertGreater(gain["defense"], gain["pk"])
        self.assertGreater(gain["pk"], 0)
        np.testing.assert_array_equal(engine.overall(r.assign(pp=99., offense=99.), s, engine.SCALE), base)

    def test_goalies_earn_nothing_for_being_on_the_penalty_kill(self):
        r, s = player("G", 40., pp=0., defense=60.)
        base = engine.overall(r, s, engine.SCALE).iloc[0]
        self.assertEqual(engine.overall(r, s.assign(ice_pp=5., ice_pk=5.), engine.SCALE).iloc[0], base)
        self.assertLess(engine.overall(r.assign(pk=0.), s, engine.SCALE).iloc[0], base)     # a poor one costs him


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
        s = pd.DataFrame(dict(pos=["F", "F"], offense=0., defense=0., pp=.5, pk=0., ice_five=12.,
                              ice_pp=[start-.01, start+.01], ice_pk=0.))
        self.assertEqual(engine.rated(s, engine.SCALE).pp.notna().tolist(), [False, True])


class PenaltyTest(unittest.TestCase):
    def test_penalties_count_in_part_drawn_on_offense_and_taken_on_defense(self):
        table = np.zeros((3, len(engine.SKATER)))
        table[:, engine.SKATER.index("hours")], table[:, engine.SKATER.index("discipline")] = 30, [0, .1, -.1]
        table[:, engine.SKATER.index("ev_share")] = [1, .7, .8]     # special-team time must not lower the other ratings
        own = pd.DataFrame(dict(pos=["F"]*3, attack=.1, defense=.1, power=0., kill=0.))
        ice = pd.DataFrame(dict(ice_five=[13.]*3, ice_pp=0., ice_pk=0.))
        e = dict(ids=range(3), table=dict(own={1: table}), credit=dict(own={1: own}, shared={1: own}), played=1.,
                 saved={1: np.zeros((2, 3))})
        here = (np.array(["F"]*3), np.ones(3, bool))
        with patch.object(engine, "ice_time", return_value=ice), patch.object(engine, "place", return_value=here):
            s = engine.sides(e, 1, bonus=False)
        part = .1*engine.PENALTIES
        np.testing.assert_allclose(s.offense, [.1, .1+part, .1])
        np.testing.assert_allclose(s.defense, [.1, .1, .1-part])
        self.assertLess(engine.PENALTIES, .5)


class CarriedTest(unittest.TestCase):
    def test_more_around_a_skater_than_from_him_costs_offense_and_the_reverse_earns_nothing(self):
        table = np.zeros((40, len(engine.SKATER)))
        table[:, engine.SKATER.index("hours")] = 30
        at = [engine.SKATER.index(k) for k in ("creation", "scoring", "goals", "a1", "a2")]
        table[:, at] = np.random.default_rng(2).normal(size=(40, 1))         # everyone produces what happens around him
        pos, active = np.array(["F"]*40), np.ones(40, bool)
        even = engine.carried(table, pos, active)
        np.testing.assert_allclose(even, 0, atol=1e-9)
        table[0, at], table[1, at] = [2, 2, 0, 0, 0], [0, 0, 2, 2, 2]
        lifted = engine.carried(table, pos, active)
        self.assertGreater(lifted[0], 1)
        self.assertEqual(lifted[1], 0)


class BonusTest(unittest.TestCase):
    def paid(self, pos, attack, defense, sure=1.):
        own = pd.DataFrame(dict(pos=[pos], attack=.1, defense=.1))
        f = engine.with_bonus(own, own.assign(attack=.1+attack, defense=.1+defense), np.array([sure])).iloc[0]
        return f.attack-.1, f.defense-.1, f.bonus

    def test_a_defenseman_earns_half_for_attack_and_in_full_for_defense(self):
        def due(pos, side, gain):
            usual, best = engine.SCALE["sides"][side][pos]
            return engine.rising(gain, engine.SLOWS*(best-usual)/(engine.BEST[pos][side]-50))
        half, stop, whole = due("D", "offense", .05), due("D", "defense", .1), due("F", "offense", .1)
        np.testing.assert_allclose(self.paid("D", .1, 0), [half, 0, half], atol=1e-12)
        np.testing.assert_allclose(self.paid("D", 0, .1), [0, stop, stop], atol=1e-12)
        np.testing.assert_allclose(self.paid("F", .1, 0), [whole, 0, whole], atol=1e-12)

    def test_a_huge_gain_stays_a_small_bonus_on_every_rating(self):
        for pos in "FD":
            for side, k in (("offense", 0), ("defense", 1)):
                usual, best = engine.SCALE["sides"][side][pos]
                point = (best-usual)/(engine.BEST[pos][side]-50)
                gain = 30*point/(engine.SCORING if (pos, k) == ("D", 0) else 1)
                self.assertAlmostEqual(self.paid(pos, *((gain, 0) if k == 0 else (0, gain)))[k]/point, 5*np.log(7), places=6)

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
        paid = engine.rising(gain, .1)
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

    def test_goals_around_a_player_count_less_than_his_own(self):
        want = engine.COLUMNS_OF["five"]                            # the same evidence for both inputs
        block = dict(five_hours=100., five_gram=np.eye(len(want))*40, five_rhs=np.full((len(want), 2), 2.))
        w = engine.learn({7: block}, "five")[8]
        self.assertGreater(w["attack", "goals", "F"], w["attack", "scoring", "F"])
        self.assertNotIn("creation", engine.INPUTS["attack"])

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
            return [dict(who=who, year=2026, month=5, day=DAY-1, minutes=60., x_five=2.4, a_five=.8*allowed,
                         x_pk=.6, a_pk=.2*allowed)]*count
        e = dict(goalies=pd.DataFrame(games(0, 6, 2.)+games(1, 200, 2.5)+games(2, 200, 3.6)), ids=range(4),
                 when=pd.DataFrame(dict(first=[DAY-200+20*i for i in range(7)]+[DAY], year=[2026]*8)),
                 last=np.full((9, 4), DAY-1), net_half=engine.NET_HALF, born=np.full(4, DAY-29*365.25))
        for hot, good, poor, new in engine.saved(e)[1][7]:      # at five-on-five, then on the penalty kill
            self.assertLess(hot, 0)
            self.assertGreater(good, hot)
            self.assertLess(poor, good)
            self.assertAlmostEqual(new, engine.BACKUP)

    def test_saves_are_split_by_who_is_short(self):
        def shot(situation, home, xg=.1, kind="SHOT", attribution="lineup"):
            return dict(situation=situation, home=home, goalie=2 if home else 1, xg=xg, kind=kind, attribution=attribution)
        found = net_rows(dict(gameId=9, shots=[
            shot("5v5:GG", True), shot("5v5:GG", True, .3, "GOAL"), shot("5v4:GG", True, .2, "GOAL"), shot("3v5:GG", False, .5),
            shot("5v4:GG", False), shot("3v3:GG", True), shot("6v5:EG", True), shot("5v5:GG", True, attribution="penalty-shot")]))
        self.assertEqual([(g, who, k, round(x, 3), a) for g, who, k, x, a in found],
                         [(9, 2, 0, .4, 1), (9, 2, 1, .2, 1), (9, 1, 1, .5, 0)])

    def test_each_rating_follows_its_own_situation_most(self):
        rows = [dict(who=w, year=2026, month=1, day=DAY-1, minutes=60., x_five=2., a_five=a, x_pk=2., a_pk=b)
                for w, a, b in ((0, 1., 3.), (1, 3., 1.), (2, 2., 2.)) for _ in range(100)]
        (five, kill), _, _ = engine.goalie_evidence(pd.DataFrame(rows), DAY, 3, engine.HALF, .004)
        self.assertGreater(five[0, 0], five[1, 0])
        self.assertGreater(kill[1, 0], kill[0, 0])
        np.testing.assert_allclose(five[:, 1], kill[:, 0])      # each sees the other one's record

    def test_one_night_is_no_more_than_one_clubs_whole_net(self):
        rows = [dict(who=w, year=2027, month=1, day=DAY-1, minutes=60., x_five=2., a_five=2., x_pk=1., a_pk=1.) for w in (0, 1)]
        for x in engine.goalie_evidence(pd.DataFrame(rows), DAY, 3, engine.HALF, .004)[0]:
            self.assertEqual(x[:, 2].tolist(), [1, 1, 0])

    def hot(self, hours, age=29.):
        """How far from a backup toward his results a goalie gets, from 0 to 1."""
        need = engine.proof(np.array([DAY-age*365.25]), DAY)
        return engine.saving(np.array([[[1+engine.BACKUP]]]), np.array([hours]), np.array([[1.]]), need)[0, 0]-engine.BACKUP

    def test_a_short_hot_run_proves_little_for_a_veteran(self):
        self.assertLess(self.hot(20.), .12)
        self.assertLess(self.hot(15.), .07)
        self.assertGreater(self.hot(60.), .6)
        self.assertAlmostEqual(self.hot(100.), 1.)

    def test_a_young_goalie_proves_himself_sooner(self):
        for hours in (10., 20., 40.):
            by_age = [self.hot(hours, age) for age in (20., 22.9, 24., 25., 26., 27., 35.)]
            self.assertAlmostEqual(by_age[0], by_age[1])
            self.assertTrue((np.diff(by_age[1:6]) < 0).all())
            self.assertAlmostEqual(by_age[5], by_age[6])
            self.assertGreater(by_age[0], 2*by_age[6])
        self.assertAlmostEqual(self.hot(100., 21.), self.hot(100., 35.))

    def test_more_games_never_count_less(self):
        self.assertTrue((np.diff([self.hot(h) for h in range(0, 130, 5)]) >= 0).all())

    def test_a_goalie_without_a_birth_date_is_not_young(self):
        self.assertEqual(engine.proof(np.array([np.nan]), DAY)[0], engine.PROOF["settled"])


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
        goalies = pd.DataFrame([dict(who=w, year=y, month=m, day=d, club=1, minutes=60., x_five=2.4, a_five=.8*a, x_pk=.6, a_pk=.2*a)
                                for w, y, m, d, a in ((2, 2026, 0, DAY-400, 9.), (2, 2027, 1, DAY, 3.))])
        schedule = pd.DataFrame(dict(home=[1]*4, away=[2]*4, month=1))
        e = dict(ids=range(3), pos={2027: pd.Series(["F", "F", "G"])}, skaters=skaters, goalies=goalies,
                 when=pd.DataFrame(dict(first=[DAY-400, DAY], year=[2026, 2027])), seasons={2027: dict(games=schedule)},
                 last=np.array([[0]*3, [DAY-393]*3, [DAY+3, DAY, DAY]]), credit=dict(shared={1: "known"}),
                 weights=dict(shared={2: ()}, own={2: ()}, saved={2: (np.array([[1., 0, 0, 0, 0]]*2), .1)}))
        with (patch.object(engine, "player_days", return_value=(None, None)), patch.object(engine, "decline"),
              patch.object(engine, "with_without", return_value=pd.DataFrame(dict(who=[0]))), patch.object(engine, "credit"),
              patch.object(engine, "states", return_value={1: pd.DataFrame([0.])}),
              patch.object(engine, "with_plain", return_value={1: None}) as plain):
            found = engine.one_season(e, 2027)
            worse = engine.one_season({**e, "goalies": goalies.assign(a_five=[90., 2.4])}, 2027)
        self.assertEqual(set(found["skaters"].year), {2027})
        self.assertEqual(found["played"].tolist(), [1, .25, 1])
        self.assertEqual(plain.call_args.args[2], {0: "known"})         # opponents, by month of the season
        np.testing.assert_array_equal(found["saved"][1], worse["saved"][1])
        self.assertEqual(engine.fade(np.array([DAY-500, DAY]), DAY, found["half"]).tolist(), [1, 1])


class ScaleTest(unittest.TestCase):
    def test_average_reads_50_and_the_usual_best_reads_best(self):
        spread = engine.SCALE["sides"]
        for p in "FDG":
            mine = list(engine.BEST[p])
            self.assertEqual(mine, [k for k in engine.SIDES if p in spread[k]])
            for i, want in enumerate((50, [[engine.BEST[p][k] for k in mine]])):
                ice = 0. if p == "G" else 3.
                s = pd.DataFrame({"pos": [p], "ice_five": 15., "ice_pp": ice, "ice_pk": ice,
                                  **{k: [spread[k].get(p, (0, 1))[i]] for k in spread}})
                found = engine.rated(s, engine.SCALE)
                np.testing.assert_allclose(found[mine], want)
                self.assertTrue(found.drop(columns=mine).isna().all(axis=None))

    def test_only_ratings_above_average_depend_on_the_position(self):
        def ratings(p, steps):                  # steps from the average regular (0) to the usual best (1)
            s = pd.DataFrame({k: [x[p][0]+t*(x[p][1]-x[p][0]) for t in steps] for k, x in engine.SCALE["sides"].items() if p in x})
            return engine.rated(s.assign(pos=p, ice_pp=3., ice_pk=3.), engine.SCALE)[list(engine.SIDES)]
        steps = [-1., -.5, 0., .25, .5, 1., 1.5]
        forward, defenseman = ratings("F", steps), ratings("D", steps)
        ahead = forward-defenseman
        np.testing.assert_allclose(ahead.iloc[:3], 0, atol=1e-9)
        for rising in (forward, defenseman, ahead.iloc[2:]):
            self.assertTrue((rising.diff().iloc[1:] > 0).all(axis=None))
        self.assertGreater(ahead[["defense", "pk"]].iloc[-1].min(), ahead[["offense", "pp"]].iloc[-1].max())

    def test_forwards_climb_fastest(self):
        for p in "DG":
            for k, best in engine.BEST[p].items():
                self.assertLess(best, engine.BEST["F"][k])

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
        np.testing.assert_allclose(share["F"]/share["D"], [5, 1])
        np.testing.assert_allclose((share["F"]+share["D"])/share["G"], [10.5, 11])


if __name__ == "__main__":
    unittest.main()

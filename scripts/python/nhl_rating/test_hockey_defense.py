from collections import Counter, defaultdict
import unittest

import numpy as np
import pandas as pd

from hockey_defense_events import events, kill_rows
from hockey_defense import (GROUPS, assignments, centered, kill_fit, repeatability,
                            zone_carryover)


def play(t, kind, team=1, zone="D", period=1, situation="1551"):
    return dict(typeDescKey=kind, eventId=t, situationCode=situation,
                timeInPeriod=f"00:{t:02}",periodDescriptor={"number":period},
                details=dict(playerId=8,eventOwnerTeamId=team,zoneCode=zone))


def sample(plays):
    game = dict(homeTeam=1,awayTeam=2,shots=[dict(eventId=14,situation="5v5:GG",
                home=True,awayPlayers=list(range(10,15)),xg=.18)])
    rows = defaultdict(Counter)
    events(game,plays,rows)
    return rows


class DefenseTest(unittest.TestCase):
    def test_counter_after_recovery_credits_defenders_not_recovering_player(self):
        stats = sample([play(4,"takeaway"),play(14,"shot-on-goal",zone="O")])
        self.assertEqual(stats[8]["progress"],1)
        self.assertEqual(stats[8]["counter"],0)
        self.assertEqual(sum(r["counter"] for r in stats.values()),5)
        self.assertAlmostEqual(stats[11]["turnover_xg"],.18)

    def test_breaks_reset_the_sequence(self):
        for separator in [play(6,"stoppage"),play(6,"faceoff"),play(6,"penalty"),
                          play(6,"hit",situation="1541")]:
            rows = sample([play(5,"takeaway"),separator,play(14,"goal",zone="O")])
            self.assertEqual(rows[8]["progress"],0)
            self.assertEqual(rows[11]["counter"],0)
        for initial in [play(3,"takeaway"),play(5,"takeaway",period=2)]:
            rows = sample([initial,play(14,"goal",zone="O")])
            self.assertEqual(rows[11]["counter"],0)
            self.assertEqual(rows[8]["progress"],0)

    def test_danger_after_recovery_is_not_progress(self):
        rows = sample([play(6,"takeaway",team=2),play(14,"shot-on-goal",zone="O")])
        self.assertEqual(rows[8]["lost"],1)
        self.assertEqual(rows[8]["progress"],0)
        self.assertEqual(rows[11]["counter"],0)

    def test_assignment_signs_and_teammates_exclude_self(self):
        stint = np.array([[*range(10),3600,-1,2,.1,.1,0,0]])
        p = pd.DataFrame(dict(ev=np.ones(10), attack=[0]*5+[4]*5,
                              chances=[10,4,0,0,0]+[0]*5))
        a = assignments(stint,p)
        self.assertAlmostEqual(a.loc[0,"support"],.25)
        self.assertAlmostEqual(a.loc[0,"opponents"],1.)
        self.assertAlmostEqual(a.loc[0,"zone"],.25)
        self.assertAlmostEqual(a.loc[5,"zone"],-.25)
        self.assertAlmostEqual(a.loc[5,"lead"],-.25)

    def test_four_on_five_excludes_other_states_and_tracks_orientation(self):
        st = dict(usableForProcess=True,situation="4v5:GG",home=list(range(4)),
                  away=list(range(4,9)),homeGoalie=23,seconds=60,awayXg=.1,
                  awayGoals=0,homeZone=1)
        g = dict(gameId=99,homeTeam=3,awayTeam=4,stints=[
            st,dict(st,situation="4v5:GE"),dict(st,situation="3v5:GG"),
            dict(st,usableForProcess=False)])
        pk = np.asarray(list(kill_rows(g)))
        self.assertEqual(pk.shape,(1,17))
        self.assertEqual(pk[0,-1],-1)
        s = pd.DataFrame(dict(pp=np.zeros(9),time=np.ones(9)))
        out,_,_ = kill_fit(pk,s,pd.DataFrame(index=[23]))
        self.assertAlmostEqual(out.pk_hours.sum(),4/60)
        self.assertAlmostEqual(out.pk_adjusted.sum(),0)
        with self.assertRaises(ValueError):
            kill_fit(pk,s,pd.DataFrame(index=[24]))

    def test_position_centering_is_exposure_weighted(self):
        s = pd.DataFrame(dict(pos=["F","F","D"],ev=[2,1,1],usage=[3,6,7]))
        z = centered(s,["usage"],"ev")
        np.testing.assert_array_equal(z.usage_F,[-1,2,0])
        np.testing.assert_array_equal(z.usage_D,[0,0,0])

    def test_kill_fit_rewards_fewer_chances_against_same_power_play(self):
        players = pd.DataFrame(dict(pp=np.zeros(13),time=np.ones(13)))
        common = [*range(8,13),23,60]
        pk = np.array([[99,3,4,*range(4),*common,.05,1,0],
                       [99,3,4,*range(4,8),*common,.3,0,0]])
        stats,_,_ = kill_fit(pk,players,pd.DataFrame(index=[23]))
        self.assertGreater(stats.loc[0,"pk_adjusted"],0)
        self.assertLess(stats.loc[4,"pk_adjusted"],0)
        self.assertEqual(stats.loc[9,"pk_adjusted"],0)
        np.testing.assert_allclose(stats.pk_adjusted.sum(),0,atol=1e-12)

    def test_direct_counter_and_giveaway_are_distinct(self):
        for kind,turnover in [("shot-on-goal",False),("giveaway",True)]:
            rows = sample([play(6,kind,team=2,zone="O"),play(14,"goal",zone="O")])
            self.assertAlmostEqual(rows[10]["counter_xg"],.18)
            self.assertAlmostEqual(rows[10]["turnover_xg"],.18 if turnover else 0)
        rows = sample([play(6,"giveaway",team=2,zone="D"),play(14,"goal",zone="O")])
        self.assertEqual(rows[10]["counter"],0)

    def test_club_effects_repeat_only_for_players_who_stay(self):
        rng = np.random.default_rng(1)
        n = 400
        skill, club = rng.normal(size=n), rng.normal(size=(2,n))
        moved = np.arange(n)>=n//2
        frames = []
        for t,year in enumerate([2020,2021]):
            f = pd.DataFrame(dict(id=range(n),year=year,pos="F",ev=9.,pk_hours=2.))
            for k in [*sum(GROUPS.values(),[]),"pk_raw","role","chances","attack"]:
                f[k] = skill
            f["pk_raw"] = np.where(moved,club[t],club[0])
            f["teams"] = np.where(moved,str(t+2),"1")
            frames.append(f)
        r = repeatability(pd.concat(frames),draws=50).set_index(["signal","scope"]).r
        self.assertAlmostEqual(r["chances","moved"],1)
        # Ranks pool both groups, so movers slightly shift the percentiles of stayers.
        self.assertGreater(r["pk_raw","stayed"],.98)
        self.assertLess(abs(r["pk_raw","moved"]),.2)

    def test_zone_signal_vanishes_when_it_only_forecasts_deployment(self):
        rng = np.random.default_rng(2)
        n = 600
        zone = rng.normal(size=n)
        frames = []
        for year in [2020,2021]:
            f = pd.DataFrame(rng.normal(size=(n,3)),columns=["chances","role","usage"])
            f["zone"] = zone+rng.normal(size=n)*.3
            f["relative_goals"] = f.zone
            f["relative_xg"] = f.zone
            frames.append(f.assign(id=range(n),year=year,pos="F",ev=9.))
        c = zone_carryover(pd.concat(frames),draws=20).set_index(["target","control"]).coefficient
        self.assertGreater(c["relative_xg","prior"],.7)
        self.assertAlmostEqual(c["relative_xg","prior_given_next"],0)

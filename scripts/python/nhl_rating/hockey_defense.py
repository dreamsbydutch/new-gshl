"""Offline investigation of assignments, recovery, counterattacks and four-on-five defense."""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse
from threadpoolctl import threadpool_limits

from hockey_attribution import BLOCKS, comparisons, fit, indicators
from hockey_talent import lineup_matrix, ballot

GROUPS = {
    "assignments": ["zone", "opponents", "support", "lead"],
    "recovery": ["takeaway", "progress", "lost", "giveaway"],
    "transition": ["counter", "counter_xg", "turnover_xg"],
    "kill": ["pk_adjusted"],
}
EV_CONTROL = BLOCKS["mixed"] + ["usage_F","usage_D"]
PK_CONTROL = ["hours","home","pp_role","pp_quality","role_F","role_D","save",
              "club_pp","club_pk"]
RECOVERY_RANKS = [k+"_pct" for k in GROUPS["recovery"]]


def assignments(stints, players):
    # Only completed seasons enter the next year's forecast. At each stint,
    # compare opposition attack with the other four teammates' chance suppression.
    mat = lineup_matrix(stints,players.index)
    n = len(players)
    us, them = mat[:,:n], mat[:,n:2*n]
    hours = np.tile(stints[:,10]/3600,2)
    zone = np.r_[stints[:,11],-stints[:,11]]
    score = np.r_[stints[:,12],-stints[:,12]]
    exposure = us.T @ hours
    np.testing.assert_allclose(exposure,players.ev,atol=1e-8)
    support = players.chances.to_numpy()
    peers = us.T @ (hours*(us @ support)) - exposure*support
    return pd.DataFrame({
        "zone": -(us.T @ zone)/(exposure+3),
        "lead": (us.T @ (hours*np.sign(score)))/(exposure+3),
        "opponents": (us.T @ (hours*(them @ players.attack.to_numpy())))/(5*(exposure+3)),
        "support": peers/(4*(exposure+3)),
    },index=players.index)


def group_ids(ids, index):
    loc = index.get_indexer(ids.astype(int).ravel())
    if (loc<0).any():
        raise ValueError("Unknown player on special teams")
    return sparse.csr_matrix((np.ones(len(loc)),loc,np.arange(0,len(loc)+1,ids.shape[1])),
                             shape=(len(ids),len(index)))


def kill_fit(pk, players, goalies):
    short = group_ids(pk[:,3:7],players.index)
    power = group_ids(pk[:,7:12],players.index)
    keeper = indicators(pk[:,12],goalies.index)
    clubs = pd.Index(np.unique(pk[:,1:3]))
    defense = indicators(pk[:,1],clubs)
    attack = indicators(pk[:,2],clubs)
    hours = pk[:,13]/3600
    x = sparse.hstack([short,power,keeper,defense,attack,pk[:,16:17]],format="csr")
    avg = pk[:,14].sum()/hours.sum()
    gram = (x.T @ x.multiply(hours[:,None])).toarray()
    penalty = np.repeat([3.,3.,5.,8.,.01],
                        [len(players),len(players),len(goalies),2*len(clubs),1])
    gram[np.diag_indices_from(gram)] += penalty
    coef = np.linalg.solve(gram,x.T @ (pk[:,14]-avg*hours))
    n = len(players)
    stats = pd.DataFrame(index=players.index)
    stats["pk_hours"] = short.T @ hours
    stats["pk_adjusted"] = -coef[:n]
    stats["pk_raw"] = (short.T @ (avg*hours-pk[:,14]))/(stats.pk_hours+3)
    stats["pp_quality"] = coef[n:2*n]
    stats["pp_role"] = players.pp/players.time
    teams = pd.DataFrame(coef[-1-2*len(clubs):-1].reshape(2,-1).T,
                         index=clubs,columns=["club_pk","club_pp"])
    return stats, teams, (short,power,keeper,defense,attack)


def centered(sk, fields, weight):
    result = pd.DataFrame(index=sk.index)
    for pos, group in sk.groupby("pos"):
        for k in fields:
            result.loc[group.index,k+"_"+pos] = group[k]-np.average(group[k],weights=group[weight])
    return result.fillna(0)


def project_games(data, context, pk, matrices, sk, goalies, teams, prior):
    # Two rows per game, home attack followed by away attack, matching the attribution replay.
    last, goalie, club = prior
    ids = pd.Index(np.unique(context[:,0]))
    count = len(ids)
    game = ids.get_indexer(context[:,0])
    ev = data.copy().reset_index(drop=True)
    np.testing.assert_array_equal(ev.game,np.tile(ids,2))
    np.testing.assert_allclose(ev.home,np.where(np.arange(2*count)<count,ev.hours,-ev.hours))
    pair = np.r_[game,game+count]
    agg = sparse.csr_matrix((np.tile(context[:,6]/3600,2),(pair,np.arange(len(pair)))),
                            shape=(2*count,len(pair)))
    defenders = agg @ group_ids(np.vstack([context[:,12:17],context[:,7:12]]),sk.index)
    fields = ["usage",*sum(GROUPS.values(),[]),*RECOVERY_RANKS]
    z = centered(last,fields,"ev").reindex(sk.index,fill_value=0)
    ev[z.columns] = defenders @ z.values
    # Confirm that the same player IDs, orientation and ice time reproduce the controls.
    check = centered(last,["chances","role"],"ev").reindex(sk.index,fill_value=0)
    np.testing.assert_allclose(ev[check.columns],defenders @ check.values,atol=1e-8)
    game_ids = ids.get_indexer(pk[:,0])
    homes = np.zeros(count)
    homes[game] = context[:,2]
    away = np.zeros(count)
    away[game] = context[:,3]
    if (game_ids<0).any() or not np.array_equal(np.sort(pk[:,1:3],axis=1),
            np.sort(np.c_[homes[game_ids],away[game_ids]],axis=1)):
        raise ValueError("Unmatched special teams")
    rows = game_ids + count*(pk[:,2]!=homes[game_ids])
    agg = sparse.csr_matrix((pk[:,13]/3600,(rows,np.arange(len(pk)))),shape=(2*count,len(pk)))
    short,power,keeper,defense,attack = [agg @ m for m in matrices]
    kill = ev[["game","year"]].copy()
    kill["hours"] = np.asarray(agg.sum(axis=1)).ravel()
    kill["home"] = np.where(np.arange(2*count)<count,kill.hours,-kill.hours)
    for j,k in enumerate(["xg","goals"]):
        kill[k] = np.bincount(rows,weights=pk[:,14+j],minlength=2*count)
    eligible = last[last.pk_hours>0]
    rates = centered(eligible,["role","pk_raw","pk_adjusted","chances","zone","opponents",
                               "takeaway","giveaway","counter_xg"],"pk_hours")
    kill[rates.columns] = short @ rates.reindex(sk.index,fill_value=0).values
    for k in ["pp_quality","pp_role"]:
        kill[k] = power @ last[k].reindex(sk.index,fill_value=0).values
    kill["save"] = keeper @ goalie.save.reindex(goalies.index,fill_value=0).values
    for mat,k in [(defense,"club_pk"),(attack,"club_pp")]:
        kill[k] = mat @ club[k].reindex(teams.index,fill_value=0).values
    return ev,kill


def by_position(fields):
    return [k+"_"+p for k in fields for p in "FD"]


def evaluate(frame, control, groups):
    arms = {"control":control}
    for name,fields in groups.items():
        arms[name] = control+by_position(fields)
    arms["all"] = control+by_position(sum(groups.values(),[]))
    if "raw" in groups:
        for key in ["raw","adjusted"]:
            arms[key+"_recovery"] = arms[key]+by_position(groups["recovery"])
    if "assignments" in groups:
        arms["recovery_rank"] = control+by_position(RECOVERY_RANKS)
        for field in ["zone","opponents","support","lead","takeaway","progress","counter_xg"]:
            arms[field] = control+by_position([field])
    results = []
    for year in range(2022,2027):
        test = frame[frame.year==year]
        for target in ["goals","xg"]:
            output = test[["year","game",target]].rename(columns={target:"actual"}).copy()
            output["target"] = target
            for k,fields in arms.items():
                output[k] = test[fields] @ fit(frame,year,target,fields)
            results.append(output)
    scores = pd.concat(results,ignore_index=True)
    checks = [("control",name) for name in arms if name!="control"]
    if "raw" in groups:
        checks.append(("raw","adjusted"))
        checks.extend([("adjusted","adjusted_recovery"),("raw","raw_recovery")])
    return comparisons(scores,checks)

def load_year(folder, year, source):
    players = source[source.year==year].copy()
    sk = players[players.pos!="G"].copy()
    g = players[players.pos=="G"]
    s = np.load(folder/f"{year}.npy")
    c = np.load(folder/f"context-{year}.npy")
    if len(s)!=len(c):
        raise ValueError("Missing context")
    out = folder/"defense"
    pk = np.load(out/f"pk-{year}.npy")
    stats, teams, matrices = kill_fit(pk,sk,g)
    if not np.allclose(stats.pk_hours.sum(),pk[:,13].sum()/900):
        raise ValueError("Four-on-five exposure mismatch")
    if (stats.pk_hours*3600>sk.pk+1e-6).any():
        raise ValueError("Four-on-five time exceeds total penalty killing")
    sk = sk.join(stats).join(assignments(s,sk))
    raw = json.loads((out/f"events-{year}.json").read_bytes())
    for k in GROUPS["recovery"]+GROUPS["transition"]:
        sk[k] = [raw.get(str(i),{}).get(k,0) for i in sk.index]
        sk[k+"_total"] = sk[k]
        sk[k] /= sk.ev+3
    # Test whether within-season ordering is less sensitive to recording changes.
    sk[RECOVERY_RANKS] = sk.groupby("pos")[GROUPS["recovery"]].rank(pct=True).values
    # Replace only 4-on-5 in the original all-strength penalty-kill contribution.
    short = matrices[0]
    pk_rate = .5*(sk.pkx.sum()+sk.pkg.sum())/sk.pk.sum()
    old = short.T @ (pk_rate*pk[:,13]-.5*(pk[:,14]+pk[:,15]))/4
    sk["kill_change"] = sk.pk_adjusted*sk.pk_hours-old
    sk["adjusted_defense"] = sk.chances_defense+sk.kill_change
    sk["adjusted_goals"] = sk.chances_goals+sk.kill_change
    return sk,g,teams,pk,matrices,np.column_stack([c,s[:,10],s[:,:10]])


def future_players(data):
    # Independently ask whether signals travel to the next season, also after a trade.
    from sklearn.linear_model import Ridge
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    prior = data[data.ev>=5].copy()
    nxt = prior[["year","pos","id","relative_goals","relative_xg","teams","ev"]].copy()
    nxt.year -= 1
    pairs = prior.drop(columns=["relative_goals","relative_xg"]).merge(
        nxt,on=["year","id","pos"],suffixes=("","_next"),validate="one_to_one")
    pairs["moved"] = [set(a.split()).isdisjoint(b.split())
                      for a,b in zip(pairs.teams,pairs.teams_next)]
    base = ["chances","role","usage"]
    tests = []
    variants = dict(control=[],**GROUPS,recovery_rank=RECOVERY_RANKS,
                    all=sum(GROUPS.values(),[]))
    for field in GROUPS["assignments"]+["counter_xg"]:
        variants[field] = [field]
    for pos,group in pairs.groupby("pos"):
        for target in ["relative_goals","relative_xg"]:
            sample = group.dropna(subset=[target])
            for year in range(2021,int(data.year.max())):
                train = sample[sample.year<year]
                test = sample[sample.year==year]
                if test.empty or train.year.nunique()<2:
                    raise ValueError("Incomplete player outcome seasons")
                w = train.ev_next.clip(upper=20)
                out = test[["id","pos","moved","ev_next",target]].copy()
                out["forecast_year"] = year+1
                out["target"] = target
                out["actual"] = test[target]
                for k,extra in variants.items():
                    cols = base+extra
                    reg = make_pipeline(StandardScaler(),Ridge(alpha=len(train)))
                    reg.fit(train[cols],train[target],ridge__sample_weight=w/w.mean())
                    out[k] = reg.predict(test[cols])
                tests.append(out)
    paired = pd.concat(tests,ignore_index=True)
    scores = []
    for (pos,target),group in paired.groupby(["pos","target"]):
        for scope,sub in [("all",group),("movers",group[group.moved])]:
            losses = sub[list(variants)].sub(sub.actual,axis=0).pow(2).mul(
                sub.ev_next.clip(upper=20),axis=0)
            grouped = losses.groupby(sub.id).sum().to_numpy()
            rng = np.random.default_rng(315)
            samples = np.concatenate([
                grouped[rng.integers(len(grouped),size=(50,len(grouped)))].sum(axis=1)
                for _ in range(20)])
            gains = 100*(1-np.sqrt(samples/samples[:,0:1]))
            years = losses.groupby(sub.forecast_year).mean()
            for j,k in enumerate(variants):
                if k=="control":
                    continue
                low,high = np.percentile(gains[:,j],[2.5,97.5])
                scores.append(dict(pos=pos,target=target,scope=scope,trial=k,n=len(sub),
                                   gain=100*(1-np.sqrt(losses[k].sum()/losses.control.sum())),
                                   low=low,high=high,wins=int((years[k]<years.control).sum())))
    return pd.DataFrame(scores)


def repeatability(data, draws=1000):
    # Does a player's within-season standing persist, and does it survive a club change?
    # A signal which only repeats for players who stay is at least partly a club effect.
    fields = [*sum(GROUPS.values(),[]),"pk_raw","role","chances","attack"]
    nxt = data[["id","year","pos","ev","pk_hours","teams",*fields]].copy()
    nxt.year -= 1
    pairs = data.merge(nxt,on=["id","year","pos"],suffixes=("","_next"),validate="one_to_one")
    pairs = pairs[(pairs.ev>=5)&(pairs.ev_next>=5)].copy()
    pairs["moved"] = [set(a.split()).isdisjoint(b.split())
                      for a,b in zip(pairs.teams,pairs.teams_next)]
    rows = []
    for pos,group in pairs.groupby("pos"):
        for k in fields:
            sample = group
            if k in ("pk_raw","pk_adjusted"):
                sample = group[(group.pk_hours>=1)&(group.pk_hours_next>=1)]
            z = np.column_stack([sample.groupby("year")[c].rank(pct=True)-.5 for c in (k,k+"_next")])
            moments = np.column_stack([np.ones(len(z)),z,z**2,z[:,0]*z[:,1]])
            moved = sample.moved.to_numpy()
            # Resample players so consecutive seasons of one player stay together.
            who = pd.factorize(sample.id)[0]
            count = who.max()+1
            weight = np.random.default_rng(315).multinomial(count,np.full(count,1/count),size=draws)
            weight = np.vstack([np.ones(count),weight])
            r = {}
            for scope,mask in [("stayed",~moved),("moved",moved)]:
                sums = np.zeros((count,6))
                np.add.at(sums,who[mask],moments[mask])
                n,x,y,xx,yy,xy = (weight @ sums).T
                r[scope] = (n*xy-x*y)/np.sqrt((n*xx-x*x)*(n*yy-y*y))
            r["drop"] = r["stayed"]-r["moved"]
            for scope,value in r.items():
                low,high = np.nanpercentile(value[1:],[2.5,97.5])
                rows.append(dict(pos=pos,signal=k,scope=scope,r=value[0],low=low,high=high,
                                 n=len(sample) if scope=="drop" else
                                   int((moved if scope=="moved" else ~moved).sum())))
    return pd.DataFrame(rows)


def zone_carryover(data, draws=1000):
    # Is last season's zone-start signal about the player, or about next season's job?
    # Compare its coefficient before and after next season's zone starts are known.
    nxt = data[["id","year","pos","ev","relative_goals","relative_xg","zone"]].copy()
    nxt.year -= 1
    pairs = data[data.ev>=5].drop(columns=["relative_goals","relative_xg"]).merge(
        nxt[nxt.ev>=5],on=["id","year","pos"],suffixes=("","_next"),validate="one_to_one")
    base = ["chances","role","usage"]
    rows = []
    for pos,group in pairs.groupby("pos"):
        for target in ["relative_goals","relative_xg"]:
            sample = group.dropna(subset=[target])
            who = pd.factorize(sample.id)[0]
            count = who.max()+1
            weight = np.random.default_rng(315).multinomial(count,np.full(count,1/count),size=draws)
            weight = np.vstack([np.ones(count),weight])
            minutes = sample.ev_next.clip(upper=20).to_numpy()
            for label,extra in [("prior",["zone"]),("prior_given_next",["zone_next","zone"])]:
                x = sample[base+extra]
                x = np.column_stack([np.ones(len(x)),(x-x.mean())/x.std()])
                gram = np.zeros((count,x.shape[1],x.shape[1]))
                rhs = np.zeros((count,x.shape[1]))
                np.add.at(gram,who,x[:,:,None]*x[:,None,:]*minutes[:,None,None])
                np.add.at(rhs,who,x*(minutes*sample[target].to_numpy())[:,None])
                coef = np.linalg.solve(np.tensordot(weight,gram,1),(weight@rhs)[:,:,None])[:,-1,0]
                low,high = np.percentile(coef[1:],[2.5,97.5])
                rows.append(dict(pos=pos,target=target,control=label,coefficient=coef[0],
                                 low=low,high=high,n=len(sample)))
    return pd.DataFrame(rows)


def ballot_profile(skaters, votes):
    # Describe Selke recipients after scoring. Nothing here feeds back into a rating.
    fields = ["chances_defense","adjusted_defense","adjusted_goals","season_attack","chances",
              "pk_raw","pk_adjusted","pk_hours","role","usage","opponents","zone","takeaway"]
    rows = []
    for year in range(2022,2027):
        pool = skaters[(skaters.year==year)&(skaters.pos=="F")&(skaters.ev>=5)].set_index("id")
        chosen = votes[(votes.year==year)&(votes.award=="Selke")].id
        pct = pool[fields].rank(pct=True)*100
        for k in fields:
            top = pool[k].nlargest(10).index
            rows.append(dict(year=year,signal=k,entries=len(chosen),found=chosen.isin(pct.index).sum(),
                             percentile=pct[k].reindex(chosen).mean(),hits=chosen.isin(top).sum()))
    return pd.DataFrame(rows)


def run(root):
    folder = root/"hockey-evidence"
    out = folder/"defense"
    source = pd.read_csv(folder/"attribution/players.csv",low_memory=False).set_index("id")
    games = pd.read_csv(folder/"attribution/games.csv")
    if set(source.year)!=set(range(2019,2027)) or set(games.year)!=set(range(2020,2027)):
        raise ValueError("Incomplete independent replay")
    ev_frames, kill_frames, all_players, coverage = [], [], [], []
    for year in range(2019,2027):
        sk,g,teams,pk,matrices,context = load_year(folder,year,source)
        coverage.append(dict(year=year,games=len(np.unique(context[:,0])),pk_stints=len(pk),
                             pk_hours=pk[:,13].sum()/3600,pk_goals=pk[:,15].sum(),
                             takeaway=sk.takeaway_total.sum(),progress=sk.progress_total.sum(),
                             lost=sk.lost_total.sum(),giveaway=sk.giveaway_total.sum(),
                             counters=sk.counter_total.sum()/5))
        if year>2019:
            ev,kill = project_games(games[games.year==year],context,pk,matrices,sk,g,teams,prior)
            ev_frames.append(ev)
            kill_frames.append(kill)
        prior = sk,g,teams
        all_players.append(sk)
        print(year,len(pk),len(sk),flush=True)
    ev,kill = pd.concat(ev_frames,ignore_index=True),pd.concat(kill_frames,ignore_index=True)
    if not np.isfinite(ev.to_numpy()).all() or not np.isfinite(kill.to_numpy()).all():
        raise ValueError("Missing matchup evidence")
    kill_groups = dict(raw=["pk_raw"],adjusted=["pk_adjusted"],even=["chances"],
                       assignment=["zone","opponents"],recovery=["takeaway","giveaway"],
                       transition=["counter_xg"])
    results = pd.concat([evaluate(ev,EV_CONTROL,GROUPS).assign(situation="5v5"),
                         evaluate(kill,PK_CONTROL,kill_groups).assign(situation="4v5")])
    results.to_csv(out/"comparison.csv",index=False)
    pd.DataFrame(coverage).to_csv(out/"coverage.csv",index=False)
    skaters = pd.concat(all_players).reset_index()
    future_players(skaters).to_csv(out/"future.csv",index=False)
    repeatability(skaters).to_csv(out/"repeat.csv",index=False)
    zone_carryover(skaters).to_csv(out/"zone-carryover.csv",index=False)
    for k in ["chances_defense","adjusted_defense","chances_goals","adjusted_goals"]:
        skaters[k+"_rank"] = skaters.groupby(["year","pos"])[k].rank(ascending=False,method="min")
    skaters.to_csv(out/"skaters.csv",index=False)
    recent = skaters[skaters.year==2026].copy()
    recent["pk_minutes"] = recent.pk_hours*60
    recent["chances_suppressed"] = recent.pk_adjusted*recent.pk_hours
    fields = ["name","id","pos","gp","pk_minutes","chances_suppressed","kill_change",
              "chances_defense_rank","adjusted_defense_rank","chances_goals_rank",
              "adjusted_goals_rank","takeaway_total","progress_total","lost_total",
              "giveaway_total","counter_total","counter_xg_total"]
    recent.sort_values(["pos","adjusted_defense_rank"])[fields].to_csv(
        out/"defense-2026.csv",index=False)
    # Awards are read only after computing the independent predictions.
    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/award-votes.csv")
    ballots = []
    for year in range(2022,2027):
        pool = source[source.year==year].copy()
        for label in ["chances","adjusted"]:
            sk = skaters[skaters.year==year].set_index("id")
            pool["defense"] = sk[label+"_defense"]
            pool["season_goals"] = sk[label+"_goals"].reindex(pool.index).fillna(pool.chances_goals)
            ballots.extend(dict(**row,variant=label) for row in ballot(pool,year,"season",votes))
    pd.DataFrame(ballots).to_csv(out/"votes.csv",index=False)
    ballot_profile(skaters,votes).to_csv(out/"selke.csv",index=False)


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root",type=Path)
    with threadpool_limits(limits=1):
        run(parser.parse_args().root)

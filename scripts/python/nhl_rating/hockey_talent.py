"""Independent NHL contribution and preseason skill estimates in goals, not WAR."""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse
from threadpoolctl import threadpool_limits

ATTACK = ["creation", "scoring", "ixg", "goals", "a1", "a2", "pp_play", "usage"]
DEFEND = ["prevention", "stopping", "pk_play", "usage", "pk_role"]
AWARDS = {"Hart": None, "Norris": "D", "Vezina": "G", "Selke": "F"}


def lineup_matrix(s, ids):
    # One row per attacking side per stint. Last columns describe the start.
    n = len(ids)
    home = ids.get_indexer(s[:,:5].astype(int).ravel()).reshape(-1,5)
    away = ids.get_indexer(s[:,5:10].astype(int).ravel()).reshape(-1,5)
    if min(home.min(),away.min()) < 0 or (s[:,10] <= 0).any():
        raise ValueError("Missing skater or invalid duration")
    rows = np.vstack([np.c_[home,away+n], np.c_[away,home+n]])
    x = sparse.csr_matrix((np.ones(rows.size), rows.ravel(), np.arange(0,rows.size+1,10)),
                          shape=(len(rows), 2*n))
    context = np.c_[np.ones(len(s)), s[:,11:13]]
    return sparse.hstack([x, sparse.csr_matrix(np.vstack([context,-context]))], format="csr")


def sufficient(s, ids):
    x = lineup_matrix(s, ids)
    hours = np.tile(s[:,10]/3600,2)
    results = np.vstack([s[:,[13,15]],s[:,[14,16]]])
    rate = results.sum(axis=0)/hours.sum()
    gram = (x.T @ x.multiply(hours[:,None])).toarray()
    rhs = x.T @ (results-hours[:,None]*rate)
    return gram, rhs, rate


def season(folder, year):
    p = pd.DataFrame(json.loads((folder/f"{year}.json").read_bytes())).set_index("id")
    sk = p[p.pos!="G"].copy()
    g = p[p.pos=="G"].copy()
    gram, rhs, rate = sufficient(np.load(folder/f"{year}.npy"), sk.index)
    # Partial pooling toward neutral play. Separate attack and defense for every skater.
    penalty = np.full(len(gram), 12.)
    penalty[-3:] = .01
    coef = np.linalg.solve(gram+np.diag(penalty),rhs)
    n = len(sk)
    sk["ev"] = np.diag(gram)[:n]
    sk["goal_diff"] = (rhs[:n,1]-rhs[n:2*n,1])/sk.ev.replace(0,np.nan)
    sk[["creation","scoring"]] = coef[:n]
    sk[["prevention","stopping"]] = -coef[n:2*n]
    sk["usage"] = sk.time/sk.gp/60
    sk["pk_role"] = sk.pk/sk.time
    sk["hours"] = sk.time/3600
    for k, sign, size in [("pp",1,5),("pk",-1,4)]:
        seconds = sk[k]
        excess = sum(sk[k+suffix]-seconds*sk[k+suffix].sum()/seconds.sum()
                     for suffix in ["x","g"])/2
        sk[k+"_play"] = sign*excess/size
    # Approximate cost per penalty minute from the observed scoring environment.
    cost = max(0., sk.ppg.sum()*3600/sk.pp.sum()-rate[1])/60
    sk["discipline"] = cost*(sk.drawn-sk.committed)
    sk["attack"] = sk.ev*(sk.creation+sk.scoring)/2 + sk.pp_play
    sk["defense"] = sk.ev*(sk.prevention+sk.stopping)/2 + sk.pk_play
    sk["season_goals"] = sk.attack+sk.defense+sk.discipline
    # A separate sensitivity study for directly observed scoring credit.
    credit = .5*sk.goals + .35*sk.a1 + .15*sk.a2
    by_position = credit.groupby(sk.pos).transform("sum") / sk.groupby("pos").hours.transform("sum")
    sk["individual"] = credit - by_position*sk.hours
    sk["blend_goals"] = sk.season_goals + .5*(sk.individual-sk.attack)
    g["hours"] = g.time/3600
    g["season_goals"] = g.xga*g.allowed.sum()/g.xga.sum()-g.allowed
    g["blend_goals"] = g.season_goals
    return pd.concat([sk,g]), (sk.index,gram,rhs[:,1],rate[1])


def history(seasons, year, include_absent=False):
    past = pd.concat([seasons[y].reset_index() for y in range(max(2019,year-3),year)])
    pool = past.drop_duplicates("id",keep="last").set_index("id")[["name","pos","year"]]
    pool = pool.rename(columns={"year":"last_seen"})
    if not include_absent:
        pool = pool[pool.last_seen==year-1]
    past["w"] = .6**(year-1-past.year)
    past = past.merge(pool[["pos"]], on=["id","pos"], validate="many_to_one")
    for k in ["creation","prevention","scoring","stopping"]:
        past[k] *= past.ev
    cols = ["hours","ev","gp","pk","discipline","season_goals","pp","faced",
            *dict.fromkeys(ATTACK+DEFEND)]
    sums = past[cols].mul(past.w,axis=0).groupby(past.id).sum()
    for k in ["creation","prevention","scoring","stopping"]:
        sums[k] /= sums.ev.clip(lower=1)
    for k in ["goals","ixg","a1","a2","pp_play","pk_play","discipline"]:
        sums[k] /= sums.hours+5
    sums["usage"] = sums.hours*60/sums.gp
    sums["pk_role"] = sums.pk/(3600*sums.hours)
    sums["goalie"] = sums.season_goals/(sums.hours+20)
    sums["ev_share"] = sums.ev/sums.hours
    return pool.join(sums)


def design(h, ids, means=None, scales=None):
    # Center within position. A debutant has neutral expected impact.
    own = h[h.pos!="G"]
    fields = list(dict.fromkeys(ATTACK+DEFEND))
    if means is None:
        means = own.groupby("pos")[fields].mean()
        scales = (own[fields]-means.loc[own.pos].set_axis(own.index)).std().clip(lower=1e-6)
    norm = (own[fields]-means.loc[own.pos].set_axis(own.index))/scales
    z = norm.clip(-4,4).reindex(ids,fill_value=0)
    return sparse.block_diag([z[ATTACK].values,-z[DEFEND].values,np.eye(3)]).toarray(), means, scales


def train(histories, games, year):
    # Fit directly to future raw goals with the actual ten skaters and deployment.
    # Sum normal equations from past seasons, never the season being predicted.
    total = len(ATTACK)+len(DEFEND)+3
    gram, rhs = np.zeros((total,total)), np.zeros(total)
    goal_xy = goal_xx = 0.
    for y in range(2020,year):
        ids, xx, xy, _, keepers = games[y]
        x, _, _ = design(histories[y],ids)
        gram += x.T @ xx @ x
        rhs += x.T @ xy
        g = histories[y].query("pos=='G'").join(
            keepers, rsuffix="_target", how="inner")
        goal_xy += (g.goalie*g.season_goals_target).sum()
        goal_xx += (g.goalie**2*g.hours_target).sum()
    penalty = np.full(total, 1000.*(year-2020))
    penalty[-3:] = 1
    context = np.linalg.solve(gram[-3:,-3:]+np.eye(3),rhs[-3:])
    return np.linalg.solve(gram+np.diag(penalty),rhs), goal_xy/(goal_xx+10), context


def project(h, coef, saving, typical, means=None, scales=None):
    p = h[["name","pos","hours"]].copy()
    sk = h[h.pos!="G"]
    x, _, _ = design(h,sk.index,means,scales)
    attack, defense = np.split((x@coef)[:-3],2)
    p.loc[sk.index,"attack_rate"] = attack*sk.ev_share + sk.pp_play
    p.loc[sk.index,"defense_rate"] = -defense*sk.ev_share + sk.pk_play
    p["skill_rate"] = p.attack_rate+p.defense_rate+h.discipline
    p.loc[h.pos=="G","skill_rate"] = saving*h.goalie
    p["skill_goals"] = p.skill_rate*p.pos.map(typical)
    return p


def ballot(pool, year, label, votes):
    results = []
    for award, pos in AWARDS.items():
        group = votes[(votes.year==year)&(votes.award==award)]
        rows = pool if pos is None else pool[pool.pos==pos]
        field = ("defense_rate" if label=="skill" else "defense") if award=="Selke" else label+"_goals"
        chosen = rows.dropna(subset=[field]).reset_index().sort_values(
            [field,"id"],ascending=[False,True]).head(10)
        if len(chosen)!=10 or not len(group):
            raise ValueError("Incomplete award pool")
        results.append(dict(year=year, measure=label, award=award, entries=len(group),
                            hits=group.id.isin(chosen.id).sum(), leaders=" | ".join(chosen.name)))
    return results


def run(root):
    folder = root/"hockey-evidence"
    seasons, games, histories, forecasts, tests, models = {}, {}, {}, {}, [], {}
    for y in range(2019,2027):
        s, game = season(folder,y)
        seasons[y] = s
        games[y] = (*game, s.loc[s.pos=="G",["season_goals","hours"]])
        histories[y+1] = history(seasons,y+1)
    for y in range(2022,2028):
        coef, saving, context_fit = train(histories, games, y)
        typical = seasons[y-1].groupby("pos").hours.quantile(.75)
        models[y] = dict(attack=dict(zip(ATTACK,coef[:len(ATTACK)])),
                         defense=dict(zip(DEFEND,coef[len(ATTACK):-3])),
                         context=coef[-3:].tolist(), goalie=saving, hours=typical.to_dict())
        p = project(histories[y],coef,saving,typical)
        p["year"] = y
        forecasts[y] = p
        if y==2027:
            # Keep players who missed last year separate from the active leaderboard.
            h = history(seasons,y,include_absent=True)
            missing = h[h.last_seen<y-1]
            active = histories[y]
            _, means, scales = design(active,active.index)
            inactive = project(missing, coef, saving, typical, means, scales)
            inactive["last_seen"] = missing.last_seen
            inactive.to_csv(folder/"inactive.csv")
            continue
        ids, gram, goal, rate, keepers = games[y]
        x, _, _ = design(histories[y],ids)
        estimate = x@coef
        # Use the prior year's league scoring environment for both forecasts.
        goal = goal.copy()
        goal[:2*len(ids)] += (rate-games[y-1][3])*np.diag(gram)[:2*len(ids)]
        context = np.zeros_like(estimate)
        context[-3:] = context_fit
        delta = estimate-context
        gain = (2*delta@goal-delta@gram@(estimate+context))/gram[-3,-3]
        g = p[p.pos=="G"].join(keepers, how="inner",rsuffix="_actual")
        goalie_gain = (2*g.skill_rate*g.season_goals-g.skill_rate**2*g.hours_actual).sum()/g.hours_actual.sum()
        test = p.join(seasons[y][["ev","goal_diff"]],how="inner")
        test = test[test.ev>=5]
        rho = {pos:rows.skill_rate.rank().corr(rows.goal_diff.rank())
               for pos,rows in test.groupby("pos")}
        tests.append(dict(year=y,ev_gain=gain, goalie_gain=goalie_gain,**rho))
    # Save human-readable rankings before any ballot data is loaded.
    recent = forecasts[2027].copy()
    recent["position_rank"] = recent.groupby("pos").skill_goals.rank(ascending=False,method="min")
    recent["overall_rank"] = recent.skill_goals.rank(ascending=False,method="min")
    recent["defensive_forward_rank"] = recent.defense_rate.where(recent.pos=="F").rank(ascending=False)
    recent.sort_values("overall_rank").to_csv(folder/"preseason-2027.csv",index_label="id")
    recent = seasons[2026].copy()
    recent["position_rank"] = recent.groupby("pos").blend_goals.rank(ascending=False,method="min")
    recent["overall_rank"] = recent.blend_goals.rank(ascending=False,method="min")
    recent["defensive_forward_rank"] = recent.defense.where(recent.pos=="F").rank(ascending=False)
    recent.sort_values("overall_rank").to_csv(folder/"season-2026.csv",index_label="id")
    # Votes enter only after the last forecast is frozen.
    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/war31-votes.csv")
    results = []
    for y in range(2022,2027):
        results += ballot(seasons[y],y,"season",votes)
        results += ballot(seasons[y],y,"blend",votes)
        results += ballot(forecasts[y],y,"skill",votes)
    pd.concat(seasons.values()).to_csv(folder/"seasons.csv")
    pd.concat(forecasts.values()).to_csv(folder/"skills.csv")
    pd.DataFrame(tests).to_csv(folder/"future.csv",index=False)
    pd.DataFrame(results).to_csv(folder/"votes.csv",index=False)
    (folder/"fits.json").write_text(json.dumps(models,indent=2,allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root",type=Path)
    with threadpool_limits(limits=1):
        run(parser.parse_args().root)

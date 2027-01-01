"""Offline attribution and cross-position calibration on NHL five-on-five shifts."""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse
from threadpoolctl import threadpool_limits

from hockey_talent import lineup_matrix, ballot

# The first model splits credit only among skaters. Isolate each additional control.
VARIANTS = ["original", "goalie", "club", "chances"]
BASE = ["hours", "home", "club_attack", "club_defense", "attack_F", "attack_D"]
BLOCKS = {
    "context": BASE[:4],
    "attack": BASE,
    "no_defense": BASE + ["save"],
    **{k: BASE + ["save", k+"_F", k+"_D"] for k in VARIANTS},
    "no_goalie": BASE + ["club_F", "club_D"],
    "joint_save": BASE + ["joint", "club_F", "club_D"],
    "role": BASE + ["save", "role_F", "role_D"],
    "mixed": BASE + ["save", "chances_F", "chances_D", "role_F", "role_D"],
}


def indicators(values, ids):
    index = ids.get_indexer(values)
    if (index < 0).any():
        raise ValueError("Missing NHL identity")
    return sparse.csr_matrix((np.ones(len(index)), (np.arange(len(index)), index)),
                             shape=(len(index), len(ids)))


def exposure(s, c, skaters, goalies):
    if len(s) != len(c) or (c[:,4] == c[:,5]).any() or (c[:,2] == c[:,3]).any():
        raise ValueError("Misaligned game context")
    # Row order matches lineup_matrix. Home attacks the visiting goalie first.
    clubs = pd.Index(np.unique(c[:,2:4]))
    keep = indicators(np.r_[c[:,5],c[:,4]], goalies)
    attack = indicators(np.r_[c[:,2],c[:,3]], clubs)
    defend = indicators(np.r_[c[:,3],c[:,2]], clubs)
    x = sparse.hstack((lineup_matrix(s,skaters),keep,attack,defend),format="csr")
    return x, clubs


def estimates(x, hours, outcomes, n, keepers):
    # Solve nested models from identical shifts. Positive defense means fewer goals.
    gram = (x.T @ x.multiply(hours[:,None])).toarray()
    rate = outcomes.sum(axis=0)/hours.sum()
    rhs = x.T @ (outcomes-hours[:,None]*rate)
    base = 2*n+3
    penalty = np.full(len(gram),12.)
    penalty[base-3:base] = .01
    penalty[base:base+keepers] = 20
    penalty[base+keepers:] = 40
    gram[np.diag_indices_from(gram)] += penalty
    results = {}
    for key, size in [("original",base),("goalie",base+keepers),("club",len(gram))]:
        coef = np.linalg.solve(gram[:size,:size],rhs[:size])
        results[key] = -coef[n:2*n].mean(axis=1)
    results["chances"] = -coef[n:2*n,0]
    results["attack"] = coef[:n].mean(axis=1)
    return pd.DataFrame(results), -coef[base:base+keepers,1], coef[base+keepers:,1]


def attribute(folder, year, population):
    s = np.load(folder/f"{year}.npy")
    c = np.load(folder/f"context-{year}.npy")
    sk = population[population.pos!="G"].copy()
    g = population[population.pos=="G"].copy()
    x, clubs = exposure(s,c,sk.index,g.index)
    h = np.tile(s[:,10]/3600,2)
    y = np.vstack([s[:,[13,15]],s[:,[14,16]]])
    rates, saves, team = estimates(x,h,y,len(sk),len(g))
    np.testing.assert_allclose(rates.original,(sk.prevention+sk.stopping)/2,atol=1e-9)
    sk["season_attack"] = sk.attack
    sk[rates.columns] = rates.values
    sk["role"] = sk.pk/(3600*sk.hours)
    g["joint"] = saves
    g["save"] = g.season_goals/(g.hours+20)
    club = pd.DataFrame(team.reshape(2,-1).T,index=clubs,columns=["club_attack","club_defense"])
    # Aggregate to attacking team-games before validation. Never split a game across samples.
    ids = np.unique(c[:,0],return_inverse=True)[1].ravel()
    m = len(np.unique(ids))
    pair = np.r_[ids,ids+m]
    agg = sparse.csr_matrix((h,(pair,np.arange(len(h)))),shape=(2*m,len(h)))
    minutes = (agg @ x).tocsr()
    actual = np.column_stack([np.bincount(pair,weights=v) for v in y.T])
    dates = pd.DataFrame({"game":np.tile(np.unique(c[:,0]),2),"year":year,
                          "xg":actual[:,0],"goals":actual[:,1],
                          "hours":np.asarray(agg.sum(axis=1)).ravel(),
                          "home":minutes[:,2*len(sk)].toarray().ravel()})
    # Per-player bench comparison over exactly the same games, including traded stints.
    against = minutes[:,len(sk):2*len(sk)]
    dressed = against.sign()
    sides = np.r_[c[:,3],c[:,2]]
    team = np.zeros(2*m,dtype=int)
    team[pair] = sides
    if not np.array_equal(team[pair],sides):
        raise ValueError("Game has inconsistent team IDs")
    # Normalize the Arizona to Utah franchise move for transfer checks.
    team[np.isin(team,[53,68])] = 59
    clubs_played = (dressed.T @ indicators(team,pd.Index(np.unique(team)))).tocsr()
    names = np.unique(team)
    sk["teams"] = [" ".join(map(str,names[clubs_played.indices[a:b]]))
                   for a,b in zip(clubs_played.indptr,clubs_played.indptr[1:])]
    against_hours = np.asarray(against.sum(axis=0)).ravel()
    off_hours = dressed.T @ dates.hours.to_numpy()-against_hours
    on = x[:,len(sk):2*len(sk)].T @ y
    bench = dressed.T @ actual-on
    valid = (against_hours>=5)&(off_hours>=5)
    for j,k in enumerate(["xg","goals"]):
        sk.loc[valid,"relative_"+k] = (bench[valid,j]/off_hours[valid]-
                                      on[valid,j]/against_hours[valid])
    return sk,g,club,minutes,dates


def player_features(sk, g, club):
    # Use only prior-season observations. Center within position by ice time.
    values = pd.DataFrame(index=sk.index)
    for pos, group in sk.groupby("pos"):
        for k in ["attack","role",*VARIANTS]:
            centered = group[k]-np.average(group[k],weights=group.ev)
            values.loc[group.index,k+"_"+pos] = centered
    return values.fillna(0),g[["save","joint"]],club


def game_features(pre, current):
    players, goalies, clubs = pre
    sk,g,team,ice,rows = current
    rows = rows.copy()
    n, start = len(sk), 2*len(sk)+3
    for k in players:
        offset = 0 if k.startswith("attack_") else n
        exposure = ice[:,offset:offset+n]
        rows[k] = exposure @ players[k].reindex(sk.index,fill_value=0).values
    for k in goalies:
        rows[k] = ice[:,start:start+len(g)] @ goalies[k].reindex(g.index,fill_value=0).values
    for i,k in enumerate(clubs):
        offset = start+len(g)+i*len(team)
        rows[k] = ice[:,offset:offset+len(team)] @ clubs[k].reindex(team.index,fill_value=0).values
    return rows


def fit(games, year, target, fields):
    prior = games[games.year<year]
    if prior.year.nunique()<2:
        raise ValueError("Need two completed seasons")
    coef = np.linalg.lstsq(prior[fields],prior[target],rcond=None)[0]
    return pd.Series(coef,index=fields)


def evaluate(games):
    results, slopes = [], []
    for year in range(2022,2027):
        test = games[games.year==year]
        for target in ["goals","xg"]:
            output = test[["year","game",target]].rename(columns={target:"actual"}).copy()
            output["target"] = target
            for key, fields in BLOCKS.items():
                coef = fit(games,year,target,fields)
                output[key] = test[fields] @ coef
                slopes.append(dict(year=year,target=target,model=key,**coef.to_dict()))
            results.append(output)
    return pd.concat(results,ignore_index=True),pd.DataFrame(slopes)


def comparisons(scores, tests=None):
    rng = np.random.default_rng(639)
    results = []
    for target, sample in scores.groupby("target"):
        losses = sample.drop(columns=["target","year","game","actual"]).sub(sample.actual,axis=0).pow(2)
        pairs = losses.groupby([sample.year,sample.game]).mean()
        if not sample.groupby(["year","game"]).size().eq(2).all():
            raise ValueError("Expected both sides of each game")
        # The cluster for each draw contains both sides of one game.
        for control, trial in tests or [("context","attack"),("no_defense","original"),
                ("original","goalie"),("goalie","club"),("original","club"),
                ("club","chances"),("no_goalie","club"),("club","joint_save"),
                ("role","mixed"),("original","mixed")]:
            v = pairs[[control,trial]].to_numpy()
            def gain(a):
                return 100*(1-np.sqrt(a[...,1]/a[...,0]))
            draws = np.concatenate([gain(v[rng.integers(len(v),size=(50,len(v)))].mean(axis=1))
                                    for _ in range(20)])
            lo,hi = np.percentile(draws,[2.5,97.5])
            by_year = pairs.groupby(level=0).mean()
            results.append(dict(target=target,control=control,trial=trial,games=len(v),
                                gain=gain(v.mean(axis=0)),low=lo,high=hi,
                                wins=int((by_year[trial]<by_year[control]).sum())))
    return pd.DataFrame(results)

def skill_features(current, forecast):
    sk,g,team,ice,rows = current
    z = rows.copy()
    # Signed contribution to five-on-five goals by forecast position. Include both sides.
    for pos in ["F","D"]:
        players = forecast[forecast.pos==pos].reindex(sk.index)
        z[pos+"_attack"] = ice[:,:len(sk)] @ players.attack_rate.fillna(0).values
        z[pos+"_defense"] = -(ice[:,len(sk):2*len(sk)] @ players.defense_rate.fillna(0).values)
    start = 2*len(sk)+3
    z["G"] = -(ice[:,start:start+len(g)] @ forecast.skill_rate.reindex(g.index,fill_value=0).values)
    return z


def calibration(data):
    fields = ["F_attack","F_defense","D_attack","D_defense","G"]
    output, coeff = [], []
    for year in range(2024,2027):
        tr = data[data.year<year]
        te = data[data.year==year].copy()
        block = ["hours","home"]
        for k in ["fixed","goalie_only","calibrated","no_goalie","fixed_goalie"]:
            if k in ["fixed","goalie_only","fixed_goalie"]:
                held = {"fixed":fields,"goalie_only":fields[:-1],"fixed_goalie":["G"]}[k]
                free = block+[col for col in fields if col not in held]
                coef = np.linalg.lstsq(tr[free],tr.goals-tr[held].sum(axis=1),rcond=None)[0]
                te[k] = te[free] @ coef + te[held].sum(axis=1)
            else:
                f = block+(fields if k=="calibrated" else fields[:-1])
                coef = fit(data,year,"goals",f)
                te[k] = te[f] @ coef
                if k=="calibrated":
                    coeff.append(dict(year=year,**coef.to_dict()))
        output.append(te)
    return pd.concat(output), pd.DataFrame(coeff)


def transfers(players):
    prior = players[players.ev>=5].reset_index()
    future = prior[["id","pos","year","teams","relative_goals","relative_xg"]].copy()
    future["year"] -= 1
    pairs = prior.drop(columns=["relative_goals","relative_xg"]).merge(
        future,on=["year","id","pos"],suffixes=("","_next"),validate="one_to_one")
    pairs = pairs[(pairs.year>=2021)&pairs.relative_goals.notna()].copy()
    pairs["moved"] = [set(a.split()).isdisjoint(b.split())
                      for a,b in zip(pairs.teams,pairs.teams_next)]
    results = []
    for (pos,moved), group in pairs.groupby(["pos","moved"]):
        ranks = group.groupby("year")[VARIANTS+["relative_goals","relative_xg"]].rank(pct=True)
        for target in ["relative_goals","relative_xg"]:
            results.append(dict(pos=pos,moved=moved,target=target,n=len(group),
                           **ranks[VARIANTS].corrwith(ranks[target]).to_dict()))
    return pd.DataFrame(results)


def goalie_reliability(keepers, year):
    # Poisson approximation. Estimate variance of goalie effects above shot noise
    # from completed seasons only. Each goalie-season contributes once.
    past = keepers[keepers.year < year]
    if past.year.nunique() < 2:
        raise ValueError("Insufficient goalie history")
    expected = past.allowed+past.season_goals
    variance = max(0., (past.season_goals.pow(2)-past.allowed).sum()/expected.pow(2).sum())
    now = keepers[keepers.year==year].copy()
    exposure = now.allowed+now.season_goals
    now["reliability"] = variance*exposure/(1+variance*exposure)
    now["adjusted"] = now.reliability*now.season_goals
    return now


def goalie_screen(players, votes, out):
    keepers = players[players.pos=="G"]
    samples, ballots, future = [], [], []
    for year in range(2021,2027):
        g = goalie_reliability(keepers,year)
        if year<2026:
            later = keepers[keepers.year==year+1]
            paired = g.join(later[["season_goals","hours"]],how="inner",rsuffix="_next")
            paired = paired[(paired.hours>=10)&(paired.hours_next>=10)]
            actual = paired.season_goals_next/paired.hours_next
            for k in ["neutral","season_goals","adjusted"]:
                pred = 0 if k=="neutral" else paired[k]/paired.hours
                future.append(dict(year=year+1,model=k,n=len(paired),
                                   loss=((actual-pred)**2*paired.hours_next).sum(),
                                   hours=paired.hours_next.sum()))
        if year<2022:
            continue
        trial = players[players.year==year].copy()
        trial["defense"] = trial.chances_defense
        trial["season_goals"] = trial.chances_goals
        for label in ["observed","stabilized"]:
            if label=="stabilized":
                trial.loc[g.index,"season_goals"] = g.adjusted
            trial[label+"_rank"] = trial.season_goals.rank(ascending=False,method="min")
            count = int((trial.nlargest(10,"season_goals").pos=="G").sum())
            ballots.extend(dict(**row,variant=label,goalies=count) for row in
                           ballot(trial,year,"season",votes) if row["award"] in ("Hart","Vezina"))
        trial["reliability"] = g.reliability
        samples.append(trial[["year","name","pos","chances_goals","reliability",
                              "season_goals","observed_rank","stabilized_rank"]])
    pd.concat(samples).rename(columns={"season_goals":"stabilized_goals"}).to_csv(out/"sensitivity.csv")
    pd.DataFrame(ballots).to_csv(out/"goalie-votes.csv",index=False)
    pd.DataFrame(future).to_csv(out/"goalie-future.csv",index=False)


def run(root):
    folder = root/"hockey-evidence"
    out = folder/"attribution"
    out.mkdir(exist_ok=True)
    source = pd.read_csv(folder/"seasons.csv").set_index("id")
    skills = pd.read_csv(folder/"skills.csv").set_index("id")
    games, shifts, players = [],[],[]
    for year in range(2019,2027):
        current = attribute(folder,year,source[source.year==year])
        sk,g,clubs,ice,rows = current
        if year>2019:
            games.append(game_features(pre,current))
        if year>=2022:
            shifts.append(skill_features(current,skills[skills.year==year]))
        pre = player_features(sk,g,clubs)
        # Compare defensive attribution holding offense, PK and discipline fixed.
        trial = pd.concat([sk,g])
        for k in VARIANTS:
            trial[k+"_defense"] = trial[k]*trial.ev+trial.pk_play
            trial[k+"_goals"] = trial.blend_goals+(trial[k+"_defense"]-trial.defense).fillna(0)
        players.append(trial)
        print(year,len(rows)//2,flush=True)
    games = pd.concat(games,ignore_index=True)
    games.to_csv(out/"games.csv",index=False)
    scores, slopes = evaluate(games)
    slopes.to_csv(out/"slopes.csv",index=False)
    comparisons(scores).to_csv(out/"comparison.csv",index=False)
    cal, coeff = calibration(pd.concat(shifts,ignore_index=True))
    cal.to_csv(out/"calibration.csv",index=False)
    checks = [("fixed","calibrated"),("fixed","fixed_goalie"),("fixed","goalie_only"),("goalie_only","calibrated"),
              ("no_goalie","calibrated"),("fixed_goalie","calibrated")]
    columns = sorted({key for pair in checks for key in pair})
    observed = cal[["year","game","goals",*columns]].rename(
        columns={"goals":"actual"}).assign(target="goals")
    comparisons(observed,checks).to_csv(out/"scale-comparison.csv",index=False)
    coeff.to_csv(out/"scale.csv",index=False)
    players = pd.concat(players)
    transfers(players).to_csv(out/"transfers.csv",index=False)
    for k in VARIANTS:
        players[k+"_rank"] = players.groupby(["year","pos"])[k+"_goals"].rank(ascending=False)
        players[k+"_def_rank"] = players.groupby(["year","pos"])[k+"_defense"].rank(ascending=False)
    players.to_csv(out/"players.csv")
    votes = pd.read_csv(Path(__file__).resolve().parents[3]/"docs/product/war31-votes.csv")
    goalie_screen(players,votes,out)
    results = []
    for year in range(2022,2027):
        sample = players[players.year==year].copy()
        for k in VARIANTS:
            sample["defense"] = sample[k+"_defense"]
            sample["season_goals"] = sample[k+"_goals"]
            results += [dict(**row,variant=k) for row in ballot(sample,year,"season",votes)]
    pd.DataFrame(results).to_csv(out/"votes.csv",index=False)


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root",type=Path)
    with threadpool_limits(limits=1):
        run(parser.parse_args().root)

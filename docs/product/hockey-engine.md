# How Hockey Talent works

Hockey Talent says how good an NHL player is right now. NHL games go in at one end. Five numbers come out at the other: **offense, defense, power play, penalty kill and overall**. Goalies get only overall.

Everything runs in one pass through [hockey_engine.py](../../scripts/python/nhl_rating/hockey_engine.py), about a minute and a half for ten finished seasons plus this one. The [season rating](#the-season-rating) comes from the same pass. Nothing is stored between steps. [Versions 2 to 3.6](hockey-v36.md) explain how each rule was chosen, and their pages are history.

## The six steps

| Step | In | Out |
| --- | --- | --- |
| 1. Evidence | Every shift, shot, goal, assist and penalty since 2016–17 | What each player did and what happened with him on the ice |
| 2. Credit | That evidence | Raw credit for attack, defense, power play, penalty kill and goaltending |
| 3. Bonus | Credit, and how his club does without him | The same credit, never lower |
| 4. Ratings | Credit | Offense, defense, power play, penalty kill |
| 5. Overall | The four ratings and ice time | One number per player |
| 6. Scale | That number | Positions lined up, then the scale people see |

**1. Evidence.** A game counts half after two years and fades a little every day. Shifts are judged against the opponents, the score and where play started. There are two readings of a player's shifts. The plain one is how the club did with him on the ice. The shared one splits that among the five teammates.

**2. Credit.** Nobody decides by hand that an assist is worth so much. For every month since 2017–18, the engine checks which evidence went with better results in later games, and weighs it that way. Results there mean goals for three quarters of each lesson and scoring chances for the rest. Credit has no meaning as a number: step 4 turns it into rating points, and nothing after that is in goals or wins. Goals and everything related to them are evidence here, never the unit of a rating.

**3. Bonus.** Ratings start from the plain reading. If a club clearly declines without a player and the shared reading gives him more, he gets some of the difference. It is never a penalty. Each extra step is worth less, and the attacking part counts half for defensemen.

**4. Ratings.** On each one, 50 is an average regular at the position and 100 is the usual best, before the display scale. Penalties drawn beyond those taken count as offense, and the reverse costs defense. Special teams are rated from about 57 seconds a game, which is 20% of an average club's time in that phase.

**5. Overall.** Only these go in, and a test enforces it: the four ratings, ice time at five-on-five, on the power play and on the penalty kill, the average regular's ice time in each, and position. In every phase it is how good a player is there times how much he plays there.

All of it is one sum, with the same calculation for every phase and every position:

> worth of the phase × (rating − the rating where playing more starts to help) × ice time against the norm

| | Five-on-five | Power play | Penalty kill |
| --- | --- | ---: | ---: |
| Worth | 1 | .13 | .075 |
| Rating | Offense and defense, [blended](#offense-against-defense) | Power play | Penalty kill |
| Starts to help at | A player below the regulars, about 35 | 20 | 20 |

Special-team time goes to better and more trusted players, so it only ever adds.

**Ice time** is what a player gets when healthy. Recent games count most, missed games cost nothing, and a short record pulls it down. In each phase it is measured against the average regular at the position, which is 1. Minutes past that count less and less, and least for defensemen: the ratio is raised to the power .8 for forwards, .45 for defensemen and .7 for goalies.

| Average regular, minutes a game | Five-on-five | Power play | Penalty kill |
| --- | ---: | ---: | ---: |
| Forward | 13.1 | 2.2 | 1.6 |
| Defenseman | 17.2 | 2.2 | 2.0 |

Big minutes say less about a defenseman. Among teammates, from 2018–19 to 2026–27, opening-day offense and defense explained 54% of the differences in forwards' five-on-five minutes over the coming season, and 30% for defensemen.

Special-team averages are over regulars who get a real share. Goalies have only their saving and their share of the net.

**6. Scale.** Each position has one curve, set over eight seasons together so that the mix near the top is about 3.5 forwards per defenseman and 9.25 skaters per goalie. It is a baseline, not a quota. The display scale then puts an average regular near 73, stars in the 90s and the best above 100, with no top.

## What moves overall

Points of overall, before display, for a player at 65 in everything:

| Player | Ten more: offense | Defense | Power play | Penalty kill | No power-play time | No penalty-kill time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forward, 15 + 3 + 2 minutes | 6.1 | 2.7 | 1.4 | .8 | −6.5 | −3.6 |
| Defenseman, 19 + 3 + 2.5 minutes | 3.7 | 5.3 | 1.3 | .7 | −6.0 | −3.3 |

## Offense against defense

A player equally good at both is split 70% offense for forwards and 60% defense for defensemen. The better he is at one side, the more that side counts. Everyone plays at both ends of the ice, so neither side ever counts for less than 20%. Improving either side always helps. Offense's share of the next point among the top 200 on January 1, 2027:

| | Most defensive 5% | Middle player | Most offensive 5% |
| --- | ---: | ---: | ---: |
| Forwards | 53% or less | 70% | 77% or more |
| Defensemen | 25% or less | 35% | 58% or more |

Noah Cates (48%) is the one forward in that group who is mostly defense. Makar (63%) and Cole Hutson (69%) are among the defensemen who are mostly offense.

The 60% for defensemen is the owner's figure. The 70% for forwards is a judgment between the owner's 60% and what coaches do. Among teammates, ratings on opening day were compared with five-on-five minutes over the coming season, 2018–19 to 2026–27. Coaches' minutes followed offense almost alone for forwards, and about 60% offense for defensemen, where anything from 40% to 80% matched almost as well. Coaches' minutes are not the same as talent, so this guided the choice and did not make it.

## What changed from version 3.6

Version 3.6 was correct but ran through seven earlier versions, each patching the last.

| Part | Now |
| --- | --- |
| Offense and defense added up in goals, with half of a weakness covered | **Replaced** by the blend above |
| Fixed special-team percentages that took from five-on-five, by share of the club's time | **Replaced** by rating times ice time in each phase, added on top |
| Separate measures of ice time: total minutes, share of special teams, and a longer memory for injured players | **Replaced** by one estimate for all three phases |
| Ice time as evidence of offense | **Removed.** Ice time already counts in overall |
| Defenseman stretch from version 3.3, light-use correction from version 3.2 | **Removed.** The position curves do this |
| Group weights from version 3.4 | **Removed.** Left over from a different formula |
| Club-decline bonus, ice time as evidence of defense, holding back goalies with few games | Kept |

Two more repairs:

- The opponent adjustment used version 3.2's ratings. It now uses this engine's own.
- Overall is computed from the four ratings. Before, both were computed side by side from the same numbers.

## The season rating

How good a player's season has been, from that season alone. It is the same calculation on the same scale, with four differences:

| | Talent | Season |
| --- | --- | --- |
| Games | All since 2016–17, fading | This season's only, all counting the same |
| Missed games | Cost nothing | Earn nothing: a player's total is multiplied by his share of the club's games |
| What evidence is worth | Learned from earlier months | The same lessons as today's talent, since one season is too short to learn from |
| Opponents | Judged by their talent at the time | The same |

A goalie's games reach him through his share of the net. A season in progress reads as a full one at the same pace.

It is in the nightly files, and the app does not show it. Through December 31, 2026, the top five were McDavid 115, Quinn Hughes 101, Draisaitl 99, Jackson Blake 98 and Makar 95. The top 100 held 68 forwards, 24 defensemen and 8 goalies, and the seasons ending 2019 to 2027 average 69, 22 and 9. Among players with more than 25 games it correlates .95 with the season rating it replaces and .85 with talent.

One season says much less than several, especially for goalies, who are held closer to average.

## Limits

- No single test says whether a version is right. Past results, coaches' use, the mix of positions and the players who move are all checks. None of them is what the rating measures.
- The penalty-kill rating rests mostly on five-on-five chances prevented and use. Penalty-kill results are too noisy.
- Ice time is also evidence in defense and special teams, because it shows who coaches trust in hard minutes. Without it, sheltered third-pair defensemen rate like stars, so it stays.
- Typical errors for overall, measured on earlier versions before the display scale, are about 4 points for top forwards, 5 for top defensemen and 7 for top goalies.

## Changing it

1. Change the step that owns the idea. Do not add a correction after it.
2. `python scripts/python/nhl_rating/hockey_fit.py .local-data/nhl-rating fit` prints new fixed numbers for `SCALE`.
3. `backtest` in place of `fit` shows how well ratings line up with past games. Use it as one check, never as the unit of the rating.
4. Run `test_hockey_engine.py`, then install the [nightly job](../operations/hockey-nightly.md) into a separate folder and compare before publishing.
